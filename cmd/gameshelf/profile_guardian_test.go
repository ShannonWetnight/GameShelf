package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func autoGuardianProfile(id string) error {
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	if err != nil {
		return err
	}
	for _, p := range db.Profiles {
		if p.UsesGuardianPIN && guardianID(p.GuardianID) == id {
			return nil
		}
	}
	copyDB := cloneProfileDB(db)
	p := standaloneGuardian()
	p.ID = "p-" + id
	p.GuardianID = id
	p.Nickname = "GameShelf " + strings.Replace(id, "guardian-", "Guardian ", 1)
	copyDB.Profiles[p.ID] = p
	return saveProfileDBLocked(copyDB, true)
}

func TestStandaloneGuardianCanSignInWithoutAProfile(t *testing.T) {
	setupFreshServer(t)
	cookie := familyCreate(t, nil)
	token, _ := onePIN(t, cookie, []string{"admin"}, false)
	enabled := profileTestCall(t, http.HandlerFunc(handleProfiles), "POST", "/api/profiles", map[string]any{"operation": "configure", "enabled": true}, []*http.Cookie{cookie}, map[string]string{"X-GameShelf-PIN": token})
	if enabled.Code != 200 {
		t.Fatal(enabled.Code, enabled.Body.String())
	}
	public := familyCall(t, handleProfiles, "GET", "/api/profiles", nil, nil)
	var picker struct {
		Profiles []struct {
			ID, Nickname string
			Roles        []string
		}
		RoleNames map[string]string
	}
	if json.Unmarshal(public.Body.Bytes(), &picker) != nil || len(picker.Profiles) != 0 || picker.RoleNames["administrator"] != "Guardian" {
		t.Fatal("unexpected automatic Guardian profile", public.Body.String())
	}
	login := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": "guardian", "pin": "7392"}, nil)
	if login.Code != 200 {
		t.Fatal(login.Code, login.Body.String())
	}
	var pc *http.Cookie
	for _, c := range login.Result().Cookies() {
		if c.Name == "gameshelf-profile" {
			pc = c
		}
	}
	if pc == nil {
		t.Fatal("missing session")
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	if len(db.Profiles) != 0 {
		t.Error("virtual Guardian persisted")
	}
	profileMu.Unlock()
}

func TestAssociatedGuardianUsesCurrentPrivatePINWithoutCopyingVerifier(t *testing.T) {
	setupFreshServer(t)
	cookie := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, cookie)
	required := true
	p := familyProfile{Nickname: "Owner", Roles: []string{"administrator"}, PINRequired: &required, UsesGuardianPIN: true, AllLibraries: true, AllGames: true, TourPending: true}
	saved := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "linkGuardian", "profile": p}, cookie)
	if saved.Code != 200 {
		t.Fatal(saved.Code, saved.Body.String())
	}
	profileMu.Lock()
	db, err := readProfileDBLocked()
	for _, value := range db.Profiles {
		p = value
	}
	profileMu.Unlock()
	if err != nil || p.Hash != "" || p.Salt != "" || !p.UsesGuardianPIN {
		t.Fatal("copied private verifier", err)
	}
	header := base64.StdEncoding.EncodeToString([]byte("Aa safe family backup passphrase7!"))
	backup, err := encodeProfilesBackup(header)
	if err != nil {
		t.Fatal(err)
	}
	restored, err := decodeProfilesBackup(backup, header)
	if err != nil || !restored.Profiles[p.ID].UsesGuardianPIN || !restored.Profiles[p.ID].TourPending {
		t.Fatal("association or tour lost", err)
	}
	first := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": p.ID, "pin": "7392"}, nil)
	if first.Code != 200 {
		t.Fatal(first.Code, first.Body.String())
	}
	var result struct{ ShowTour bool }
	json.Unmarshal(first.Body.Bytes(), &result)
	if !result.ShowTour {
		t.Fatal("first tour not offered")
	}
	second := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": p.ID, "pin": "7392"}, nil)
	json.Unmarshal(second.Body.Bytes(), &result)
	if result.ShowTour {
		t.Fatal("one-time tour repeated")
	}
	rotation := familyCall(t, handleAccess, "PUT", "/api/access", map[string]any{"newPin": "8642", "currentPin": "7392", "policy": accessPolicy{}}, cookie)
	// Profile sign-in clears only the caller's Guardian session; the management
	// browser above retains its own scoped approval until this rotation.
	if rotation.Code != 200 {
		t.Fatal(rotation.Code, rotation.Body.String())
	}
	if len(profileSessions) != 0 {
		t.Fatal("Guardian profile sessions survived rotation")
	}
	if bad := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": p.ID, "pin": "7392"}, nil); bad.Code != 401 {
		t.Fatal("old PIN accepted", bad.Code)
	}
	if good := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": p.ID, "pin": "8642"}, nil); good.Code != 200 {
		t.Fatal(good.Code, good.Body.String())
	}
}

func TestDisablingProfilesNeedsFreshGuardianApproval(t *testing.T) {
	setupFreshServer(t)
	cookie := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, cookie)
	enableProfilesForTest(t)
	body := map[string]any{"operation": "configure", "enabled": false}
	if r := familyCall(t, handleProfiles, "POST", "/api/profiles", body, cookie); r.Code != 423 {
		t.Fatal("remembered PIN disabled profiles", r.Code)
	}
	token, _ := onePIN(t, cookie, []string{"admin"}, false)
	r := profileTestCall(t, http.HandlerFunc(handleProfiles), "POST", "/api/profiles", body, []*http.Cookie{cookie}, map[string]string{"X-GameShelf-PIN": token})
	if r.Code != 200 {
		t.Fatal(r.Code, r.Body.String())
	}
}

func TestAtomicCreateAndPromoteGuardianProfileFlows(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}

	// 1) First Guardian bootstrap atomically creates guardian-1, linked profile, enables profiles, and issues admin lease.
	boot := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation":  "createGuardianProfile",
		"profile":    map[string]any{"nickname": "Pat", "avatar": "builtin:ember-knight", "preferences": map[string]string{"theme": "rose"}},
		"pin":        "7392",
		"confirmPIN": "7392",
		"enabled":    true,
	}, nil)
	if boot.Code != 200 {
		t.Fatalf("first Guardian bootstrap failed: %d %s", boot.Code, boot.Body.String())
	}
	var bootReply struct {
		Saved      bool          `json:"saved"`
		Configured bool          `json:"configured"`
		Created    bool          `json:"created"`
		Enabled    bool          `json:"enabled"`
		GuardianID string        `json:"guardianID"`
		Lease      string        `json:"lease"`
		Profile    familyProfile `json:"profile"`
	}
	if err := json.Unmarshal(boot.Body.Bytes(), &bootReply); err != nil {
		t.Fatal(err)
	}
	if !bootReply.Saved || !bootReply.Configured || !bootReply.Created || !bootReply.Enabled || bootReply.GuardianID != "guardian-1" || bootReply.Lease == "" || bootReply.Profile.Nickname != "Pat" || !bootReply.Profile.UsesGuardianPIN {
		t.Fatalf("unexpected bootstrap reply: %+v", bootReply)
	}
	fc := cookieNamed(t, boot, "gameshelf-family")
	leaseHeaders := map[string]string{"X-GameShelf-Menu": bootReply.Lease}

	// Unauthenticated createGuardianProfile / promoteGuardianProfile MUST be denied (423) once a Guardian exists.
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "createGuardianProfile", "profile": map[string]any{"nickname": "Intruder"}, "pin": "1111", "confirmPIN": "1111",
	}, nil); w.Code != 423 {
		t.Fatalf("unauthenticated second Guardian allowed: got %d want 423", w.Code)
	}

	// 2) Create an ordinary restricted profile, then promote it atomically to guardian-2 (even with same PIN value!).
	ordinary := profileTestCall(t, http.HandlerFunc(handleProfiles), "POST", "/api/profiles", map[string]any{
		"operation":  "profile",
		"profile":    map[string]any{"nickname": "Sam", "roles": []string{"child"}, "allLibraries": false, "libraries": []string{"lib-1"}, "allGames": false, "games": []string{"g-1"}, "preferences": map[string]string{"theme": "cosmos"}},
		"pin":        "2468",
		"confirmPIN": "2468",
	}, []*http.Cookie{fc}, leaseHeaders)
	if ordinary.Code != 200 {
		t.Fatalf("ordinary profile create failed: %d %s", ordinary.Code, ordinary.Body.String())
	}
	var ordReply struct {
		Profile familyProfile `json:"profile"`
	}
	if err := json.Unmarshal(ordinary.Body.Bytes(), &ordReply); err != nil || ordReply.Profile.ID == "" {
		t.Fatalf("unexpected ordinary reply: %s", ordinary.Body.String())
	}

	// Unauthenticated promotion denied.
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "promoteGuardianProfile", "profile": map[string]any{"id": ordReply.Profile.ID}, "pin": "7392", "confirmPIN": "7392",
	}, nil); w.Code != 423 {
		t.Fatalf("unauthenticated promote allowed: got %d want 423", w.Code)
	}

	// Authorized promotion using the same PIN value ("7392") succeeds and preserves independent slot identity!
	promoted := profileTestCall(t, http.HandlerFunc(handleProfiles), "POST", "/api/profiles", map[string]any{
		"operation":  "promoteGuardianProfile",
		"profile":    map[string]any{"id": ordReply.Profile.ID, "nickname": "Sam Guardian"},
		"pin":        "7392",
		"confirmPIN": "7392",
	}, []*http.Cookie{fc}, leaseHeaders)
	if promoted.Code != 200 {
		t.Fatalf("promoteGuardianProfile failed: %d %s", promoted.Code, promoted.Body.String())
	}
	var promReply struct {
		GuardianID string        `json:"guardianID"`
		Lease      string        `json:"lease"`
		Profile    familyProfile `json:"profile"`
	}
	if err := json.Unmarshal(promoted.Body.Bytes(), &promReply); err != nil {
		t.Fatal(err)
	}
	if promReply.GuardianID != "guardian-2" || !promReply.Profile.UsesGuardianPIN || !promReply.Profile.AllLibraries || !promReply.Profile.AllGames || promReply.Profile.Nickname != "Sam Guardian" {
		t.Fatalf("unexpected promote reply: %+v", promReply)
	}
	leaseHeaders = map[string]string{"X-GameShelf-Menu": promReply.Lease}

	// Verify independent slot identity with matching PIN values.
	record, err := readPINRecord()
	if err != nil || record == nil {
		t.Fatalf("readPINRecord failed: %v", err)
	}
	if got := matchGuardianPIN(record, "7392", "guardian-1"); got != "guardian-1" {
		t.Fatalf("guardian-1 slot mismatch: %q", got)
	}
	if got := matchGuardianPIN(record, "7392", "guardian-2"); got != "guardian-2" {
		t.Fatalf("guardian-2 slot mismatch: %q", got)
	}
	if got := matchGuardianPIN(record, "7392", ""); got != "guardian" {
		t.Fatalf("ambiguous shared-shelf PIN must not name a slot: %q", got)
	}

	// 3) Third Guardian creation rejected with 409 (max 2 Guardian slots).
	if w := profileTestCall(t, http.HandlerFunc(handleProfiles), "POST", "/api/profiles", map[string]any{
		"operation": "createGuardianProfile", "profile": map[string]any{"nickname": "Third"}, "pin": "1357", "confirmPIN": "1357",
	}, []*http.Cookie{fc}, leaseHeaders); w.Code != 409 {
		t.Fatalf("third Guardian allowed: got %d want 409: %s", w.Code, w.Body.String())
	}

	// 4) Promoting an already-Guardian profile fails cleanly (409).
	if w := profileTestCall(t, http.HandlerFunc(handleProfiles), "POST", "/api/profiles", map[string]any{
		"operation": "promoteGuardianProfile", "profile": map[string]any{"id": ordReply.Profile.ID}, "pin": "1357", "confirmPIN": "1357",
	}, []*http.Cookie{fc}, leaseHeaders); w.Code != 409 {
		t.Fatalf("re-promoting Guardian allowed: got %d want 409", w.Code)
	}

	// 5) Direct ordinary profile edit cannot escalate to Guardian or steal administrator role (400).
	if w := profileTestCall(t, http.HandlerFunc(handleProfiles), "POST", "/api/profiles", map[string]any{
		"operation": "profile", "profile": map[string]any{"nickname": "Sneaky", "roles": []string{"administrator"}, "allLibraries": true, "allGames": true}, "pin": "1111", "confirmPIN": "1111",
	}, []*http.Cookie{fc}, leaseHeaders); w.Code != 400 {
		t.Fatalf("ordinary profile granted administrator role: got %d want 400", w.Code)
	}

	// 6) Both linked Guardian profiles sign in with their bound PIN, and old ordinary PIN ("2468") no longer works for Sam.
	if w := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": ordReply.Profile.ID, "pin": "2468"}, nil); w.Code != 401 {
		t.Fatalf("promoted profile still accepted old personal PIN: %d", w.Code)
	}
	if w := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": ordReply.Profile.ID, "pin": "7392"}, nil); w.Code != 200 {
		t.Fatalf("promoted profile failed Guardian PIN login: %d %s", w.Code, w.Body.String())
	}
	if w := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": bootReply.Profile.ID, "pin": "7392"}, nil); w.Code != 200 {
		t.Fatalf("first Guardian profile failed login: %d %s", w.Code, w.Body.String())
	}
}

func TestAtomicGuardianCreationRollsBackOnProfilePersistenceFailure(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}

	// 1) Validation failure (missing nickname) leaves zero PIN file and zero profile file.
	bad := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation":  "createGuardianProfile",
		"profile":    map[string]any{"nickname": "   "},
		"pin":        "7392",
		"confirmPIN": "7392",
		"enabled":    true,
	}, nil)
	if bad.Code != 400 {
		t.Fatalf("empty nickname bootstrap: got %d want 400", bad.Code)
	}
	if _, err := os.Stat(pinPath()); !os.IsNotExist(err) {
		t.Fatalf("failed validation left family-pin.json behind: %v", err)
	}
	if _, err := os.Stat(profilePath()); !os.IsNotExist(err) {
		t.Fatalf("failed validation left family-profiles.json behind: %v", err)
	}

	// 2) Mismatched PIN leaves zero files.
	mismatch := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation":  "createGuardianProfile",
		"profile":    map[string]any{"nickname": "Pat"},
		"pin":        "7392",
		"confirmPIN": "1234",
		"enabled":    true,
	}, nil)
	if mismatch.Code != 400 {
		t.Fatalf("mismatched PIN bootstrap: got %d want 400", mismatch.Code)
	}
	if _, err := os.Stat(pinPath()); !os.IsNotExist(err) {
		t.Fatalf("mismatched PIN left family-pin.json behind: %v", err)
	}

	// 3) Post-pinPath rollback: fail saveProfileDBLocked via directory collision on profilePath().
	if err := os.MkdirAll(filepath.Join(profilePath(), "block"), 0700); err != nil {
		t.Fatal(err)
	}
	db := defaultProfileDB()
	nextDB := cloneProfileDB(db)
	required := true
	p := familyProfile{ID: "p-rollback", Nickname: "Pat", Roles: []string{"administrator"}, PINRequired: &required, UsesGuardianPIN: true, GuardianID: "guardian-1", AllLibraries: true, AllGames: true}
	nextDB.Profiles[p.ID] = p
	nextDB.Enabled = true
	nextRecord, err := prepareGuardianPINRecord(nil, "guardian-1", "7392", "Pat")
	if err != nil {
		t.Fatal(err)
	}
	rec := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/api/profiles", nil)
	accessConfigMu.Lock()
	setupMu.Lock()
	profileMu.Lock()
	commitGuardianProfileWrite(rec, req, db, nextDB, nil, nextRecord, "guardian-1", p, "createGuardianProfile")
	profileMu.Unlock()
	setupMu.Unlock()
	accessConfigMu.Unlock()
	os.RemoveAll(profilePath())
	if rec.Code != 503 {
		t.Fatalf("expected 503 on profile write failure, got %d: %s", rec.Code, rec.Body.String())
	}
	if _, err := os.Stat(pinPath()); !os.IsNotExist(err) {
		t.Fatalf("rollback failed: family-pin.json remained after profile write error: %v", err)
	}

	// 4) Post-profilePath rollback: fail saveServerSettings via directory collision on server-settings.json.
	settingsFile := filepath.Join(settingsHome, serverSettingsFilename)
	os.Remove(settingsFile)
	if err := os.MkdirAll(filepath.Join(settingsFile, "block"), 0700); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.RemoveAll(settingsFile) })
	failSettings := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation":  "createGuardianProfile",
		"profile":    map[string]any{"nickname": "Pat"},
		"pin":        "7392",
		"confirmPIN": "7392",
		"enabled":    true,
	}, nil)
	if failSettings.Code != 503 {
		t.Fatalf("expected 503 on settings write failure, got %d: %s", failSettings.Code, failSettings.Body.String())
	}
	if _, err := os.Stat(pinPath()); !os.IsNotExist(err) {
		t.Fatalf("rollback failed: family-pin.json remained after settings write error: %v", err)
	}
	if _, err := os.Stat(profilePath()); !os.IsNotExist(err) {
		t.Fatalf("rollback failed: family-profiles.json remained after settings write error: %v", err)
	}
}

func TestFailedGuardianBootstrapPreservesExistingProfileFile(t *testing.T) {
	setupFreshServer(t)
	createProfileForTest(t, "Existing Profile", []string{"child"})
	before, err := os.ReadFile(profilePath())
	if err != nil {
		t.Fatal(err)
	}
	settingsFile := filepath.Join(settingsHome, serverSettingsFilename)
	os.Remove(settingsFile)
	if err := os.MkdirAll(filepath.Join(settingsFile, "block"), 0700); err != nil {
		t.Fatal(err)
	}
	w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "createGuardianProfile", "profile": map[string]any{"nickname": "Pat"},
		"pin": "7392", "confirmPIN": "7392", "enabled": true,
	}, nil)
	if w.Code != 503 {
		t.Fatalf("bootstrap failure: %d %s", w.Code, w.Body.String())
	}
	after, err := os.ReadFile(profilePath())
	if err != nil || string(after) != string(before) {
		t.Fatalf("failed bootstrap changed the original profile file: %v", err)
	}
	if _, err := os.Stat(pinPath()); !os.IsNotExist(err) {
		t.Fatalf("failed bootstrap left a Guardian credential: %v", err)
	}
}

func TestLegacyStandaloneGuardianPreservedAndCompletableWithoutReplacingPIN(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	fc := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, fc)
	enableProfilesForTest(t)

	// Reading /api/profiles?manage=1 must NOT eagerly mutate or create a profile for standalone guardian-1.
	managed := familyCall(t, handleProfiles, "GET", "/api/profiles?manage=1", nil, fc)
	if managed.Code != 200 {
		t.Fatalf("manage GET failed: %d", managed.Code)
	}
	var manageData struct {
		Profiles  []familyProfile         `json:"profiles"`
		Guardians []publicGuardianSummary `json:"guardians"`
	}
	if err := json.Unmarshal(managed.Body.Bytes(), &manageData); err != nil {
		t.Fatal(err)
	}
	if len(manageData.Profiles) != 0 || len(manageData.Guardians) != 1 || manageData.Guardians[0].ID != "guardian-1" {
		t.Fatalf("standalone guardian mutated on read: %+v", manageData)
	}

	// Completing standalone guardian-1 via linkGuardian preserves original PIN ("7392") without requiring replacement.
	linked := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "linkGuardian",
		"profile":   map[string]any{"nickname": "Legacy Owner", "usesGuardianPIN": true, "guardianID": "guardian-1", "roles": []string{"administrator"}, "allLibraries": true, "allGames": true},
	}, fc)
	if linked.Code != 200 {
		t.Fatalf("linkGuardian failed: %d %s", linked.Code, linked.Body.String())
	}
	var linkReply struct {
		Profile familyProfile `json:"profile"`
	}
	json.Unmarshal(linked.Body.Bytes(), &linkReply)
	if login := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": linkReply.Profile.ID, "pin": "7392"}, nil); login.Code != 200 {
		t.Fatalf("linked legacy Guardian did not keep original PIN: %d %s", login.Code, login.Body.String())
	}
	// Guardian slot name in publicGuardians() is synced to the linked profile's nickname.
	if gs := publicGuardians(); len(gs) != 1 || gs[0].Name != "Legacy Owner" {
		t.Fatalf("expected synced guardian name, got %+v", gs)
	}
}
