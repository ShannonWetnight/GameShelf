package main

import (
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"maps"
	"net/http"
	"slices"
	"strings"
)

// Canonical set of actions that only a GameShelf Guardian can manage or approve.
// Non-Guardian roles (Adult, Child, custom) may never weaken these to Allow or personal PIN.
var guardianManagedActions = []string{
	"admin", "wipe", "export", "restore", "revert",
	"libraryManager", "sources", "storage", "refresh",
	"health", "healthView", "logging", "logs", "setup",
}

func isGuardianManagedAction(action string) bool {
	return slices.Contains(guardianManagedActions, action)
}

func enforceGuardianManagedRoleRules(roleID string, rules map[string]accessRule) {
	if roleID == "administrator" || rules == nil {
		return
	}
	for _, action := range guardianManagedActions {
		if _, exists := accessActions[action]; !exists {
			continue
		}
		rule := rules[action]
		if action == "wipe" {
			rule.Mode = "guardian"
		} else if rule.Mode != "disable" {
			rule.Mode = "guardian"
		}
		rules[action] = rule
	}
}

type publicGuardianSummary struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Avatar     string `json:"avatar"`
	ProfileID  string `json:"profileID"`
	Standalone bool   `json:"standalone"`
}

type guardianCredential struct {
	ID   string `json:"id"`
	Salt string `json:"salt"`
	Hash string `json:"hash"`
	Name string `json:"name,omitempty"`
}

func guardianCredentials(record *pinRecord) []guardianCredential {
	if record == nil {
		return nil
	}
	list := []guardianCredential{{ID: "guardian-1", Salt: record.Salt, Hash: record.Hash, Name: record.GuardianName}}
	if record.PrimaryDisabled {
		list = nil
	}
	if record.Secondary != nil {
		list = append(list, *record.Secondary)
	}
	return list
}
func guardianID(value string) string {
	if value == "" {
		return "guardian-1"
	}
	return value
}
func guardianCredentialByID(record *pinRecord, id string) (guardianCredential, bool) {
	for _, c := range guardianCredentials(record) {
		if c.ID == guardianID(id) {
			return c, true
		}
	}
	return guardianCredential{}, false
}
func validGuardianCredential(c guardianCredential) bool {
	salt, e1 := base64.StdEncoding.DecodeString(c.Salt)
	hash, e2 := base64.StdEncoding.DecodeString(c.Hash)
	return e1 == nil && e2 == nil && len(salt) == 16 && len(hash) == 32
}
func makeGuardianCredential(id, pin string) (guardianCredential, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return guardianCredential{}, err
	}
	hash, err := pbkdf2.Key(sha256.New, pin, salt, pinIterations, 32)
	return guardianCredential{ID: id, Salt: base64.StdEncoding.EncodeToString(salt), Hash: base64.StdEncoding.EncodeToString(hash)}, err
}
func matchGuardianPIN(record *pinRecord, pin, required string) string {
	matched := ""
	matches := 0
	for _, c := range guardianCredentials(record) {
		salt, _ := base64.StdEncoding.DecodeString(c.Salt)
		expected, _ := base64.StdEncoding.DecodeString(c.Hash)
		actual, err := pbkdf2.Key(sha256.New, pin, salt, pinIterations, 32)
		if err == nil && subtle.ConstantTimeCompare(actual, expected) == 1 && (required == "" || required == c.ID) {
			matched = c.ID
			matches++
		}
	}
	// A shared-shelf approval proves Guardian authority, but matching PIN values
	// cannot establish which person approved. Never attribute it to a slot.
	if matches > 1 {
		return "guardian"
	}
	return matched
}
func guardianConstraint(r *http.Request) string {
	if view := profileView(r); view != nil && view.Profile.UsesGuardianPIN {
		return guardianID(view.Profile.GuardianID)
	}
	return ""
}
func guardianSessionAllowed(s *pinSession, r *http.Request) bool {
	if s == nil || s.GuardianID == "" {
		return false
	}
	if strings.HasPrefix(s.GuardianID, "user:") {
		v := profileView(r)
		return v != nil && s.GuardianID == "user:"+v.Profile.ID
	}
	return s.GuardianID == "guardian-1" || s.GuardianID == "guardian-2"
}

// A personal PIN can approve a user's Require PIN actions, never Guardian-only
// or Guardian-managed actions. Check this on grants, one-use permits, and menu leases independently.
func requiresGuardianPIN(r *http.Request, action string) bool {
	if isGuardianManagedAction(action) {
		return true
	}
	policy, _, _ := currentAccessPolicy()
	return policyMode(combinedAccessPolicy(r, policy), action) == "guardian"
}
func pinAuthorityAllows(s *pinSession, r *http.Request, action string) bool {
	return guardianSessionAllowed(s, r) && (!strings.HasPrefix(s.GuardianID, "user:") || !requiresGuardianPIN(r, action))
}
func setGuardianCredential(record *pinRecord, id, pin string) error {
	id = guardianID(id)
	if !validPIN(pin) {
		return errors.New("Choose a 4-digit PIN")
	}
	if id == "guardian-2" && record.Salt == "" && !record.PrimaryDisabled {
		return errors.New("Create Guardian 1 first")
	}
	if id != "guardian-1" && id != "guardian-2" {
		return errors.New("Choose Guardian 1 or Guardian 2")
	}
	c, err := makeGuardianCredential(id, pin)
	if err != nil {
		return err
	}
	if id == "guardian-1" {
		record.PrimaryDisabled = false
		record.Salt, record.Hash = c.Salt, c.Hash
	} else {
		if record.Secondary != nil {
			c.Name = record.Secondary.Name
		}
		record.Secondary = &c
	}
	return nil
}

var errGuardianSlotsFull = errors.New("GameShelf supports up to two Guardians. Remove an existing Guardian first.")

func clonePINRecord(record *pinRecord) *pinRecord {
	if record == nil {
		return nil
	}
	copyRecord := *record
	if record.Secondary != nil {
		secondary := *record.Secondary
		copyRecord.Secondary = &secondary
	}
	if record.Rules != nil {
		copyRecord.Rules = maps.Clone(record.Rules)
	}
	if record.Remember != nil {
		remember := *record.Remember
		copyRecord.Remember = &remember
	}
	return &copyRecord
}

func nextAvailableGuardianSlot(record *pinRecord, preferred string) (string, error) {
	if len(guardianCredentials(record)) >= 2 {
		return "", errGuardianSlotsFull
	}
	if preferred != "" {
		if preferred != "guardian-1" && preferred != "guardian-2" {
			return "", errors.New("Choose Guardian 1 or Guardian 2.")
		}
		if record == nil && preferred == "guardian-2" {
			return "", errors.New("Create Guardian 1 first.")
		}
		if _, exists := guardianCredentialByID(record, preferred); exists {
			return "", errors.New("That Guardian slot is already in use.")
		}
		return preferred, nil
	}
	if record == nil || record.PrimaryDisabled {
		return "guardian-1", nil
	}
	if record.Secondary == nil {
		return "guardian-2", nil
	}
	return "", errGuardianSlotsFull
}

func setGuardianSlotName(record *pinRecord, id, name string) {
	if record == nil {
		return
	}
	name = strings.TrimSpace(name)
	if !validProfileName(name) {
		return
	}
	if guardianID(id) == "guardian-1" {
		record.GuardianName = name
	} else if record.Secondary != nil {
		secondary := *record.Secondary
		secondary.Name = name
		record.Secondary = &secondary
	}
}

func guardianSlotName(record *pinRecord, id string) string {
	if record == nil {
		return ""
	}
	if guardianID(id) == "guardian-1" {
		return record.GuardianName
	}
	if record.Secondary != nil {
		return record.Secondary.Name
	}
	return ""
}
func publicGuardiansWithDB(db *profileDatabase) []publicGuardianSummary {
	record, err := readPINRecord()
	list := []publicGuardianSummary{}
	if err != nil || record == nil {
		return list
	}
	for _, c := range guardianCredentials(record) {
		name := c.Name
		if name == "" {
			name = strings.Replace(c.ID, "guardian-", "Guardian ", 1)
		}
		summary := publicGuardianSummary{
			ID:         c.ID,
			Name:       name,
			Avatar:     "builtin:ember-knight",
			Standalone: true,
		}
		if db != nil {
			for _, p := range db.Profiles {
				if p.UsesGuardianPIN && guardianID(p.GuardianID) == c.ID {
					summary.Name = p.Nickname
					summary.Avatar = p.Avatar
					summary.ProfileID = p.ID
					summary.Standalone = false
					break
				}
			}
		}
		list = append(list, summary)
	}
	return list
}

func publicGuardians() []publicGuardianSummary {
	profileMu.Lock()
	db, err := readProfileDBLocked()
	profileMu.Unlock()
	if err != nil {
		db = nil
	}
	return publicGuardiansWithDB(db)
}
func auditProfile(r *http.Request, event string) {
	actor := "Shared shelf"
	if view := profileView(r); view != nil {
		actor = view.Profile.Nickname
	}
	accessMu.Lock()
	s := accessSessions[pinCookie(r)]
	id := ""
	if s != nil {
		id = s.GuardianID
	}
	accessMu.Unlock()
	if id != "" {
		actor += " · " + strings.Replace(id, "guardian-", "Guardian ", 1)
	}
	logEvent("profile", "%s: %s", actor, event)
}

func replaceRequestCookie(r *http.Request, name, value string) {
	cookies := []string{}
	for _, c := range r.Cookies() {
		if c.Name != name {
			cookies = append(cookies, c.String())
		}
	}
	cookies = append(cookies, (&http.Cookie{Name: name, Value: value}).String())
	r.Header.Set("Cookie", strings.Join(cookies, "; "))
}

type auditReply struct {
	http.ResponseWriter
	status int
}

func (w *auditReply) WriteHeader(status int) { w.status = status; w.ResponseWriter.WriteHeader(status) }
func (w *auditReply) Write(data []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(200)
	}
	return w.ResponseWriter.Write(data)
}
