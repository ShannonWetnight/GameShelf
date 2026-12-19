package main

import (
	"bytes"
	"context"
	"crypto/pbkdf2"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type familyRole struct {
	ID       string                `json:"id"`
	Name     string                `json:"name"`
	Color    string                `json:"color,omitempty"`
	Template string                `json:"template,omitempty"`
	Rules    map[string]accessRule `json:"rules"`
}

// Legacy migration-only struct for loading pre-#122 profile files and backups.
type familyGroup struct {
	ID            string                `json:"id"`
	Name          string                `json:"name"`
	Color         string                `json:"color,omitempty"`
	Roles         []string              `json:"roles"`
	LibraryPolicy string                `json:"libraryPolicy,omitempty"`
	Libraries     []string              `json:"libraries,omitempty"`
	Rules         map[string]accessRule `json:"rules,omitempty"`
}
type familyProfile struct {
	ID               string            `json:"id"`
	Nickname         string            `json:"nickname"`
	Avatar           string            `json:"avatar,omitempty"`
	GuardianID       string            `json:"guardianID,omitempty"`
	Hidden           bool              `json:"hidden,omitempty"`
	ForcePINChange   bool              `json:"forcePINChange,omitempty"`
	UsesGuardianPIN  bool              `json:"usesGuardianPIN,omitempty"`
	TourPending      bool              `json:"tourPending,omitempty"`
	PINRequired      *bool             `json:"pinRequired,omitempty"`
	Roles            []string          `json:"roles"`
	Groups           []string          `json:"groups,omitempty"` // Migration-only legacy field.
	UnprotectedAdmin bool              `json:"unprotectedAdmin,omitempty"`
	HasSavedPIN      bool              `json:"hasSavedPIN,omitempty"`
	AllLibraries     bool              `json:"allLibraries"`
	InheritLibraries bool              `json:"inheritLibraries,omitempty"` // Migration-only legacy field.
	Libraries        []string          `json:"libraries"`
	AllGames         bool              `json:"allGames"`
	Games            []string          `json:"games"`
	Preferences      map[string]string `json:"preferences"`
	Favorites        map[string]bool   `json:"favorites"`
	Salt             string            `json:"salt,omitempty"`
	Hash             string            `json:"hash,omitempty"`
}

// Write-only DTO for POST /api/profiles so unknown/legacy membership group fields are rejected.
type profileWriteInput struct {
	ID               string            `json:"id"`
	Nickname         string            `json:"nickname"`
	Avatar           string            `json:"avatar,omitempty"`
	GuardianID       string            `json:"guardianID,omitempty"`
	Hidden           bool              `json:"hidden,omitempty"`
	ForcePINChange   bool              `json:"forcePINChange,omitempty"`
	UsesGuardianPIN  bool              `json:"usesGuardianPIN,omitempty"`
	TourPending      bool              `json:"tourPending,omitempty"`
	PINRequired      *bool             `json:"pinRequired,omitempty"`
	Roles            []string          `json:"roles"`
	UnprotectedAdmin bool              `json:"unprotectedAdmin,omitempty"`
	HasSavedPIN      bool              `json:"hasSavedPIN,omitempty"`
	AllLibraries     bool              `json:"allLibraries"`
	Libraries        []string          `json:"libraries"`
	AllGames         bool              `json:"allGames"`
	Games            []string          `json:"games"`
	Preferences      map[string]string `json:"preferences"`
	Favorites        map[string]bool   `json:"favorites"`
	Salt             string            `json:"salt,omitempty"`
	Hash             string            `json:"hash,omitempty"`
}

func (in profileWriteInput) toProfile() familyProfile {
	return familyProfile{
		ID:               in.ID,
		Nickname:         in.Nickname,
		Avatar:           in.Avatar,
		GuardianID:       in.GuardianID,
		Hidden:           in.Hidden,
		ForcePINChange:   in.ForcePINChange,
		UsesGuardianPIN:  in.UsesGuardianPIN,
		TourPending:      in.TourPending,
		PINRequired:      in.PINRequired,
		Roles:            in.Roles,
		UnprotectedAdmin: in.UnprotectedAdmin,
		HasSavedPIN:      in.HasSavedPIN,
		AllLibraries:     in.AllLibraries,
		Libraries:        in.Libraries,
		AllGames:         in.AllGames,
		Games:            in.Games,
		Preferences:      in.Preferences,
		Favorites:        in.Favorites,
		Salt:             in.Salt,
		Hash:             in.Hash,
	}
}

const groupMigrationVersion = 2

type profileDatabase struct {
	Version              int                      `json:"version"`
	Enabled              bool                     `json:"enabled"`
	Epoch                uint64                   `json:"epoch"`
	Roles                map[string]familyRole    `json:"roles"`
	Groups               map[string]familyGroup   `json:"groups,omitempty"` // Migration-only legacy field.
	SelectionVersion     int                      `json:"selectionVersion,omitempty"`
	GroupDefaultsVersion int                      `json:"groupDefaultsVersion,omitempty"`
	GuardianNames        map[string]string        `json:"guardianNames,omitempty"`
	Profiles             map[string]familyProfile `json:"profiles"`
}
type profileSession struct {
	Home, Profile, GuardianID string
	Guardian                  bool
	PINAuthenticated          bool
	Epoch                     uint64
	Until                     time.Time
}
type profileContext struct {
	Profile          familyProfile
	Rules            map[string]accessRule
	Epoch            uint64
	PINAuthenticated bool
}
type profileContextKey struct{}
type familyExportKey struct{}

var profileMu sync.Mutex
var profileSessions = map[string]profileSession{}
var profileAttempts = map[string]pinBudget{}
var profileCache *profileDatabase
var profileCacheHome string
var profileCacheStamp time.Time
var profileCacheSize int64

const maxProfileData = 32 << 20

func profilePath() string { return filepath.Join(settingsHome, familyProfilesFilename) }
func defaultProfileDB() *profileDatabase {
	roles := map[string]familyRole{}
	for _, item := range []struct{ ID, Name string }{{"child", "Child"}, {"adult", "Adult"}, {"administrator", "Guardian"}} {
		rules := map[string]accessRule{}
		for action := range accessActions {
			rules[action] = accessRule{Mode: "allow"}
		}
		switch item.ID {
		case "child":
			for _, action := range []string{"settings", "advanced", "libraryManager", "sources", "storage", "refresh", "logging", "logs", "health", "healthView", "export", "restore", "setup", "covers", "titles", "metadata", "admin"} {
				rules[action] = accessRule{Mode: "disable", Hidden: true}
			}
		case "adult":
			for _, action := range []string{"admin", "libraryManager", "sources", "storage", "refresh", "logging", "logs", "health", "healthView", "export", "restore", "setup", "covers", "titles", "metadata"} {
				rules[action] = accessRule{Mode: "guardian"}
			}
		}
		rules["wipe"] = accessRule{Mode: "guardian", Hidden: item.ID == "child"}
		roles[item.ID] = familyRole{ID: item.ID, Name: item.Name, Template: item.ID, Rules: rules}
	}
	return &profileDatabase{Version: 1, SelectionVersion: 1, GroupDefaultsVersion: groupMigrationVersion, Epoch: 1, Roles: roles, Profiles: map[string]familyProfile{}}
}

func cloneProfileDB(value *profileDatabase) *profileDatabase {
	if value == nil {
		return &profileDatabase{}
	}
	copyDB := *value
	if value.Roles != nil {
		copyDB.Roles = make(map[string]familyRole, len(value.Roles))
		for id, role := range value.Roles {
			role.Rules = maps.Clone(role.Rules)
			copyDB.Roles[id] = role
		}
	}
	if len(value.Groups) > 0 {
		copyDB.Groups = make(map[string]familyGroup, len(value.Groups))
		for id, group := range value.Groups {
			group.Roles = slices.Clone(group.Roles)
			group.Libraries = slices.Clone(group.Libraries)
			group.Rules = maps.Clone(group.Rules)
			copyDB.Groups[id] = group
		}
	} else {
		copyDB.Groups = nil
	}
	copyDB.GuardianNames = maps.Clone(value.GuardianNames)
	if value.Profiles != nil {
		copyDB.Profiles = make(map[string]familyProfile, len(value.Profiles))
		for id, p := range value.Profiles {
			if p.PINRequired != nil {
				req := *p.PINRequired
				p.PINRequired = &req
			}
			p.Roles = slices.Clone(p.Roles)
			if len(p.Groups) > 0 {
				p.Groups = slices.Clone(p.Groups)
			} else {
				p.Groups = nil
			}
			p.Libraries = slices.Clone(p.Libraries)
			p.Games = slices.Clone(p.Games)
			p.Preferences = maps.Clone(p.Preferences)
			p.Favorites = maps.Clone(p.Favorites)
			copyDB.Profiles[id] = p
		}
	}
	return &copyDB
}

// Caller must hold profileMu.
func resetProfileStateLocked() {
	profileCache = nil
	profileCacheHome = ""
	profileSessions = map[string]profileSession{}
	profileEdits = map[string]profileEditSession{}
	profileAttempts = map[string]pinBudget{}
}
func readProfileDBLocked() (*profileDatabase, error) {
	info, err := os.Stat(profilePath())
	if os.IsNotExist(err) {
		return defaultProfileDB(), nil
	}
	if err != nil || !info.Mode().IsRegular() || info.Size() > maxProfileData {
		return nil, errors.New("Family profile storage is unavailable")
	}
	if profileCache != nil && profileCacheHome == settingsHome && profileCacheSize == info.Size() && profileCacheStamp.Equal(info.ModTime()) {
		return profileCache, nil
	}
	data, err := os.ReadFile(profilePath())
	if err != nil {
		return nil, errors.New("Family profile storage is unavailable")
	}
	var value profileDatabase
	if json.Unmarshal(data, &value) != nil {
		return nil, errors.New("Family profile storage is unavailable")
	}
	if prepareProfileDB(&value) != nil {
		return nil, errors.New("Family profile storage is unavailable")
	}
	profileCache = &value
	profileCacheHome = settingsHome
	profileCacheSize = info.Size()
	profileCacheStamp = info.ModTime()
	return &value, nil
}
func saveProfileDBLocked(value *profileDatabase, invalidate bool) error {
	if invalidate {
		value.Epoch++
	}
	if err := validateProfileDB(value); err != nil {
		return err
	}
	data, err := json.Marshal(value)
	if err != nil || len(data) > maxProfileData {
		return errors.New("Family profiles exceed available document capacity")
	}
	if err := saveJSONFile(profilePath(), value, 0600); err != nil {
		return errors.New("Could not save family profiles")
	}
	profileCache = nil
	if invalidate {
		profileSessions = map[string]profileSession{}
		profileEdits = map[string]profileEditSession{}
	}
	return nil
}
func validProfileName(value string) bool {
	return utf8.ValidString(value) && len(strings.TrimSpace(value)) > 0 && utf8.RuneCountInString(value) <= 60 && !strings.ContainsAny(value, "\x00\r\n")
}
func validProfileID(value string) bool {
	return len(value) > 0 && len(value) <= 128 && !strings.ContainsAny(value, "\x00\r\n/\\")
}

// Colors are presentation-only and never influence permission inheritance.
func validProfileColor(value string) bool {
	if value == "" {
		return true
	}
	if len(value) != 7 || value[0] != '#' {
		return false
	}
	_, err := hex.DecodeString(value[1:])
	return err == nil
}
func validateRoleMap(roles map[string]familyRole) error {
	for id, role := range roles {
		if id != role.ID || !validProfileID(id) || !validProfileName(role.Name) || !validProfileColor(role.Color) {
			return errors.New("Choose a valid role name")
		}
		for action, rule := range role.Rules {
			if _, ok := accessActions[action]; !ok {
				return errors.New("Unknown role permission")
			}
			if rule.Mode != "allow" && rule.Mode != "pin" && rule.Mode != "guardian" && rule.Mode != "disable" {
				return errors.New("Invalid role permission")
			}
			if rule.Level != "" && rule.Level != "basic" && rule.Level != "advanced" {
				return errors.New("Invalid role category")
			}
		}
	}
	return nil
}

func validateLegacyProfileDB(value *profileDatabase) error {
	if value == nil || value.Version != 1 || value.Roles == nil || value.Profiles == nil {
		return errors.New("Invalid family profile data")
	}
	if err := validateRoleMap(value.Roles); err != nil {
		return err
	}
	for id, group := range value.Groups {
		for action, rule := range group.Rules {
			if _, ok := accessActions[action]; !ok || (rule.Mode != "allow" && rule.Mode != "pin" && rule.Mode != "guardian" && rule.Mode != "disable") || (rule.Level != "" && rule.Level != "basic" && rule.Level != "advanced") {
				return errors.New("Invalid group permission")
			}
		}
		if group.ID == "g-guardians" && len(group.Rules) != 0 {
			return errors.New("Guardian permissions are managed through Manage Guardians")
		}
		if !validProfileColor(group.Color) {
			return errors.New("Choose a valid group color")
		}
		if group.LibraryPolicy != "" && group.LibraryPolicy != "selected" && group.LibraryPolicy != "all" {
			return errors.New("Invalid group library policy")
		}
		if group.ID == "g-guardians" && (group.LibraryPolicy != "" || len(group.Libraries) != 0) {
			return errors.New("Guardian profiles retain access to all libraries")
		}
		for _, library := range group.Libraries {
			if library == "" || len(library) > 512 || strings.ContainsAny(library, "\x00\r\n") {
				return errors.New("Invalid group library selection")
			}
		}
		if id != group.ID || !validProfileID(id) || !validProfileName(group.Name) || len(group.Roles) == 0 {
			return errors.New("Choose a group name and at least one role")
		}
		for _, role := range group.Roles {
			if _, ok := value.Roles[role]; !ok {
				return errors.New("A group role is unavailable")
			}
		}
	}
	for _, profile := range value.Profiles {
		for _, groupID := range profile.Groups {
			if _, ok := value.Groups[groupID]; !ok {
				if profile.UsesGuardianPIN && groupID == "g-guardians" && len(value.Groups) == 0 {
					continue
				}
				return errors.New("A selected group is unavailable")
			}
		}
	}
	return nil
}

func validateProfileDB(value *profileDatabase) error {
	if value == nil || value.Version != 1 || value.Roles == nil || value.Profiles == nil {
		return errors.New("Invalid family profile data")
	}
	if len(value.Groups) > 0 {
		return errors.New("Membership groups are no longer supported")
	}
	for id, name := range value.GuardianNames {
		if (id != "guardian-1" && id != "guardian-2") || !validProfileName(name) {
			return errors.New("Invalid Guardian nickname")
		}
	}
	if err := validateRoleMap(value.Roles); err != nil {
		return err
	}
	linked := map[string]string{}
	for id, profile := range value.Profiles {
		if id != profile.ID || !validProfileID(id) {
			return errors.New("Invalid profile identity")
		}
		if len(profile.Groups) > 0 || profile.InheritLibraries {
			return errors.New("Membership groups are no longer supported")
		}
		missingName, missingRole := !validProfileName(profile.Nickname), len(profile.Roles) == 0
		if missingName && missingRole {
			return errors.New("Choose a nickname and at least one role")
		}
		if missingName {
			return errors.New("Choose a nickname")
		}
		if missingRole {
			return errors.New("Choose at least one role")
		}
		if len(profile.Roles) > 1 {
			return errors.New("Choose exactly one role")
		}
		for _, role := range profile.Roles {
			if _, ok := value.Roles[role]; !ok {
				return errors.New("A selected role is unavailable")
			}
		}
		if profile.UsesGuardianPIN {
			id := guardianID(profile.GuardianID)
			if id != "guardian-1" && id != "guardian-2" {
				return errors.New("Choose an available Guardian PIN")
			}
			if previous := linked[id]; previous != "" && previous != profile.ID {
				return errors.New("Each Guardian PIN can belong to only one profile")
			}
			linked[id] = profile.ID
			if !profileRequiresPIN(profile) || !containsProfileID(profile.Roles, "administrator") || profile.Hash != "" || profile.Salt != "" {
				return errors.New("Guardian-linked profiles must use the Guardian role and shared PIN")
			}
		} else if !profileRequiresPIN(profile) {
			if profileHasAdministrativeActions(value, profile) && !profile.UnprotectedAdmin {
				return fmt.Errorf("Set a PIN for %s before granting administrative permissions", profile.Nickname)
			}
			if profile.Salt != "" || profile.Hash != "" {
				return errors.New("Unprotected profiles must not retain a PIN verifier")
			}
		} else {
			salt, e1 := base64.StdEncoding.DecodeString(profile.Salt)
			hash, e2 := base64.StdEncoding.DecodeString(profile.Hash)
			if e1 != nil || e2 != nil || len(salt) != 16 || len(hash) != 32 {
				return errors.New("Invalid profile PIN verifier")
			}
		}
		if err := validateProfileAvatar(profile.Avatar); err != nil {
			return err
		}
		if err := validatePreferences(profile.Preferences); err != nil {
			return err
		}
		for _, entry := range append(append([]string{}, profile.Libraries...), profile.Games...) {
			if len(entry) > 512 || strings.ContainsAny(entry, "\x00\r\n") {
				return errors.New("Invalid library or game selection")
			}
		}
	}
	return nil
}
func profileCookie(r *http.Request) string {
	cookie, err := r.Cookie("gameshelf-profile")
	if err != nil || len(cookie.Value) != 64 {
		return ""
	}
	return cookie.Value
}
func profileView(r *http.Request) *profileContext {
	value, _ := r.Context().Value(profileContextKey{}).(*profileContext)
	return value
}
func roleRank(mode string) int {
	switch mode {
	case "disable":
		return 4
	case "guardian":
		return 3
	case "pin":
		return 2
	default:
		return 1
	}
}
func mergedProfileRules(db *profileDatabase, p familyProfile) map[string]accessRule {
	if len(p.Roles) > 1 {
		p.Roles = p.Roles[:1]
	}
	return legacyGroupRules(db, p)
}

// Only legacy group conversion needs to fold multiple permission bundles.
func legacyGroupRules(db *profileDatabase, p familyProfile) map[string]accessRule {
	bundles := make([]map[string]accessRule, 0, len(p.Roles))
	for _, id := range p.Roles {
		bundles = append(bundles, db.Roles[id].Rules)
	}
	result := map[string]accessRule{}
	for action := range accessActions {
		first := true
		var picked accessRule
		for _, rules := range bundles {
			candidate := rules[action]
			if candidate.Mode == "" {
				candidate.Mode = "allow"
			}
			if first || roleRank(candidate.Mode) < roleRank(picked.Mode) {
				picked = candidate
				first = false
			} else if roleRank(candidate.Mode) == roleRank(picked.Mode) {
				picked.Hidden = picked.Hidden && candidate.Hidden
			}
		}
		result[action] = picked
	}
	if p.UsesGuardianPIN {
		for action := range result {
			result[action] = accessRule{Mode: "allow"}
			if action == "admin" || action == "libraryManager" {
				result[action] = accessRule{Mode: "allow", Level: "basic"}
			}
		}
	} else {
		enforceGuardianManagedRoleRules("", result)
	}
	wipe := result["wipe"]
	wipe.Mode = "guardian"
	result["wipe"] = wipe
	return result
}

func profileMode(r *http.Request, action string) string {
	if value := profileView(r); value != nil {
		return value.Rules[action].Mode
	}
	return "allow"
}
func localLibraryID(root string) string {
	sum := sha256.Sum256([]byte(filepath.Clean(root)))
	return fmt.Sprintf("folder-%x", sum[:16])
}
func profileLibraryID(entry *gameEntry) string {
	if entry.NetworkID != "" {
		return entry.NetworkID
	}
	return localLibraryID(entryRootDir(entry))
}
func containsProfileID(values []string, id string) bool {
	for _, value := range values {
		if value == id {
			return true
		}
	}
	return false
}
func profileAllows(r *http.Request, entry *gameEntry) bool {
	view := profileView(r)
	if view == nil {
		return true
	}
	p := view.Profile
	return (p.AllLibraries || containsProfileID(p.Libraries, profileLibraryID(entry))) && (p.AllGames || containsProfileID(p.Games, entry.Game.ID))
}
func profileGame(r *http.Request, entry *gameEntry) Game {
	value := entry.Game
	value.LibraryID = profileLibraryID(entry)
	if view := profileView(r); view != nil {
		value.Favorite = view.Profile.Favorites[value.ID]
	}
	return value
}
func combinedAccessPolicy(r *http.Request, policy *accessPolicy) *accessPolicy {
	view := profileView(r)
	if view == nil && r.Context().Value(familyExportKey{}) != true {
		return policy
	}
	result := &accessPolicy{Rules: map[string]accessRule{}}
	if policy != nil {
		result.Remember = policy.Remember
		for action, rule := range policy.Rules {
			result.Rules[action] = rule
		}
	}
	// Export and restore require a Guardian PIN while Family Profiles are enabled.
	// A role can still disable them, but cannot weaken the Guardian requirement.
	for _, action := range []string{"export", "restore"} {
		if rule := result.Rules[action]; rule.Mode != "disable" {
			rule.Mode = "guardian"
			result.Rules[action] = rule
		}
	}
	if view == nil {
		return result
	}
	for action, role := range view.Rules {
		rule := result.Rules[action]
		if roleRank(role.Mode) > roleRank(rule.Mode) {
			rule.Mode = role.Mode
		}
		rule.Hidden = rule.Hidden || role.Hidden
		if role.Level != "" {
			rule.Level = role.Level
		}
		result.Rules[action] = rule
	}
	if !view.Profile.UsesGuardianPIN {
		enforceGuardianManagedRoleRules("", result.Rules)
	}
	if !view.Profile.AllLibraries || !view.Profile.AllGames {
		for _, action := range []string{"libraryManager", "sources", "storage", "refresh", "logging", "logs", "health", "healthView", "export", "restore", "wipe", "setup"} {
			rule := result.Rules[action]
			if rule.Mode != "disable" {
				rule.Mode = "guardian"
			}
			result.Rules[action] = rule
		}
	}
	return result
}
func guardianMenu(r *http.Request) bool { return hasPINGrant(r, "admin") }
func profileGate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := r.URL.Path
		if !strings.HasPrefix(path, "/api/") && !strings.HasPrefix(path, "/download") && !strings.HasPrefix(path, "/covers/") {
			next.ServeHTTP(w, r)
			return
		}
		isProfiles := strings.HasPrefix(path, "/api/profiles")
		isAccess := strings.HasPrefix(path, "/api/access")
		profileMu.Lock()
		db, err := readProfileDBLocked()
		if err != nil {
			profileMu.Unlock()
			http.Error(w, "Family profiles unavailable. Ask a Guardian to check saved data.", 503)
			return
		}
		enabled := db.Enabled && !setupRequired.Load()
		r = r.WithContext(context.WithValue(r.Context(), profilesEnabledKey{}, db.Enabled))
		// A Guardian menu or setup can reach the access gate without a profile.
		if db.Enabled {
			r = r.WithContext(context.WithValue(r.Context(), familyExportKey{}, true))
		}
		session, ok := profileSessions[profileCookie(r)]
		if ok && (session.Home != settingsHome || session.Epoch != db.Epoch || time.Now().After(session.Until)) {
			ok = false
		}
		var view *profileContext
		if ok {
			if profile, exists := sessionProfile(db, session); exists {
				view = &profileContext{
					Profile:          profile,
					Rules:            mergedProfileRules(db, profile),
					Epoch:            db.Epoch,
					PINAuthenticated: session.PINAuthenticated && profileRequiresPIN(profile) && !profile.ForcePINChange,
				}
			}
		}
		profileMu.Unlock()
		if enabled && view == nil && !isAccess && !isProfiles && !guardianMenu(r) {
			writeAccessError(w, 401, "profile_required", nil, "Choose your family profile.")
			return
		}
		if enabled {
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Add("Vary", "Cookie")
		}
		if enabled && view != nil {
			r = r.WithContext(context.WithValue(r.Context(), profileContextKey{}, view))
		}
		for _, prefix := range []string{"/covers/", "/download/", "/api/game-files/", "/api/game-file/", "/api/covers/", "/api/cover-source/", "/api/cover-fit/", "/api/game-title/", "/api/favorite/", "/api/metadata-reset/"} {
			if strings.HasPrefix(path, prefix) {
				entry := getGameEntryByID(strings.TrimPrefix(path, prefix))
				if entry == nil || !profileAllows(r, entry) {
					http.NotFound(w, r)
					return
				}
				break
			}
		}
		if path == "/download-cart" || path == "/download-playlist" {
			for _, id := range r.URL.Query()["game"] {
				entry := getGameEntryByID(id)
				if entry == nil || !profileAllows(r, entry) {
					http.NotFound(w, r)
					return
				}
			}
		}
		if view != nil && (!view.Profile.AllLibraries || !view.Profile.AllGames) && !hasPINGrant(r, "libraryManager") {
			if path == "/api/source-status" {
				profileReply(w, map[string]any{"busy": false, "sources": []any{}})
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
func publicProfile(p familyProfile) familyProfile {
	p.Groups = nil
	p.InheritLibraries = false
	p.HasSavedPIN = p.Hash != "" || p.UsesGuardianPIN
	p.Salt = ""
	p.Hash = ""
	return p
}
func currentProfileLocked(r *http.Request, db *profileDatabase) (familyProfile, bool) {
	session, ok := profileSessions[profileCookie(r)]
	if !ok || session.Home != settingsHome || session.Epoch != db.Epoch || time.Now().After(session.Until) {
		return familyProfile{}, false
	}
	return sessionProfile(db, session)
}
func profileReply(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	json.NewEncoder(w).Encode(value)
}
const (
	maxProfileAuthBody   int64 = 4096
	maxProfileSelfBody   int64 = 256 << 10
	maxProfileManageBody int64 = 512 << 10
)

func decodeProfileBody(w http.ResponseWriter, r *http.Request, limit int64, value any) bool {
	if limit <= 0 || limit > maxProfileData {
		limit = maxProfileManageBody
	}
	data, err := io.ReadAll(io.LimitReader(r.Body, limit+1))
	if err != nil {
		http.Error(w, "Send one valid profile document.", http.StatusBadRequest)
		return false
	}
	if int64(len(data)) > limit {
		http.Error(w, "Profile request body exceeds limit.", http.StatusRequestEntityTooLarge)
		return false
	}
	if !json.Valid(data) {
		http.Error(w, "Send one valid profile document.", http.StatusBadRequest)
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if decoder.Decode(value) != nil {
		http.Error(w, "Invalid profile options.", http.StatusBadRequest)
		return false
	}
	return true
}
func profileLibraries() []map[string]string {
	settingsMu.RLock()
	settings := configuredSettings
	settingsMu.RUnlock()
	list := []map[string]string{}
	for _, root := range libraryRoots(settings) {
		list = append(list, map[string]string{"id": localLibraryID(root), "name": filepath.Base(root), "location": root})
	}
	for _, source := range settings.Sources {
		list = append(list, map[string]string{"id": source.ID, "name": source.Name, "location": source.URL})
	}
	return list
}
func handleProfiles(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	manage := r.URL.Query().Get("manage") == "1" || r.Method != "GET"
	if r.Method != "GET" {
		accessConfigMu.Lock()
		defer accessConfigMu.Unlock()
		setupMu.Lock()
		defer setupMu.Unlock()
	}
	if manage && !checkAccess(w, r, []string{"admin"}) {
		return
	}
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	if err != nil {
		http.Error(w, err.Error(), 503)
		return
	}
	if r.Method == "GET" {
		if manage {
			profiles := []familyProfile{}
			for _, p := range db.Profiles {
				profiles = append(profiles, publicProfile(p))
			}
			sort.Slice(profiles, func(i, j int) bool {
				return strings.ToLower(profiles[i].Nickname) < strings.ToLower(profiles[j].Nickname)
			})
			groups := map[string]string{}
			for action := range accessActions {
				groups[action] = accessGroup(action)
			}
			profileReply(w, map[string]any{"enabled": db.Enabled, "profiles": profiles, "roles": db.Roles, "roleDefaults": defaultProfileDB().Roles, "libraries": profileLibraries(), "actions": accessActions, "levels": accessDefaultLevels, "groups": groups, "pinProtectedActions": profileAdministrativeActions, "guardianManagedActions": guardianManagedActions, "guardians": publicGuardiansWithDB(db), "guardianConfigured": guardianAvailable()})
			return
		}
		roleNames := map[string]string{}
		for id, role := range db.Roles {
			roleNames[id] = role.Name
		}
		profiles := []map[string]any{}
		for _, p := range db.Profiles {
			if p.Hidden {
				continue
			}
			profiles = append(profiles, map[string]any{"id": p.ID, "nickname": p.Nickname, "avatar": p.Avatar, "pinRequired": profileRequiresPIN(p), "roles": p.Roles, "usesGuardianPIN": p.UsesGuardianPIN, "guardianID": p.GuardianID})
		}
		sort.Slice(profiles, func(i, j int) bool { return profiles[i]["nickname"].(string) < profiles[j]["nickname"].(string) })
		p, active := currentProfileLocked(r, db)
		var current any
		if active && db.Enabled {
			current = publicProfile(p)
		}
		profileReply(w, map[string]any{"enabled": db.Enabled, "needsProfile": db.Enabled && !setupRequired.Load() && !active, "profiles": profiles, "guardians": publicGuardiansWithDB(db), "guardianConfigured": guardianAvailable(), "roleNames": roleNames, "roleColors": func() map[string]string {
			colors := map[string]string{}
			for id, role := range db.Roles {
				colors[id] = role.Color
			}
			return colors
		}(), "active": current, "backupRequiresPassphrase": profileBackupNeedsKey(db), "hasProfileData": func() bool { _, err := os.Stat(profilePath()); return err == nil }()})
		return
	}
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	var body struct {
		Operation        string
		Profile          profileWriteInput
		Role             familyRole
		PIN              string
		ConfirmPIN       string
		ClearAvatar      bool
		AcknowledgeAdmin bool
		Enabled          *bool
	}
	if !decodeProfileBody(w, r, maxProfileManageBody, &body) {
		return
	}
	copy := cloneProfileDB(db)
	var savedProfile *familyProfile
	var pinSyncOld, pinSyncNext *pinRecord
	switch body.Operation {
	case "configure":
		if body.Enabled == nil {
			http.Error(w, "Choose whether profiles are enabled.", 400)
			return
		}
		wasEnabled := copy.Enabled
		reEnabling := !wasEnabled && *body.Enabled
		disabling := wasEnabled && !*body.Enabled
		authGuardianSlot := ""
		if *body.Enabled {
			record, err := readPINRecord()
			if err != nil || record == nil {
				writeAccessError(w, 428, "pin_setup_required", nil, "Create a Guardian profile and PIN before enabling profiles.")
				return
			}
			if reEnabling {
				if !checkFreshPIN(w, r, []string{"admin"}) {
					return
				}
				authGuardianSlot = approvedGuardianID(r)
				if authGuardianSlot == "" {
					writeAccessError(w, 403, "guardian_required", []string{"admin"}, "Sign in with a GameShelf Guardian PIN to re-enable Family Profiles.")
					return
				}
			}
		}
		if disabling && !checkFreshPIN(w, r, []string{"admin"}) {
			return
		}
		copy.Enabled = *body.Enabled
		if err := validateProfileDB(copy); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		if err := saveProfileDBLocked(copy, true); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		if disabling {
			accessMu.Lock()
			accessSessions = map[string]*pinSession{}
			accessMu.Unlock()
			for _, name := range []string{"gameshelf-profile", "gameshelf-family", "gameshelf-once", "gameshelf-profile-edit"} {
				path := "/"
				if name == "gameshelf-profile-edit" {
					path = "/api/profiles"
				}
				http.SetCookie(w, &http.Cookie{Name: name, Value: "", Path: path, MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
			}
			auditProfile(r, "Family profiles disabled")
			profileReply(w, map[string]any{"saved": true, "enabled": false})
			return
		}
		if reEnabling {
			now := time.Now()
			activeProf := standaloneGuardianFor(authGuardianSlot)
			isStandalone := true
			for _, candidate := range copy.Profiles {
				if candidate.UsesGuardianPIN && guardianID(candidate.GuardianID) == authGuardianSlot {
					activeProf = candidate
					isStandalone = false
					break
				}
			}
			profileToken, tokenErr := randomKey()
			if tokenErr != nil {
				http.Error(w, "Could not establish Guardian session.", 503)
				return
			}
			profileSessions[profileToken] = profileSession{
				Home:             settingsHome,
				Profile:          activeProf.ID,
				Guardian:         isStandalone,
				GuardianID:       authGuardianSlot,
				Epoch:            copy.Epoch,
				Until:            now.Add(8 * time.Hour),
				PINAuthenticated: true,
			}
			http.SetCookie(w, &http.Cookie{Name: "gameshelf-profile", Value: profileToken, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
			replaceRequestCookie(r, "gameshelf-profile", profileToken)

			accessID := ensurePINSession(w, r)
			accessMu.Lock()
			for _, session := range accessSessions {
				session.Grants = map[string]time.Time{}
				session.Permits = map[string]pinPermit{}
				session.Menus = nil
				session.Epoch++
			}
			if accessID != "" {
				if session := accessSessions[accessID]; session != nil {
					session.GuardianID = authGuardianSlot
				}
			}
			accessMu.Unlock()

			leaseToken, lease, leased := grantMenuLease(w, r, []string{"admin"})
			auditProfile(r, "Family profiles re-enabled by "+authGuardianSlot)
			reply := map[string]any{
				"saved":      true,
				"enabled":    true,
				"guardianID": authGuardianSlot,
				"profile":    publicProfile(activeProf),
			}
			if leased {
				reply["lease"] = leaseToken
				reply["expiresAt"] = lease.Until
				reply["gates"] = lease.Scopes
			}
			profileReply(w, reply)
			return
		}
		auditProfile(r, "Family profile configuration changed (configure)")
		profileReply(w, map[string]any{"saved": true, "enabled": copy.Enabled})
		return
	case "createGuardianProfile", "promoteGuardianProfile":
		if !validPIN(body.PIN) || body.PIN != body.ConfirmPIN {
			http.Error(w, "Enter the same 4-digit PIN twice.", 400)
			return
		}
		oldRecord, pinErr := readPINRecord()
		if pinErr != nil {
			http.Error(w, "Family controls unavailable.", 503)
			return
		}
		slot, slotErr := nextAvailableGuardianSlot(oldRecord, body.Profile.GuardianID)
		if slotErr != nil {
			status := 400
			if errors.Is(slotErr, errGuardianSlotsFull) {
				status = 409
			}
			http.Error(w, slotErr.Error(), status)
			return
		}
		var p familyProfile
		if body.Operation == "createGuardianProfile" {
			if body.Profile.ID != "" {
				if _, exists := copy.Profiles[body.Profile.ID]; exists {
					http.Error(w, "Use Guardian promotion for an existing profile.", 400)
					return
				}
			}
			p = body.Profile.toProfile()
			key, keyErr := randomKey()
			if keyErr != nil {
				http.Error(w, "Could not create profile.", 503)
				return
			}
			p.ID = "p-" + key[:24]
			p.Nickname = strings.TrimSpace(p.Nickname)
			avatar, avatarErr := normalizeProfileAvatar(p.Avatar)
			if avatarErr != nil {
				http.Error(w, avatarErr.Error(), 400)
				return
			}
			p.Avatar = avatar
			if p.Preferences == nil {
				p.Preferences = map[string]string{}
			}
			p.Favorites = nil
		} else {
			old, exists := copy.Profiles[body.Profile.ID]
			if !exists {
				http.Error(w, "Choose an existing profile to promote.", 404)
				return
			}
			if old.UsesGuardianPIN {
				http.Error(w, "This profile is already a GameShelf Guardian.", 409)
				return
			}
			p = old
			if trimmed := strings.TrimSpace(body.Profile.Nickname); trimmed != "" {
				p.Nickname = trimmed
			}
			if body.Profile.Avatar != "" || body.ClearAvatar {
				avatar, avatarErr := normalizeProfileAvatar(body.Profile.Avatar)
				if avatarErr != nil {
					http.Error(w, avatarErr.Error(), 400)
					return
				}
				p.Avatar = avatar
			}
			if body.Profile.Preferences != nil {
				merged := map[string]string{}
				for k, v := range old.Preferences {
					merged[k] = v
				}
				for k, v := range body.Profile.Preferences {
					merged[k] = v
				}
				p.Preferences = merged
			}
		}
		required := true
		p.GuardianID = slot
		p.UsesGuardianPIN = true
		p.Salt = ""
		p.Hash = ""
		p.HasSavedPIN = false
		p.PINRequired = &required
		p.Roles = []string{"administrator"}
		p.Groups = nil
		p.AllLibraries = true
		p.InheritLibraries = false
		p.Libraries = nil
		p.AllGames = true
		p.Games = nil
		p.ForcePINChange = false
		p.UnprotectedAdmin = false
		if body.Enabled != nil && *body.Enabled {
			copy.Enabled = true
		}
		copy.Profiles[p.ID] = p
		if err := validateProfileDB(copy); err != nil {
			http.Error(w, err.Error(), 400)
			return
		}
		nextRecord, recErr := prepareGuardianPINRecord(oldRecord, slot, body.PIN, p.Nickname)
		if recErr != nil {
			http.Error(w, recErr.Error(), 400)
			return
		}
		commitGuardianProfileWrite(w, r, db, copy, oldRecord, nextRecord, slot, p, body.Operation)
		return
	case "profile", "linkGuardian", "unlinkGuardian":
		p := body.Profile.toProfile()
		old, exists := copy.Profiles[p.ID]
		if body.Operation == "profile" && (p.UsesGuardianPIN != old.UsesGuardianPIN || p.UsesGuardianPIN && guardianID(p.GuardianID) != guardianID(old.GuardianID)) {
			http.Error(w, "Use Guardian promotion or removal to change a profile's Guardian status.", 400)
			return
		}
		if body.Operation == "linkGuardian" && !p.UsesGuardianPIN || body.Operation == "unlinkGuardian" && (!exists || !old.UsesGuardianPIN || p.UsesGuardianPIN) {
			http.Error(w, "Choose a valid Guardian profile link.", 400)
			return
		}
		if !p.UsesGuardianPIN && containsProfileID(p.Roles, "administrator") {
			http.Error(w, "The Guardian role requires a Guardian PIN.", 400)
			return
		}
		if !exists {
			key, err := randomKey()
			if err != nil {
				http.Error(w, "Could not create profile.", 503)
				return
			}
			p.ID = "p-" + key[:24]
		}
		if exists && p.PINRequired == nil {
			p.PINRequired = old.PINRequired
		}
		if exists && p.Avatar == "" && !body.ClearAvatar {
			p.Avatar = old.Avatar
		}
		p.Salt = old.Salt
		p.Hash = old.Hash
		p.HasSavedPIN = false
		if p.Preferences == nil {
			p.Preferences = old.Preferences
		} else {
			merged := map[string]string{}
			for key, value := range old.Preferences {
				merged[key] = value
			}
			for key, value := range p.Preferences {
				merged[key] = value
			}
			p.Preferences = merged
		}
		p.Favorites = old.Favorites
		p.Nickname = strings.TrimSpace(p.Nickname)
		avatar, avatarErr := normalizeProfileAvatar(p.Avatar)
		if avatarErr != nil {
			http.Error(w, avatarErr.Error(), 400)
			return
		}
		p.Avatar = avatar
		if p.UsesGuardianPIN {
			record, _ := readPINRecord()
			if _, exists := guardianCredentialByID(record, p.GuardianID); !exists {
				writeAccessError(w, 428, "pin_setup_required", []string{"admin"}, "Create a Guardian PIN before linking a profile.")
				return
			}
			p.GuardianID = guardianID(p.GuardianID)
			p.Salt = ""
			p.Hash = ""
			required := true
			p.PINRequired = &required
			p.Roles = []string{"administrator"}
			p.Groups = nil
			p.AllLibraries = true
			p.InheritLibraries = false
			p.AllGames = true
			p.Libraries = nil
			p.Games = nil
			p.ForcePINChange = false
			p.UnprotectedAdmin = false
		} else if !profileRequiresPIN(p) {
			if profileHasAdministrativeActions(copy, p) && (!p.UnprotectedAdmin || !body.AcknowledgeAdmin) {
				http.Error(w, "Acknowledge administrative access without a profile PIN before saving.", 400)
				return
			}
			p.Salt = ""
			p.Hash = ""
		} else if !exists || old.Hash == "" || body.PIN != "" {
			if !validPIN(body.PIN) || body.PIN != body.ConfirmPIN {
				http.Error(w, "Enter the same 4-digit PIN twice.", 400)
				return
			}
			key, err := randomKey()
			if err != nil {
				http.Error(w, "Could not create profile PIN.", 503)
				return
			}
			salt, _ := hex.DecodeString(key[:32])
			hash, err := pbkdf2.Key(sha256.New, body.PIN, salt, pinIterations, 32)
			if err != nil {
				http.Error(w, "Could not create profile PIN.", 503)
				return
			}
			p.Salt = base64.StdEncoding.EncodeToString(salt)
			p.Hash = base64.StdEncoding.EncodeToString(hash)
		}
		if !profileRequiresPIN(p) {
			p.ForcePINChange = false
		} else {
			p.UnprotectedAdmin = false
		}
		if !p.UsesGuardianPIN {
			p.GuardianID = ""
		}
		if old.UsesGuardianPIN && !p.UsesGuardianPIN && p.Avatar == "builtin:ember-knight" {
			p.Avatar = "builtin:moonlit-knight"
		}
		if p.Avatar == "builtin:ember-knight" && !containsProfileID(p.Roles, "administrator") {
			http.Error(w, "The GameShelf Guardian portrait belongs to the Guardian role.", 400)
			return
		}
		copy.Profiles[p.ID] = p
		savedCopy := p
		savedProfile = &savedCopy
		if p.UsesGuardianPIN {
			if rec, recErr := readPINRecord(); recErr == nil && rec != nil && guardianSlotName(rec, p.GuardianID) != p.Nickname {
				pinSyncOld = rec
				pinSyncNext = clonePINRecord(rec)
				setGuardianSlotName(pinSyncNext, p.GuardianID, p.Nickname)
			}
		}
	case "deleteProfile":
		if copy.Profiles[body.Profile.ID].UsesGuardianPIN {
			http.Error(w, "Use Remove Guardian to demote or delete a Guardian profile.", 409)
			return
		}
		if _, ok := copy.Profiles[body.Profile.ID]; !ok {
			http.NotFound(w, r)
			return
		}
		delete(copy.Profiles, body.Profile.ID)
		if len(copy.Profiles) == 0 {
			copy.Enabled = false
		}
	case "role":
		role := body.Role
		role.Name = strings.TrimSpace(role.Name)
		if role.ID == "" {
			key, err := randomKey()
			if err != nil {
				http.Error(w, "Could not create role.", 503)
				return
			}
			role.ID = "r-" + key[:24]
		}
		if old, ok := copy.Roles[role.ID]; ok {
			role.Template = old.Template
		}
		if role.Template == "" {
			role.Template = "adult"
		}
		if role.Rules == nil {
			role.Rules = map[string]accessRule{}
		}
		if role.ID == "administrator" {
			role.Rules = defaultProfileDB().Roles["administrator"].Rules
			role.Template = "administrator"
			role.Color = ""
		} else {
			enforceGuardianManagedRoleRules(role.ID, role.Rules)
		}
		wipe := role.Rules["wipe"]
		wipe.Mode = "guardian"
		role.Rules["wipe"] = wipe
		copy.Roles[role.ID] = role
	case "resetRole":
		old, ok := copy.Roles[body.Role.ID]
		if !ok {
			http.NotFound(w, r)
			return
		}
		template := old.Template
		if template == "" {
			template = old.ID
		}
		defaults, ok := defaultProfileDB().Roles[template]
		if !ok {
			http.Error(w, "Choose a built-in role template.", 400)
			return
		}
		defaults.ID = old.ID
		if !containsProfileID([]string{"administrator", "adult", "child"}, old.ID) {
			defaults.Name = old.Name
		}
		copy.Roles[old.ID] = defaults
	case "deleteRole":
		if body.Role.ID == "child" || body.Role.ID == "adult" || body.Role.ID == "elevated" || body.Role.ID == "administrator" {
			http.Error(w, "Starter roles can be edited, but not removed.", 409)
			return
		}
		for _, p := range copy.Profiles {
			if containsProfileID(p.Roles, body.Role.ID) {
				http.Error(w, "Move profiles to another role before removing it.", 409)
				return
			}
		}
		delete(copy.Roles, body.Role.ID)
	default:
		http.Error(w, "Unknown profile change.", 400)
		return
	}
	if err := validateProfileDB(copy); err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	if pinSyncNext != nil {
		if err := saveJSONFile(pinPath(), pinSyncNext, 0600); err != nil {
			http.Error(w, "Could not update Guardian name.", 503)
			return
		}
	}
	if err := saveProfileDBLocked(copy, true); err != nil {
		if pinSyncOld != nil {
			saveJSONFile(pinPath(), pinSyncOld, 0600)
		}
		http.Error(w, err.Error(), 400)
		return
	}
	auditProfile(r, "Family profile configuration changed ("+body.Operation+")")
	reply := map[string]any{"saved": true}
	if savedProfile != nil {
		reply["profile"] = publicProfile(*savedProfile)
	}
	profileReply(w, reply)
}
func allowProfileAttempt(r *http.Request) bool {
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		ip = r.RemoteAddr
	}
	now := time.Now()
	for key, budget := range profileAttempts {
		if now.Sub(budget.Window) >= time.Minute {
			delete(profileAttempts, key)
		}
	}
	for _, key := range []string{"global", "ip:" + ip} {
		budget := profileAttempts[key]
		limit := 10
		if key == "global" {
			limit = 120
		}
		if budget.Attempts >= limit || len(profileAttempts) >= 4096 {
			return false
		}
	}
	for _, key := range []string{"global", "ip:" + ip} {
		budget := profileAttempts[key]
		if budget.Window.IsZero() {
			budget.Window = now
		}
		budget.Attempts++
		profileAttempts[key] = budget
	}
	return true
}
func handleProfileLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	profileMu.Lock()
	allowed := allowProfileAttempt(r)
	profileMu.Unlock()
	if !allowed {
		w.Header().Set("Retry-After", "60")
		http.Error(w, "Too many attempts. Wait one minute.", 429)
		return
	}
	var value struct {
		ID         string `json:"id"`
		PIN        string `json:"pin"`
		GuardianID string `json:"guardianID"`
	}
	if !decodeProfileBody(w, r, maxProfileAuthBody, &value) {
		return
	}

	accessConfigMu.Lock()
	defer accessConfigMu.Unlock()
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	if err != nil {
		http.Error(w, "Family profiles unavailable.", 503)
		return
	}
	p, ok := db.Profiles[value.ID]
	if value.ID == "guardian" && db.Enabled && guardianAvailable() {
		p = standaloneGuardianFor(value.GuardianID)
		ok = true
	}
	if !ok {
		http.Error(w, "Profile or PIN did not match.", 401)
		return
	}
	if profileRequiresPIN(p) {
		if !validPIN(value.PIN) {
			http.Error(w, "Enter a 4-digit PIN.", 400)
			return
		}
		salt, expected, iterations, verifierErr := profilePINVerifier(p)
		if verifierErr != nil {
			http.Error(w, "Guardian PIN is unavailable. Ask the server owner to configure it.", 503)
			return
		}
		actual, err := pbkdf2.Key(sha256.New, value.PIN, salt, iterations, 32)
		if err != nil || subtle.ConstantTimeCompare(actual, expected) != 1 {
			logEvent("errors", "Family profile PIN rejected")
			http.Error(w, "Profile or PIN did not match.", 401)
			return
		}
	}
	if p.ForcePINChange {
		old := profileCookie(r)
		if old != "" {
			delete(profileSessions, old)
		}
		clearProfileEditLocked(nil, r, old)
		http.SetCookie(w, &http.Cookie{Name: "gameshelf-profile", Value: "", Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
		accessMu.Lock()
		delete(accessSessions, pinCookie(r))
		accessMu.Unlock()
		if err := issueProfileEdit(w, r, p.ID, "", true, db.Epoch); err != nil {
			http.Error(w, err.Error(), 503)
			return
		}
		profileReply(w, map[string]any{"changeRequired": true, "id": p.ID})
		return
	}
	now := time.Now()
	for token, session := range profileSessions {
		if session.Home != settingsHome || now.After(session.Until) {
			delete(profileSessions, token)
		}
	}
	if len(profileSessions) >= 4096 {
		http.Error(w, "Too many active profile sessions.", 503)
		return
	}
	token, err := randomKey()
	if err != nil {
		http.Error(w, "Could not open profile.", 503)
		return
	}
	old := profileCookie(r)
	if old != "" {
		delete(profileSessions, old)
	}
	clearProfileEditLocked(w, r, old)
	showTour := p.TourPending
	if showTour && p.ID != "guardian" {
		copy := cloneProfileDB(db)
		updated := copy.Profiles[p.ID]
		updated.TourPending = false
		copy.Profiles[p.ID] = updated
		if err := saveProfileDBLocked(copy, false); err != nil {
			http.Error(w, "Could not prepare profile tour.", 503)
			return
		}
	}
	profileSessions[token] = profileSession{Home: settingsHome, Profile: p.ID, GuardianID: p.GuardianID, Epoch: db.Epoch, Until: now.Add(8 * time.Hour), Guardian: p.ID == "guardian", PINAuthenticated: profileRequiresPIN(p)}
	http.SetCookie(w, &http.Cookie{Name: "gameshelf-profile", Value: token, Path: "/", HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
	// Switching identities must never carry a Guardian unlock into the next profile.
	accessMu.Lock()
	delete(accessSessions, pinCookie(r))
	accessMu.Unlock()
	profileReply(w, map[string]any{"profile": publicProfile(p), "showTour": showTour})
	logEvent("profile", "%s signed in", p.Nickname)
}
func handleProfileLogout(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	profileMu.Lock()
	old := profileCookie(r)
	clearProfileEditLocked(w, r, old)
	delete(profileSessions, old)
	profileMu.Unlock()
	accessMu.Lock()
	delete(accessSessions, pinCookie(r))
	accessMu.Unlock()
	http.SetCookie(w, &http.Cookie{Name: "gameshelf-profile", Value: "", Path: "/", MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
	w.WriteHeader(204)
}
func handleProfileCatalog(w http.ResponseWriter, r *http.Request) {
	if r.Method != "GET" {
		http.Error(w, "method not allowed", 405)
		return
	}
	if !checkAccess(w, r, []string{"admin"}) {
		return
	}
	gamesMu.RLock()
	defer gamesMu.RUnlock()
	list := []map[string]string{}
	for _, entry := range gamesMap {
		list = append(list, map[string]string{"id": entry.Game.ID, "name": entry.Game.Name, "library": profileLibraryID(entry)})
	}
	sort.Slice(list, func(i, j int) bool { return list[i]["name"] < list[j]["name"] })
	profileReply(w, list)
}
func saveProfilePreferences(r *http.Request, values map[string]string) error {
	view := profileView(r)
	if view == nil || view.Profile.ID == "guardian" {
		return nil
	}
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	if err != nil {
		return err
	}
	if db.Epoch != view.Epoch {
		return errors.New("Profile permissions changed. Choose your profile again.")
	}
	copy := cloneProfileDB(db)
	p := copy.Profiles[view.Profile.ID]
	if p.Preferences == nil {
		p.Preferences = map[string]string{}
	}
	for key, value := range values {
		p.Preferences[key] = value
	}
	copy.Profiles[p.ID] = p
	return saveProfileDBLocked(copy, false)
}
func saveProfileFavorite(w http.ResponseWriter, r *http.Request, id string, favorite bool) bool {
	view := profileView(r)
	if view == nil || view.Profile.ID == "guardian" {
		return false
	}
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	if err != nil || db.Epoch != view.Epoch {
		http.Error(w, "Profile changed. Choose it again.", 409)
		return true
	}
	copy := cloneProfileDB(db)
	p := copy.Profiles[view.Profile.ID]
	if p.Favorites == nil {
		p.Favorites = map[string]bool{}
	}
	if favorite {
		p.Favorites[id] = true
	} else {
		delete(p.Favorites, id)
	}
	copy.Profiles[p.ID] = p
	if saveProfileDBLocked(copy, false) != nil {
		http.Error(w, "Could not save favorite.", 503)
		return true
	}
	profileReply(w, map[string]bool{"favorite": favorite})
	return true
}

func profileSafeSettings(r *http.Request, value serverSettings) serverSettings {
	view := profileView(r)
	configurationApproved := false
	for _, action := range []string{"libraryManager", "sources", "storage", "refresh", "logging", "health"} {
		configurationApproved = configurationApproved || hasPINGrant(r, action)
	}
	if view == nil || view.Profile.AllLibraries && view.Profile.AllGames || configurationApproved || guardianMenu(r) {
		return value
	}
	value.RootDir = ""
	value.RootDirs = nil
	value.Sources = nil
	value.DataDir = ""
	value.Preferences = view.Profile.Preferences
	return value
}

func profileVisibleMounts(r *http.Request) []string {
	if view := profileView(r); view != nil && (!view.Profile.AllLibraries || !view.Profile.AllGames) && !hasPINGrant(r, "libraryManager") && !guardianMenu(r) {
		return []string{}
	}
	return readableLibraryMounts()
}

func normalizeElevatedRoles(roles []string) []string {
	out := make([]string, 0, len(roles))
	for _, role := range roles {
		if role == "elevated" {
			role = "adult"
		}
		if !containsProfileID(out, role) {
			out = append(out, role)
		}
	}
	return out
}

func resolveLegacyGroupLibraries(db *profileDatabase, p familyProfile) familyProfile {
	if !p.InheritLibraries || p.UsesGuardianPIN {
		p.InheritLibraries = false
		return p
	}
	all := false
	granted := map[string]bool{}
	for _, id := range p.Groups {
		group, exists := db.Groups[id]
		if !exists {
			continue
		}
		switch group.LibraryPolicy {
		case "all":
			all = true
		case "selected":
			for _, library := range group.Libraries {
				granted[library] = true
			}
		}
	}
	p.InheritLibraries = false
	if all {
		return p
	}
	allowed := []string{}
	for library := range granted {
		if p.AllLibraries || containsProfileID(p.Libraries, library) {
			allowed = append(allowed, library)
		}
	}
	sort.Strings(allowed)
	p.AllLibraries = false
	p.Libraries = allowed
	return p
}

func migratedGroupRoleID(existing map[string]familyRole, groupID string) string {
	base := "r-group-" + groupID
	if len(base) > 128 {
		sum := sha256.Sum256([]byte(groupID))
		base = fmt.Sprintf("r-group-%x", sum[:16])
	}
	if _, clash := existing[base]; !clash {
		return base
	}
	sum := sha256.Sum256([]byte(groupID))
	for i := 2; ; i++ {
		suffix := fmt.Sprintf("-%d", i)
		candidate := base + suffix
		if len(candidate) > 128 {
			candidate = fmt.Sprintf("r-group-%x%s", sum[:16], suffix)
		}
		if _, clash := existing[candidate]; !clash {
			return candidate
		}
	}
}

func migratedGroupRoleName(existing map[string]familyRole, baseName string) string {
	base := strings.TrimSpace(baseName)
	if base == "" {
		base = "Group Role"
	}
	taken := func(candidate string) bool {
		for _, r := range existing {
			if strings.EqualFold(strings.TrimSpace(r.Name), candidate) {
				return true
			}
		}
		return false
	}
	if !taken(base) {
		return base
	}
	fit := func(stem, suffix string) string {
		runes := []rune(stem)
		suffixLen := utf8.RuneCountInString(suffix)
		if len(runes)+suffixLen > 60 {
			runes = runes[:max(1, 60-suffixLen)]
		}
		return strings.TrimSpace(string(runes)) + suffix
	}
	if candidate := fit(base, " (Group)"); !taken(candidate) {
		return candidate
	}
	for i := 2; ; i++ {
		if candidate := fit(base, fmt.Sprintf(" (Group %d)", i)); !taken(candidate) {
			return candidate
		}
	}
}

func normalizePreMigrationFields(db *profileDatabase) {
	if role, ok := db.Roles["administrator"]; ok && role.Name == "Administrator" {
		role.Name = "Guardian"
		db.Roles[role.ID] = role
	}
	_, hasElevated := db.Roles["elevated"]
	_, hasAdult := db.Roles["adult"]
	if hasElevated {
		delete(db.Roles, "elevated")
	}
	if hasElevated || hasAdult {
		for id, g := range db.Groups {
			if containsProfileID(g.Roles, "elevated") {
				g.Roles = normalizeElevatedRoles(g.Roles)
				db.Groups[id] = g
			}
		}
		for id, p := range db.Profiles {
			if containsProfileID(p.Roles, "elevated") {
				p.Roles = normalizeElevatedRoles(p.Roles)
				db.Profiles[id] = p
			}
		}
	}
	if db.SelectionVersion == 0 {
		db.SelectionVersion = 1
	}
}

func prepareProfileDB(db *profileDatabase) error {
	if db == nil || db.Version != 1 || db.Roles == nil || db.Profiles == nil {
		return errors.New("Invalid family profile data")
	}
	normalizePreMigrationFields(db)
	if err := validateLegacyProfileDB(db); err != nil {
		return err
	}
	migrateFamilyRoles(db)
	return validateProfileDB(db)
}

func migrateFamilyRoles(db *profileDatabase) {
	normalizePreMigrationFields(db)
	for id, role := range db.Roles {
		if role.Rules == nil {
			role.Rules = map[string]accessRule{}
		}
		wipe := role.Rules["wipe"]
		wipe.Mode = "guardian"
		role.Rules["wipe"] = wipe
		if id == "administrator" {
			role.Color = ""
			role.Rules = defaultProfileDB().Roles["administrator"].Rules
		} else {
			enforceGuardianManagedRoleRules(id, role.Rules)
		}
		if role.Template == "" && containsProfileID([]string{"administrator", "adult", "child"}, id) {
			role.Template = id
		}
		db.Roles[id] = role
	}
	migratedGroupRoles := map[string]string{}
	if len(db.Groups) > 0 {
		groupIDs := make([]string, 0, len(db.Groups))
		for id := range db.Groups {
			groupIDs = append(groupIDs, id)
		}
		sort.Strings(groupIDs)
		for _, id := range groupIDs {
			group := db.Groups[id]
			if id == "g-guardians" || len(group.Rules) == 0 {
				continue
			}
			rules := legacyGroupRules(db, familyProfile{Roles: group.Roles})
			for action, rule := range group.Rules {
				rules[action] = rule
			}
			// The legacy read migration inserted Wipe into every custom group.
			// Omitted Wipe therefore reset presentation instead of inheriting it.
			wipe := group.Rules["wipe"]
			wipe.Mode = "guardian"
			rules["wipe"] = wipe
			template := ""
			if len(group.Roles) > 0 {
				base := db.Roles[group.Roles[0]]
				if base.Template != "" && base.Template != "administrator" {
					template = base.Template
				} else if group.Roles[0] == "child" || group.Roles[0] == "adult" {
					template = group.Roles[0]
				}
			}
			roleID := migratedGroupRoleID(db.Roles, id)
			roleName := migratedGroupRoleName(db.Roles, group.Name)
			db.Roles[roleID] = familyRole{
				ID:       roleID,
				Name:     roleName,
				Color:    group.Color,
				Template: template,
				Rules:    rules,
			}
			migratedGroupRoles[id] = roleID
		}
	}
	for id, p := range db.Profiles {
		p = resolveLegacyGroupLibraries(db, p)
		if p.UsesGuardianPIN {
			p.GuardianID = guardianID(p.GuardianID)
			p.Roles = []string{"administrator"}
		} else if len(p.Roles) > 0 {
			// Legacy assignments retain the first direct role in saved order.
			p.Roles = p.Roles[:1]
		} else if len(p.Groups) > 0 {
			groupID := p.Groups[0]
			if roleID, ok := migratedGroupRoles[groupID]; ok {
				p.Roles = []string{roleID}
			} else if group, ok := db.Groups[groupID]; ok && len(group.Roles) > 0 {
				p.Roles = []string{group.Roles[0]}
			}
		}
		p.Groups = nil
		if p.Avatar == "builtin:ember-knight" && !containsProfileID(p.Roles, "administrator") {
			p.Avatar = "builtin:moonlit-knight"
		}
		db.Profiles[id] = p
	}
	db.Groups = nil
	db.GroupDefaultsVersion = groupMigrationVersion
}
