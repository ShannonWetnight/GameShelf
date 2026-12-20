package main

import (
	"encoding/base64"
	"maps"
	"net/http"
	"os"
	"time"
)

// A Guardian can use the shared PIN without creating a persistent profile.
// Associated profiles reference that private verifier; backups never copy it.
func standaloneGuardianFor(slot string) familyProfile {
	required := true
	if slot == "" {
		if record, err := readPINRecord(); err == nil && record != nil {
			creds := guardianCredentials(record)
			if len(creds) == 1 {
				slot = creds[0].ID
			}
		}
	}
	if slot == "" {
		slot = "guardian-1"
	}
	return familyProfile{ID: "guardian", Nickname: "GameShelf Guardian", Avatar: "builtin:ember-knight", GuardianID: slot, Roles: []string{"administrator"}, PINRequired: &required, UsesGuardianPIN: true, AllLibraries: true, AllGames: true}
}
func standaloneGuardian() familyProfile {
	return standaloneGuardianFor("")
}
func sessionProfile(db *profileDatabase, session profileSession) (familyProfile, bool) {
	if session.Guardian {
		return standaloneGuardianFor(session.GuardianID), true
	}
	p, ok := db.Profiles[session.Profile]
	return p, ok
}
func guardianAvailable() bool { record, err := readPINRecord(); return err == nil && record != nil }

func profilePINVerifier(p familyProfile) ([]byte, []byte, int, error) {
	if p.UsesGuardianPIN {
		record, err := readPINRecord()
		if err != nil {
			return nil, nil, 0, err
		}
		if record == nil {
			return nil, nil, 0, os.ErrNotExist
		}
		c, ok := guardianCredentialByID(record, p.GuardianID)
		if !ok {
			return nil, nil, 0, os.ErrNotExist
		}
		salt, _ := base64.StdEncoding.DecodeString(c.Salt)
		hash, _ := base64.StdEncoding.DecodeString(c.Hash)
		return salt, hash, record.Iterations, nil
	}
	salt, _ := base64.StdEncoding.DecodeString(p.Salt)
	hash, _ := base64.StdEncoding.DecodeString(p.Hash)
	return salt, hash, pinIterations, nil
}

// Called while accessConfigMu serializes Guardian PIN changes.
func revokeGuardianProfiles() {
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	profileEdits = map[string]profileEditSession{}
	for token, s := range profileSessions {
		if s.Guardian || err != nil || db.Profiles[s.Profile].UsesGuardianPIN {
			delete(profileSessions, token)
		}
	}
}

func prepareGuardianPINRecord(oldRecord *pinRecord, slot, pin, nickname string) (*pinRecord, error) {
	var next *pinRecord
	if oldRecord == nil {
		settingsMu.RLock()
		existingAccess := configuredSettings.Access
		settingsMu.RUnlock()
		rules := map[string]accessRule{}
		var remember *pinRemembrance
		if existingAccess != nil {
			if existingAccess.Rules != nil {
				rules = maps.Clone(existingAccess.Rules)
			}
			if existingAccess.Remember != nil {
				rem := *existingAccess.Remember
				remember = &rem
			}
		}
		admin := rules["admin"]
		admin.Mode = "guardian"
		admin.Hidden = false
		rules["admin"] = admin
		next = &pinRecord{
			Version:    1,
			Iterations: pinIterations,
			Rules:      rules,
			Remember:   remember,
		}
	} else {
		next = clonePINRecord(oldRecord)
		if next.Rules == nil {
			next.Rules = map[string]accessRule{}
		}
		admin := next.Rules["admin"]
		admin.Mode = "guardian"
		admin.Hidden = false
		next.Rules["admin"] = admin
	}
	if err := setGuardianCredential(next, slot, pin); err != nil {
		return nil, err
	}
	setGuardianSlotName(next, slot, nickname)
	return next, nil
}

// Caller must hold accessConfigMu, setupMu, and profileMu in canonical order.
func commitGuardianProfileWrite(w http.ResponseWriter, r *http.Request, db, nextDB *profileDatabase, oldRecord, nextRecord *pinRecord, slot string, p familyProfile, operation string) {
	oldProfileData, profileReadErr := os.ReadFile(profilePath())
	hadProfileFile := profileReadErr == nil
	if profileReadErr != nil && !os.IsNotExist(profileReadErr) {
		http.Error(w, "Could not read existing family profiles.", 503)
		return
	}

	if err := saveJSONFile(pinPath(), nextRecord, 0600); err != nil {
		http.Error(w, "Could not save Guardian PIN.", 503)
		return
	}
	// Persist the new epoch, but revoke sessions only after every write succeeds.
	nextDB.Epoch = db.Epoch + 1
	if err := saveProfileDBLocked(nextDB, false); err != nil {
		if oldRecord != nil {
			saveJSONFile(pinPath(), oldRecord, 0600)
		} else {
			os.Remove(pinPath())
		}
		http.Error(w, "Could not save Guardian profile.", 503)
		return
	}
	if oldRecord == nil {
		settingsMu.RLock()
		nextSettings := configuredSettings
		settingsMu.RUnlock()
		var rem *pinRemembrance
		if nextRecord.Remember != nil {
			copied := *nextRecord.Remember
			rem = &copied
		}
		nextSettings.Access = &accessPolicy{Rules: maps.Clone(nextRecord.Rules), Remember: rem}
		if err := saveServerSettings(nextSettings); err != nil {
			var rollbackErr error
			if hadProfileFile {
				rollbackErr = atomicWriteFile(profilePath(), oldProfileData, 0600)
			} else {
				rollbackErr = os.Remove(profilePath())
			}
			profileCache = nil
			os.Remove(pinPath())
			if rollbackErr != nil {
				logEvent("errors", "Could not restore family profiles after failed Guardian setup")
				http.Error(w, "Could not save family controls or restore prior profile data. Ask the server owner to check saved data.", 503)
				return
			}
			http.Error(w, "Could not save family controls.", 503)
			return
		}
	}

	profileSessions = map[string]profileSession{}
	profileEdits = map[string]profileEditSession{}
	id := ensurePINSession(w, r)
	accessMu.Lock()
	for _, session := range accessSessions {
		session.Grants = map[string]time.Time{}
		session.Permits = map[string]pinPermit{}
		session.Menus = nil
		session.Epoch++
	}
	if oldRecord == nil && id != "" {
		if session := accessSessions[id]; session != nil {
			session.GuardianID = slot
		}
	}
	accessMu.Unlock()

	token, lease, leased := grantMenuLease(w, r, []string{"admin"})
	auditProfile(r, "Family profile configuration changed ("+operation+")")
	reply := map[string]any{
		"saved":      true,
		"configured": true,
		"created":    oldRecord == nil,
		"enabled":    nextDB.Enabled,
		"guardianID": slot,
		"profile":    publicProfile(p),
	}
	if leased {
		reply["lease"] = token
		reply["expiresAt"] = lease.Until
		reply["gates"] = lease.Scopes
	}
	profileReply(w, reply)
}
