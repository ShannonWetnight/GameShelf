package main

import (
	"context"
	"crypto/pbkdf2"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"maps"
	"net/http"
	"strings"
	"time"
)

type profileEditSession struct {
	Home, Profile, Session string
	Epoch                  uint64
	Until                  time.Time
	ChangeOnly             bool
}

var profileEdits = map[string]profileEditSession{}
var saveProfileSelfPIN = saveJSONFile
var saveProfileSelfDB = saveProfileDBLocked

// Caller must hold profileMu.
func clearProfileEditLocked(w http.ResponseWriter, r *http.Request, oldSession string) {
	if c, err := r.Cookie("gameshelf-profile-edit"); err == nil {
		delete(profileEdits, c.Value)
	}
	if oldSession != "" {
		for k, s := range profileEdits {
			if s.Session == oldSession {
				delete(profileEdits, k)
			}
		}
	}
	if w != nil {
		http.SetCookie(w, &http.Cookie{Name: "gameshelf-profile-edit", Value: "", Path: "/api/profiles", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
	}
}

// Profile edits never inherit Guardian privileges and cannot change assignments,
// roles, visibility, or any shared setting. Normal self-edits are bound to the
// active signed-in profile session; forced PIN changes are change-only and
// require no other active profile session.
func issueProfileEdit(w http.ResponseWriter, r *http.Request, id, sessionToken string, changeOnly bool, epoch uint64) error {
	if c, err := r.Cookie("gameshelf-profile-edit"); err == nil {
		delete(profileEdits, c.Value)
	}
	key, err := randomKey()
	if err != nil {
		return err
	}
	for k, s := range profileEdits {
		if s.Home != settingsHome || time.Now().After(s.Until) {
			delete(profileEdits, k)
		}
	}
	if len(profileEdits) >= 1024 {
		return errors.New("Too many profile editors. Try again later.")
	}
	profileEdits[key] = profileEditSession{Home: settingsHome, Profile: id, Session: sessionToken, Epoch: epoch, Until: time.Now().Add(5 * time.Minute), ChangeOnly: changeOnly}
	http.SetCookie(w, &http.Cookie{Name: "gameshelf-profile-edit", Value: key, Path: "/api/profiles", MaxAge: 300, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
	return nil
}
func profilePINMatches(p familyProfile, pin string) bool {
	if !profileRequiresPIN(p) {
		return pin == ""
	}
	if !validPIN(pin) {
		return false
	}
	salt, expected, iterations, err := profilePINVerifier(p)
	if err != nil {
		return false
	}
	actual, err := pbkdf2.Key(sha256.New, pin, salt, iterations, 32)
	return err == nil && subtle.ConstantTimeCompare(actual, expected) == 1
}
func setProfilePIN(p *familyProfile, pin string) error {
	if !validPIN(pin) {
		return errors.New("Choose a 4-digit PIN")
	}
	c, err := makeGuardianCredential("", pin)
	if err != nil {
		return err
	}
	p.Salt, p.Hash = c.Salt, c.Hash
	required := true
	p.PINRequired = &required
	p.UnprotectedAdmin = false
	return nil
}

func profileThemeRuleMode(db *profileDatabase, p familyProfile) string {
	if db != nil && !db.Enabled {
		return "allow"
	}
	policy, _, _ := currentAccessPolicy()
	rules := mergedProfileRules(db, p)
	mode := "allow"
	if policy != nil && policy.Rules["theme"].Mode != "" {
		mode = policy.Rules["theme"].Mode
	}
	if roleMode := rules["theme"].Mode; roleRank(roleMode) > roleRank(mode) {
		mode = roleMode
	}
	return mode
}

func profileSelfMeta(r *http.Request, db *profileDatabase, p familyProfile) (pinConfigured bool, themeAllowed bool) {
	pinConfigured = profileRequiresPIN(p) && (p.Hash != "" || p.UsesGuardianPIN)
	themeMode := profileThemeRuleMode(db, p)
	themeAllowed = themeMode != "disable"
	return pinConfigured, themeAllowed
}

func handleProfileSelf(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	accessConfigMu.Lock()
	defer accessConfigMu.Unlock()
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	if err != nil {
		http.Error(w, "Profile data is unavailable.", 503)
		return
	}
	r = r.WithContext(context.WithValue(r.Context(), profilesEnabledKey{}, db.Enabled))
	if r.URL.Path == "/api/profiles/self/open" {
		if r.Method != "POST" {
			http.Error(w, "method not allowed", 405)
			return
		}
		if !allowProfileAttempt(r) {
			w.Header().Set("Retry-After", "60")
			http.Error(w, "Too many attempts. Try again in a minute.", 429)
			return
		}
		var value struct{ ID, PIN string }
		if !decodeProfileBody(w, r, maxProfileAuthBody, &value) {
			return
		}
		sessionToken := profileCookie(r)
		current, active := currentProfileLocked(r, db)
		if !active || sessionToken == "" {
			logEvent("profile", "Profile edit rejected without active session")
			http.Error(w, "Sign in to your profile before editing it.", 401)
			return
		}
		if value.ID != "" && value.ID != current.ID {
			logEvent("profile", "%s attempted to open another profile's editor", current.Nickname)
			http.Error(w, "You can only edit your own active profile.", 403)
			return
		}
		p, ok := db.Profiles[current.ID]
		if !ok || (isShelfMember(r) && p.UsesGuardianPIN) || !profilePINMatches(p, value.PIN) {
			logEvent("profile", "Profile edit authentication rejected")
			http.Error(w, "Profile or PIN did not match.", 401)
			return
		}
		if issueProfileEdit(w, r, p.ID, sessionToken, false, db.Epoch) != nil {
			http.Error(w, "Could not open profile editor.", 503)
			return
		}
		pinConfigured, themeAllowed := profileSelfMeta(r, db, p)
		profileReply(w, map[string]any{"profile": publicProfile(p), "pinConfigured": pinConfigured, "themeAllowed": themeAllowed})
		logEvent("profile", "%s opened personal profile information", p.Nickname)
		return
	}

	sessionToken := profileCookie(r)
	current, active := currentProfileLocked(r, db)
	var p familyProfile
	hasEditApproval := false
	changeOnly := false

	if cookie, err := r.Cookie("gameshelf-profile-edit"); err == nil && cookie.Value != "" {
		// Any presented edit cookie must be valid and bound to the active session
		// (or an isolated forced-PIN-change flow with no active profile session).
		session, ok := profileEdits[cookie.Value]
		target, exists := db.Profiles[session.Profile]
		if !ok || !exists || (isShelfMember(r) && target.UsesGuardianPIN) || session.Home != settingsHome || session.Epoch != db.Epoch || time.Now().After(session.Until) {
			http.Error(w, "Profile approval expired. Open the editor again.", 401)
			return
		}
		if session.ChangeOnly {
			if active || session.Session != "" || !target.ForcePINChange || target.UsesGuardianPIN {
				logEvent("profile", "Forced PIN change rejected due to active or invalid session")
				http.Error(w, "Sign out of the active profile and sign in again to change this PIN.", 403)
				return
			}
		} else {
			if !active || sessionToken == "" {
				http.Error(w, "Sign in to your profile again.", 401)
				return
			}
			if current.ID != session.Profile || session.Session == "" || sessionToken != session.Session {
				logEvent("profile", "%s attempted to use another profile's edit session", current.Nickname)
				http.Error(w, "You can only edit your own active profile.", 403)
				return
			}
		}
		p = target
		hasEditApproval = true
		changeOnly = session.ChangeOnly
	} else {
		// Ordinary signed-in profile session may open personal preferences and save
		// non-PIN personal fields; PIN changes still require fresh reauthentication.
		if !db.Enabled || !active || sessionToken == "" {
			http.Error(w, "Sign in to your profile before opening personal preferences.", 401)
			return
		}
		target, exists := db.Profiles[current.ID]
		if !exists || (isShelfMember(r) && target.UsesGuardianPIN) {
			http.Error(w, "Personal preferences are unavailable for this profile.", 401)
			return
		}
		p = target
	}

	if r.Method == "GET" {
		pinConfigured, themeAllowed := profileSelfMeta(r, db, p)
		profileReply(w, map[string]any{"profile": publicProfile(p), "changeOnly": changeOnly, "pinConfigured": pinConfigured, "themeAllowed": themeAllowed})
		return
	}
	if r.Method != "PUT" {
		http.Error(w, "method not allowed", 405)
		return
	}
	var value struct {
		Nickname    string            `json:"nickname"`
		Avatar      string            `json:"avatar"`
		ClearAvatar bool              `json:"clearAvatar"`
		Preferences map[string]string `json:"preferences"`
		CurrentPIN  string            `json:"currentPIN"`
		NewPIN      string            `json:"newPIN"`
		ConfirmPIN  string            `json:"confirmPIN"`
	}
	if !decodeProfileBody(w, r, maxProfileSelfBody, &value) {
		return
	}
	if changeOnly && value.NewPIN == "" {
		http.Error(w, "Choose a new PIN before continuing.", 400)
		return
	}
	pinChangeRequested := value.NewPIN != "" || value.ConfirmPIN != ""
	if !pinChangeRequested && value.CurrentPIN != "" {
		http.Error(w, "Enter a new 4-digit PIN twice.", 400)
		return
	}
	oldRecord, pinReadErr := readPINRecord()
	record := oldRecord
	pinRecordChanged := false
	guardianPINChanged := false
	if pinChangeRequested {
		if !changeOnly && !profileRequiresPIN(p) {
			http.Error(w, "This profile does not have a PIN configured.", 400)
			return
		}
		if !changeOnly {
			if value.CurrentPIN != "" {
				if !allowProfileAttempt(r) {
					w.Header().Set("Retry-After", "60")
					http.Error(w, "Too many attempts. Try again in a minute.", 429)
					return
				}
				if !profilePINMatches(p, value.CurrentPIN) {
					logEvent("profile", "Personal PIN change rejected: current PIN did not match")
					http.Error(w, "Current PIN did not match.", 401)
					return
				}
			} else if !hasEditApproval {
				logEvent("profile", "Personal PIN change rejected without current PIN reauthentication")
				http.Error(w, "Enter your current PIN to change your PIN.", 401)
				return
			}
		}
		if value.NewPIN != value.ConfirmPIN || !validPIN(value.NewPIN) {
			http.Error(w, "Enter the same 4-digit PIN twice.", 400)
			return
		}
		if profilePINMatches(p, value.NewPIN) {
			http.Error(w, "Choose a different PIN.", 400)
			return
		}
		if p.UsesGuardianPIN {
			if pinReadErr != nil || oldRecord == nil {
				http.Error(w, "Guardian PIN is unavailable.", 503)
				return
			}
			record = clonePINRecord(oldRecord)
			if err := setGuardianCredential(record, p.GuardianID, value.NewPIN); err != nil {
				http.Error(w, err.Error(), 400)
				return
			}
			pinRecordChanged = true
			guardianPINChanged = true
		} else if err := setProfilePIN(&p, value.NewPIN); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		p.ForcePINChange = false
	}
	oldNickname := p.Nickname
	if !changeOnly {
		p.Nickname = strings.TrimSpace(value.Nickname)
		if !validProfileName(p.Nickname) {
			http.Error(w, "Choose a nickname.", 400)
			return
		}
		if value.Avatar != "" || value.ClearAvatar {
			avatar, err := normalizeProfileAvatar(value.Avatar)
			if err != nil {
				http.Error(w, err.Error(), 400)
				return
			}
			if avatar == "builtin:ember-knight" && !containsProfileID(p.Roles, "administrator") {
				http.Error(w, "Choose a portrait for this role.", 400)
				return
			}
			p.Avatar = avatar
		}
		if len(value.Preferences) > 0 {
			for key := range value.Preferences {
				if key != "theme" {
					http.Error(w, "Only personal theme preferences can be changed here.", 400)
					return
				}
			}
			if err := validatePreferences(value.Preferences); err != nil {
				http.Error(w, "Choose a supported theme.", 400)
				return
			}
			nextTheme := value.Preferences["theme"]
			if nextTheme != p.Preferences["theme"] {
				if !checkAccess(w, r, []string{"theme"}) {
					return
				}
				if p.Preferences == nil {
					p.Preferences = map[string]string{}
				} else {
					p.Preferences = maps.Clone(p.Preferences)
				}
				p.Preferences["theme"] = nextTheme
			}
		}
		if p.UsesGuardianPIN {
			if pinReadErr != nil || oldRecord == nil {
				if p.Nickname != oldNickname {
					http.Error(w, "Guardian PIN is unavailable.", 503)
					return
				}
			} else if guardianSlotName(oldRecord, p.GuardianID) != p.Nickname {
				if !pinRecordChanged {
					record = clonePINRecord(oldRecord)
				}
				setGuardianSlotName(record, p.GuardianID, p.Nickname)
				pinRecordChanged = true
			}
		}
	}
	copy := cloneProfileDB(db)
	copy.Profiles[p.ID] = p
	if err := validateProfileDB(copy); err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	if pinRecordChanged {
		if err := saveProfileSelfPIN(pinPath(), record, 0600); err != nil {
			if guardianPINChanged {
				http.Error(w, "Could not save Guardian PIN.", 503)
			} else {
				http.Error(w, "Could not update Guardian name.", 503)
			}
			return
		}
	}
	if err := saveProfileSelfDB(copy, false); err != nil {
		if pinRecordChanged {
			saveJSONFile(pinPath(), oldRecord, 0600)
		}
		http.Error(w, err.Error(), 503)
		return
	}
	for token, s := range profileSessions {
		if value.NewPIN != "" && (s.Profile == p.ID || guardianPINChanged && s.Guardian) {
			delete(profileSessions, token)
		}
	}
	for token, edit := range profileEdits {
		if edit.Profile == p.ID || guardianPINChanged {
			delete(profileEdits, token)
		}
	}
	http.SetCookie(w, &http.Cookie{Name: "gameshelf-profile-edit", Value: "", Path: "/api/profiles", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
	if value.NewPIN != "" {
		http.SetCookie(w, &http.Cookie{Name: "gameshelf-profile", Value: "", Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
	}
	if guardianPINChanged {
		accessMu.Lock()
		accessSessions = map[string]*pinSession{}
		accessMu.Unlock()
	}
	logEvent("profile", "%s updated personal profile information%s", p.Nickname, func() string {
		if value.NewPIN != "" {
			return " and reset its PIN"
		}
		return ""
	}())
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{"saved": true, "profile": publicProfile(p), "changeOnly": changeOnly, "reSignInRequired": value.NewPIN != ""})
}
