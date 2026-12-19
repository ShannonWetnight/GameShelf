package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"time"
)

func TestGuardiansMaySharePINWithoutLosingIdentity(t *testing.T) {
	r := &pinRecord{Version: 1, Iterations: pinIterations}
	for _, id := range []string{"guardian-1", "guardian-2"} {
		if err := setGuardianCredential(r, id, "7392"); err != nil {
			t.Fatal(err)
		}
	}
	for _, id := range []string{"guardian-1", "guardian-2"} {
		if got := matchGuardianPIN(r, "7392", id); got != id {
			t.Fatal(id, got)
		}
	}
	if got := matchGuardianPIN(r, "7392", ""); got != "guardian" {
		t.Fatal("ambiguous shared approval must not impersonate either slot", got)
	}
}

func TestGuardianPINChangeRequiresSelectedCurrentPIN(t *testing.T) {
	setupFreshServer(t)
	c := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, c)
	r, _ := readPINRecord()
	if err := setGuardianCredential(r, "guardian-2", "8642"); err != nil {
		t.Fatal(err)
	}
	if err := saveJSONFile(pinPath(), r, 0600); err != nil {
		t.Fatal(err)
	}
	for _, current := range []string{"", "7392", "8642"} {
		w := familyCall(t, handleAccess, "PUT", "/api/access", map[string]any{"guardianID": "guardian-2", "newPin": "2468", "currentPin": current, "policy": rPolicy()}, c)
		want := 403
		if current == "8642" {
			want = 200
		}
		if w.Code != want {
			t.Fatalf("selected PIN verification: got %d want %d: %s", w.Code, want, w.Body.String())
		}
	}
}

func rPolicy() accessPolicy { return accessPolicy{Rules: map[string]accessRule{}} }

func TestCustomRolePermissionsPersistAndEnforce(t *testing.T) {
	setupFreshServer(t)
	rules := defaultProfileDB().Roles["child"].Rules
	rules["downloads"] = accessRule{Mode: "disable", Hidden: true}
	rules["theme"] = accessRule{Mode: "allow", Level: "advanced"}
	role := familyRole{ID: "r-club", Name: "Club", Template: "child", Rules: rules}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "role", "role": role}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	p := createProfileForTest(t, "Role member", []string{role.ID})
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	db.Enabled = true
	err := saveProfileDBLocked(db, true)
	profileMu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	setupRequired.Store(false)
	pc := profileLoginTest(t, p.ID, nil)
	for action, want := range map[string]int{"downloads": 403, "theme": 204} {
		gate := profileGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if checkAccess(w, r, []string{action}) {
				w.WriteHeader(204)
			}
		}))
		w := profileTestCall(t, gate, "GET", "/api/settings-events", nil, []*http.Cookie{pc}, nil)
		if w.Code != want {
			t.Fatal(action, w.Code, w.Body.String())
		}
	}
	backupKey := base64.StdEncoding.EncodeToString([]byte("TestBackup7!"))
	data, err := encodeProfilesBackup(backupKey)
	if err != nil {
		t.Fatal(err)
	}
	restored, err := decodeProfilesBackup(data, backupKey)
	if err != nil || restored.Roles["r-club"].Rules["downloads"].Mode != "disable" {
		t.Fatal("custom role rules lost in backup", err)
	}
	// Extra roles must never broaden access.
	profileMu.Lock()
	defer profileMu.Unlock()
	db, _ = readProfileDBLocked()
	p = db.Profiles[p.ID]
	p.Roles = []string{role.ID, "adult"}

	if mergedProfileRules(db, p)["downloads"].Mode != "disable" {
		t.Fatal("extra role granted downloads")
	}
}

func TestRoleCustomPermissionsValidateAndEnforceWipe(t *testing.T) {
	setupFreshServer(t)
	rules := defaultProfileDB().Roles["child"].Rules
	rules["settings"] = accessRule{Mode: "allow"}
	rules["wipe"] = accessRule{Mode: "allow"}
	role := familyRole{ID: "r-custom", Name: "Custom", Template: "child", Rules: rules}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "role", "role": role}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	wipe := db.Roles[role.ID].Rules["wipe"].Mode
	profileMu.Unlock()
	if wipe != "guardian" {
		t.Fatal("custom role bypassed Wipe protection")
	}
	for _, rule := range []accessRule{{Mode: "unknown"}, {Mode: "allow", Level: "unknown"}} {
		role.Rules["settings"] = rule
		if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "role", "role": role}, nil); w.Code != 400 {
			t.Fatal("invalid custom rule accepted", w.Code)
		}
	}
}

func TestPartialGroupRulesInheritOmittedPermissions(t *testing.T) {
	legacy := func() *profileDatabase {
		db := defaultProfileDB()
		db.GroupDefaultsVersion = 1
		db.Groups = map[string]familyGroup{
			"g-guardians": {ID: "g-guardians", Name: "Guardians", Roles: []string{"administrator"}},
			"limited":     {ID: "limited", Name: "Limited", Roles: []string{"child"}, Rules: map[string]accessRule{"downloads": {Mode: "disable"}}},
		}
		required := false
		db.Profiles["p-1"] = familyProfile{ID: "p-1", Nickname: "Member", Groups: []string{"limited"}, PINRequired: &required, AllLibraries: true, AllGames: true}
		return db
	}
	db := legacy()
	if err := prepareProfileDB(db); err != nil {
		t.Fatal(err)
	}
	rules := mergedProfileRules(db, db.Profiles["p-1"])
	if rules["settings"].Mode != "disable" || rules["admin"].Mode != "disable" || rules["downloads"].Mode != "disable" {
		t.Fatal("partial rules granted omitted permissions", rules)
	}
	db = legacy()
	group := db.Groups["limited"]
	group.Rules["wipe"] = accessRule{Mode: "allow"}
	db.Groups[group.ID] = group
	data, err := json.Marshal(protectedProfiles{Version: 2, Plain: db})
	if err != nil {
		t.Fatal(err)
	}
	restored, err := decodeProfilesBackup(data, "")
	if err != nil {
		t.Fatal(err)
	}
	if restored.Roles["r-group-limited"].Rules["wipe"].Mode != "guardian" {
		t.Fatal("loaded custom Wipe rule not normalized")
	}
	if mergedProfileRules(restored, restored.Profiles["p-1"])["settings"].Mode != "disable" {
		t.Fatal("backup lost inherited restrictions")
	}
	invalid := legacy()
	invalid.Groups["limited"].Rules["unknown-action"] = accessRule{Mode: "allow"}
	if prepareProfileDB(invalid) == nil {
		t.Fatal("unknown group action accepted")
	}
	data, err = json.Marshal(protectedProfiles{Version: 2, Plain: invalid})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = decodeProfilesBackup(data, ""); err == nil {
		t.Fatal("backup accepted unknown group action")
	}
	db = legacy()
	guardians := db.Groups["g-guardians"]
	guardians.Rules = map[string]accessRule{"settings": {Mode: "disable"}}
	db.Groups[guardians.ID] = guardians
	if prepareProfileDB(db) == nil {
		t.Fatal("custom Guardian rules accepted")
	}
	data, err = json.Marshal(protectedProfiles{Version: 2, Plain: db})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = decodeProfilesBackup(data, ""); err == nil {
		t.Fatal("backup accepted custom Guardian rules")
	}
}

func TestDeleteLastGuardianProfileNeedsDisableConfirmation(t *testing.T) {
	setupFreshServer(t)
	member := createProfileForTest(t, "Keep this member", []string{"child"})
	settingsMu.Lock()
	configuredSettings.Preferences = map[string]string{"theme": "neon", "ui-scale": "1.5"}
	prior := configuredSettings
	settingsMu.Unlock()
	c := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, c)
	if err := autoGuardianProfile("guardian-1"); err != nil {
		t.Fatal(err)
	}
	for _, consent := range []string{"", "&disableProfiles=1"} {
		w := familyCall(t, handleAccess, "DELETE", "/api/access?guardianID=guardian-1&deleteProfile=1"+consent, nil, c)
		want := 409
		if consent != "" {
			want = 200
		}
		if w.Code != want {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	if err != nil || db.Enabled || len(db.Profiles) != 1 || db.Profiles[member.ID].Nickname != member.Nickname {
		t.Fatal("Guardian profile not deleted or profiles still enabled", err, db)
	}
	settingsMu.RLock()
	defer settingsMu.RUnlock()
	if len(configuredSettings.Preferences) != 0 || configuredSettings.Access != nil || configuredSettings.RootDir != prior.RootDir || !reflect.DeepEqual(configuredSettings.RootDirs, prior.RootDirs) {
		t.Fatal("home defaults were not reset or library configuration was lost")
	}
}

func TestProfileSelfOwnershipAndSessionIsolation(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	alice := createProfileForTest(t, "Alice", []string{"child"})
	bob := createProfileForTest(t, "Bob", []string{"child"})
	off := false
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "profile", "profile": familyProfile{Nickname: "Carol", Roles: []string{"child"}, PINRequired: &off, AllLibraries: true, AllGames: true}}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	c := familyCreate(t, nil)
	c = secondGuardianForTest(t, c)
	familyUnlockGuardian(t, "7392", "guardian-1", []string{"admin"}, c)
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "linkGuardian", "profile": familyProfile{Nickname: "Pat", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-1", AllLibraries: true, AllGames: true}}, c); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "linkGuardian", "profile": familyProfile{Nickname: "Sam", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-2", AllLibraries: true, AllGames: true}}, c); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	enableProfilesForTest(t)

	profileMu.Lock()
	db, _ := readProfileDBLocked()
	var carol, pat, sam familyProfile
	for _, p := range db.Profiles {
		switch p.Nickname {
		case "Carol":
			carol = p
		case "Pat":
			pat = p
		case "Sam":
			sam = p
		}
	}
	profileMu.Unlock()

	selfGate := profileGate(http.HandlerFunc(handleProfileSelf))
	profilesGate := profileGate(http.HandlerFunc(handleProfiles))
	login := func(id, pin string, cookies ...*http.Cookie) (*http.Cookie, []*http.Cookie, int) {
		t.Helper()
		profileAttempts = map[string]pinBudget{}
		w := profileTestCall(t, http.HandlerFunc(handleProfileLogin), "POST", "/api/profiles/login", map[string]string{"id": id, "pin": pin}, cookies, nil)
		var pc *http.Cookie
		for _, k := range w.Result().Cookies() {
			if k.Name == "gameshelf-profile" && k.MaxAge >= 0 {
				pc = k
			}
		}
		return pc, w.Result().Cookies(), w.Code
	}
	hasExpiredCookie := func(cookies []*http.Cookie, name string) bool {
		for _, k := range cookies {
			if k.Name == name && k.MaxAge < 0 {
				return true
			}
		}
		return false
	}
	pinWorks := func(id, pin string) bool {
		profileAttempts = map[string]pinBudget{}
		w := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": id, "pin": pin}, nil)
		return w.Code == 200
	}

	// A) Unprotected target (Carol) and protected target (Alice): cross-profile & unauthenticated open denied.
	if w := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": carol.ID, "pin": ""}, nil, nil); w.Code != 401 {
		t.Fatalf("unauthenticated open for unprotected Carol: got %d want 401", w.Code)
	}
	pcB, _, code := login(bob.ID, "2468")
	if code != 200 || pcB == nil {
		t.Fatalf("Bob login failed: %d", code)
	}
	if w := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": carol.ID, "pin": ""}, []*http.Cookie{pcB}, nil); w.Code != 403 {
		t.Fatalf("Bob opening unprotected Carol: got %d want 403", w.Code)
	}
	if w := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": alice.ID, "pin": "2468"}, []*http.Cookie{pcB}, nil); w.Code != 403 {
		t.Fatalf("Bob opening protected Alice with Alice PIN: got %d want 403", w.Code)
	}
	// Legitimate unprotected self-service: Carol can open and update her own profile, but cannot pass an alternate id field.
	pcC, _, code := login(carol.ID, "")
	if code != 200 || pcC == nil {
		t.Fatalf("Carol login failed: %d", code)
	}
	openC := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": carol.ID, "pin": ""}, []*http.Cookie{pcC}, nil)
	if openC.Code != 200 {
		t.Fatalf("Carol own self open failed: %d %s", openC.Code, openC.Body.String())
	}
	editC := cookieNamed(t, openC, "gameshelf-profile-edit")
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{"id": alice.ID, "nickname": "Carol", "newPIN": "1111", "confirmPIN": "1111"}, []*http.Cookie{pcC, editC}, nil); w.Code != 400 {
		t.Fatalf("PUT with target id field accepted: got %d want 400", w.Code)
	}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]string{"nickname": "Carol Self"}, []*http.Cookie{pcC, editC}, nil); w.Code != 200 {
		t.Fatalf("Carol own self update failed: %d %s", w.Code, w.Body.String())
	}
	if !pinWorks(carol.ID, "") {
		t.Fatal("Carol unexpectedly acquired a PIN")
	}

	// B) Stale edit cookie across profile switch (both when cookie is sent on login and when held aside).
	pcA, _, _ := login(alice.ID, "2468")
	openA := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": alice.ID, "pin": "2468"}, []*http.Cookie{pcA}, nil)
	if openA.Code != 200 {
		t.Fatalf("Alice self open failed: %d", openA.Code)
	}
	editA := cookieNamed(t, openA, "gameshelf-profile-edit")
	pcB2, setB, _ := login(bob.ID, "2468", pcA, editA)
	if !hasExpiredCookie(setB, "gameshelf-profile-edit") {
		t.Fatal("profile login did not expire prior edit cookie")
	}
	for _, method := range []string{"GET", "PUT"} {
		body := any(nil)
		if method == "PUT" {
			body = map[string]string{"nickname": "Alice", "newPIN": "2222", "confirmPIN": "2222"}
		}
		if w := profileTestCall(t, selfGate, method, "/api/profiles/self", body, []*http.Cookie{pcB2, editA}, nil); w.Code != 401 && w.Code != 403 {
			t.Fatalf("Bob %s with Alice stale edit cookie: got %d want 401/403", method, w.Code)
		}
	}
	// Even if Alice's edit cookie was held aside (not sent on Bob's login) or Alice opens a brand-new session, old edit cookie is unusable.
	pcA2, _, _ := login(alice.ID, "2468")
	openA2 := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": alice.ID, "pin": "2468"}, []*http.Cookie{pcA2}, nil)
	editA2 := cookieNamed(t, openA2, "gameshelf-profile-edit")
	pcB3, _, _ := login(bob.ID, "2468", pcA2)
	if w := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcB3, editA2}, nil); w.Code != 401 && w.Code != 403 {
		t.Fatalf("Bob GET with held-aside Alice edit cookie: got %d want 401/403", w.Code)
	}
	pcA3, _, _ := login(alice.ID, "2468")
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]string{"nickname": "Alice", "newPIN": "2222", "confirmPIN": "2222"}, []*http.Cookie{pcA3, editA2}, nil); w.Code != 401 && w.Code != 403 {
		t.Fatalf("stale edit cookie reused on new Alice session: got %d want 401/403", w.Code)
	}
	if !pinWorks(alice.ID, "2468") || pinWorks(alice.ID, "2222") {
		t.Fatal("Alice PIN was altered by stale edit session")
	}

	// C) Guardian credentials: selected Guardian current PIN required; child/other Guardian cannot reuse or cross-open.
	pcP, _, _ := login(pat.ID, "7392")
	if w := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": pat.ID, "pin": "8642"}, []*http.Cookie{pcP}, nil); w.Code != 401 {
		t.Fatalf("Guardian 1 self open accepted Guardian 2 PIN: got %d want 401", w.Code)
	}
	if w := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": sam.ID, "pin": "8642"}, []*http.Cookie{pcP}, nil); w.Code != 403 {
		t.Fatalf("Guardian 1 opened Guardian 2 self editor: got %d want 403", w.Code)
	}
	openP := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": pat.ID, "pin": "7392"}, []*http.Cookie{pcP}, nil)
	if openP.Code != 200 {
		t.Fatalf("Guardian 1 own self open failed: %d", openP.Code)
	}
	editP := cookieNamed(t, openP, "gameshelf-profile-edit")
	pcB4, _, _ := login(bob.ID, "2468", pcP, editP)
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]string{"nickname": "Pat", "newPIN": "3333", "confirmPIN": "3333"}, []*http.Cookie{pcB4, editP}, nil); w.Code != 401 && w.Code != 403 {
		t.Fatalf("Bob PUT with Guardian Pat stale edit cookie: got %d want 401/403", w.Code)
	}
	pcS, _, _ := login(sam.ID, "8642")
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]string{"nickname": "Pat", "newPIN": "3333", "confirmPIN": "3333"}, []*http.Cookie{pcS, editP}, nil); w.Code != 401 && w.Code != 403 {
		t.Fatalf("Guardian 2 PUT with Guardian 1 stale edit cookie: got %d want 401/403", w.Code)
	}
	if !pinWorks(pat.ID, "7392") || pinWorks(pat.ID, "3333") {
		t.Fatal("Guardian 1 PIN was altered by stale edit cookie")
	}
	// Legitimate Guardian self-service PIN rotation preserves Guardian 2.
	pcP2, _, _ := login(pat.ID, "7392")
	openP2 := profileTestCall(t, selfGate, "POST", "/api/profiles/self/open", map[string]string{"id": pat.ID, "pin": "7392"}, []*http.Cookie{pcP2}, nil)
	editP2 := cookieNamed(t, openP2, "gameshelf-profile-edit")
	rotP := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]string{"nickname": "Pat", "newPIN": "9513", "confirmPIN": "9513"}, []*http.Cookie{pcP2, editP2}, nil)
	if rotP.Code != 200 {
		t.Fatalf("Guardian 1 legitimate self PIN change failed: %d %s", rotP.Code, rotP.Body.String())
	}
	if !hasExpiredCookie(rotP.Result().Cookies(), "gameshelf-profile-edit") || !hasExpiredCookie(rotP.Result().Cookies(), "gameshelf-profile") {
		t.Fatal("PIN rotation did not expire edit and profile cookies")
	}
	if !pinWorks(pat.ID, "9513") || pinWorks(pat.ID, "7392") || !pinWorks(sam.ID, "8642") {
		t.Fatal("Guardian 1 self PIN change broke expected credentials")
	}

	// D) Forced PIN change clears prior active session, rejects use alongside another active session, and preserves recovery.
	pcB5, _, _ := login(bob.ID, "2468")
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	copyDB := cloneProfileDB(db)
	a := copyDB.Profiles[alice.ID]
	a.ForcePINChange = true
	copyDB.Profiles[alice.ID] = a
	if err := saveProfileDBLocked(copyDB, false); err != nil {
		profileMu.Unlock()
		t.Fatal(err)
	}
	profileMu.Unlock()

	profileAttempts = map[string]pinBudget{}
	forced := profileTestCall(t, http.HandlerFunc(handleProfileLogin), "POST", "/api/profiles/login", map[string]string{"id": alice.ID, "pin": "2468"}, []*http.Cookie{pcB5}, nil)
	if forced.Code != 200 {
		t.Fatalf("Alice forced login failed: %d %s", forced.Code, forced.Body.String())
	}
	if !hasExpiredCookie(forced.Result().Cookies(), "gameshelf-profile") {
		t.Fatal("forced login did not expire prior active profile cookie")
	}
	editF := cookieNamed(t, forced, "gameshelf-profile-edit")
	bobAfter := profileTestCall(t, profilesGate, "GET", "/api/profiles", nil, []*http.Cookie{pcB5}, nil)
	var bobState struct {
		NeedsProfile bool `json:"needsProfile"`
		Active       any  `json:"active"`
	}
	if err := json.Unmarshal(bobAfter.Body.Bytes(), &bobState); err != nil || !bobState.NeedsProfile || bobState.Active != nil {
		t.Fatalf("Bob session remained active after Alice forced-change login: %s", bobAfter.Body.String())
	}
	// If Bob signs in again elsewhere while holding editF, active Bob session cannot use Alice's forced-change cookie.
	pcB6, _, _ := login(bob.ID, "2468")
	for _, method := range []string{"GET", "PUT"} {
		body := any(nil)
		if method == "PUT" {
			body = map[string]string{"newPIN": "4444", "confirmPIN": "4444"}
		}
		if w := profileTestCall(t, selfGate, method, "/api/profiles/self", body, []*http.Cookie{pcB6, editF}, nil); w.Code != 403 {
			t.Fatalf("Bob active session %s with Alice forced-change cookie: got %d want 403", method, w.Code)
		}
	}
	if pinWorks(alice.ID, "4444") {
		t.Fatal("Alice PIN changed while Bob session was active")
	}
	// Legitimate forced-change recovery succeeds with no active profile session.
	if w := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{editF}, nil); w.Code != 200 {
		t.Fatalf("legitimate forced-change GET failed: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]string{"newPIN": "4444", "confirmPIN": "4444"}, []*http.Cookie{editF}, nil); w.Code != 200 {
		t.Fatalf("legitimate forced-change PUT failed: %d %s", w.Code, w.Body.String())
	}
	if !pinWorks(alice.ID, "4444") {
		t.Fatal("Alice forced-change recovery did not activate new PIN")
	}

	// E) Legitimate Guardian administrative profile management remains intact.
	cAdmin := familyCall(t, handleAccess, "GET", "/api/access", nil, nil)
	fc := cookieNamed(t, cAdmin, "gameshelf-family")
	familyUnlockGuardian(t, "9513", "guardian-1", []string{"admin"}, fc)
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "profile", "profile": familyProfile{ID: bob.ID, Nickname: "Bob Managed", Roles: []string{"child"}, AllLibraries: true, AllGames: true}, "pin": "5555", "confirmPIN": "5555"}, fc); w.Code != 200 {
		t.Fatalf("Guardian admin update failed: %d %s", w.Code, w.Body.String())
	}
	if !pinWorks(bob.ID, "5555") {
		t.Fatal("Guardian admin PIN reset did not persist")
	}
}

func TestPersonalThemeUsesSharedActionApproval(t *testing.T) {
	setupFreshServer(t)
	p := createProfileForTest(t, "Jamie", []string{"child"})
	fc := familyCreate(t, map[string]accessRule{"theme": {Mode: "pin"}})
	enableProfilesForTest(t)
	login := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": p.ID, "pin": "2468"}, nil)
	pc := cookieNamed(t, login, "gameshelf-profile")
	cookies := []*http.Cookie{pc, fc}
	gate := profileGate(http.HandlerFunc(handleProfileSelf))
	save := func(name, theme, token string) int {
		t.Helper()
		return profileTestCall(t, gate, "PUT", "/api/profiles/self", map[string]any{"nickname": name, "preferences": map[string]string{"theme": theme}}, cookies, map[string]string{"X-GameShelf-PIN": token}).Code
	}
	unlock := func(pin string) (string, int) {
		t.Helper()
		w := profileTestCall(t, profileGate(http.HandlerFunc(handleAccessUnlock)), "POST", "/api/access/unlock", map[string]any{"pin": pin, "actions": []string{"theme"}, "remember": false}, cookies, nil)
		var result struct {
			Token string `json:"token"`
		}
		if w.Code == 200 && json.Unmarshal(w.Body.Bytes(), &result) != nil {
			t.Fatal("invalid approval response")
		}
		return result.Token, w.Code
	}
	if code := save("Must Not Save", "rose", ""); code != 423 {
		t.Fatalf("PIN theme save without approval: got %d want 423", code)
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	unchanged := db.Profiles[p.ID].Nickname == "Jamie" && db.Profiles[p.ID].Preferences["theme"] == ""
	profileMu.Unlock()
	if !unchanged {
		t.Fatal("denied theme save changed the profile")
	}
	token, code := unlock("2468")
	if code != 200 || token == "" {
		t.Fatalf("personal theme approval: %d token empty=%t", code, token == "")
	}
	if code := save("Jamie", "rose", token); code != 200 {
		t.Fatalf("approved theme save: %d", code)
	}
	if code := save("Jamie", "neon", token); code != 423 {
		t.Fatalf("reused once permit: %d", code)
	}
	record, _ := readPINRecord()
	record.Rules["theme"] = accessRule{Mode: "guardian"}
	if err := saveJSONFile(pinPath(), record, 0600); err != nil {
		t.Fatal(err)
	}
	info := profileTestCall(t, gate, "GET", "/api/profiles/self", nil, cookies, nil)
	if info.Code != 200 || !strings.Contains(info.Body.String(), `"themeAllowed":true`) {
		t.Fatal("Guardian-approved theme choice is unreachable", info.Body.String())
	}
	if _, code := unlock("2468"); code != 401 {
		t.Fatalf("personal PIN approved Guardian theme: %d", code)
	}
	token, code = unlock("7392")
	if code != 200 || save("Jamie", "neon", token) != 200 {
		t.Fatalf("Guardian theme approval failed: %d", code)
	}
}

func TestPersonalPreferencesOwnershipPreferencesAndReauth(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	alice := createProfileForTest(t, "Alice", []string{"child"})
	bob := createProfileForTest(t, "Bob", []string{"adult"})
	off := false
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "profile", "profile": familyProfile{Nickname: "Carol", Roles: []string{"child"}, PINRequired: &off, AllLibraries: true, AllGames: true}}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	c := familyCreate(t, nil)
	c = secondGuardianForTest(t, c)
	familyUnlockGuardian(t, "7392", "guardian-1", []string{"admin"}, c)
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "linkGuardian", "profile": familyProfile{Nickname: "Pat", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-1", AllLibraries: true, AllGames: true}}, c); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "linkGuardian", "profile": familyProfile{Nickname: "Sam", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-2", AllLibraries: true, AllGames: true}}, c); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	enableProfilesForTest(t)

	// Seed Alice with existing non-theme preferences and shared settings preferences to verify atomic isolation.
	settingsMu.Lock()
	configuredSettings.Preferences = map[string]string{"theme": "classic", "view": "grid"}
	settingsMu.Unlock()
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	copyDB := cloneProfileDB(db)
	var carol, pat, sam familyProfile
	for _, p := range copyDB.Profiles {
		switch p.Nickname {
		case "Carol":
			carol = p
		case "Pat":
			pat = p
		case "Sam":
			sam = p
		}
	}
	a := copyDB.Profiles[alice.ID]
	a.Preferences = map[string]string{"theme": "classic", "view": "list", "ui-scale": "1.25"}
	copyDB.Profiles[alice.ID] = a
	b := copyDB.Profiles[bob.ID]
	b.Preferences = map[string]string{"theme": "midnight"}
	copyDB.Profiles[bob.ID] = b
	if err := saveProfileDBLocked(copyDB, false); err != nil {
		profileMu.Unlock()
		t.Fatal(err)
	}
	profileMu.Unlock()

	selfGate := profileGate(http.HandlerFunc(handleProfileSelf))
	login := func(id, pin string) *http.Cookie {
		t.Helper()
		profileAttempts = map[string]pinBudget{}
		w := profileTestCall(t, http.HandlerFunc(handleProfileLogin), "POST", "/api/profiles/login", map[string]string{"id": id, "pin": pin}, nil, nil)
		if w.Code != 200 {
			t.Fatalf("login %s failed: %d %s", id, w.Code, w.Body.String())
		}
		return cookieNamed(t, w, "gameshelf-profile")
	}
	pinWorks := func(id, pin string) bool {
		profileAttempts = map[string]pinBudget{}
		w := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": id, "pin": pin}, nil)
		return w.Code == 200
	}

	// 1) Unauthenticated GET and PUT are denied.
	if w := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, nil, nil); w.Code != 401 {
		t.Fatalf("unauthenticated GET /api/profiles/self: got %d want 401", w.Code)
	}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{"nickname": "Anon"}, nil, nil); w.Code != 401 {
		t.Fatalf("unauthenticated PUT /api/profiles/self: got %d want 401", w.Code)
	}

	// 2) Active ordinary session can open Personal Preferences without a PIN prompt and update name, photo, and theme atomically.
	pcA := login(alice.ID, "2468")
	getA := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcA}, nil)
	if getA.Code != 200 {
		t.Fatalf("active GET /api/profiles/self failed: %d %s", getA.Code, getA.Body.String())
	}
	var gotInfo struct {
		Profile       familyProfile `json:"profile"`
		ChangeOnly    bool          `json:"changeOnly"`
		PINConfigured bool          `json:"pinConfigured"`
		ThemeAllowed  bool          `json:"themeAllowed"`
	}
	if err := json.Unmarshal(getA.Body.Bytes(), &gotInfo); err != nil {
		t.Fatal(err)
	}
	if gotInfo.Profile.ID != alice.ID || gotInfo.ChangeOnly || !gotInfo.PINConfigured || !gotInfo.ThemeAllowed {
		t.Fatalf("unexpected self info: %+v", gotInfo)
	}
	putA := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":    "Alice Home",
		"avatar":      "builtin:cosmic-fox",
		"preferences": map[string]string{"theme": "rose"},
	}, []*http.Cookie{pcA}, nil)
	if putA.Code != 200 {
		t.Fatalf("personal preferences PUT failed: %d %s", putA.Code, putA.Body.String())
	}
	var putResp struct {
		Saved            bool          `json:"saved"`
		Profile          familyProfile `json:"profile"`
		ReSignInRequired bool          `json:"reSignInRequired"`
	}
	if err := json.Unmarshal(putA.Body.Bytes(), &putResp); err != nil || !putResp.Saved || putResp.ReSignInRequired {
		t.Fatalf("unexpected personal preferences save response: %s", putA.Body.String())
	}
	// Verify atomic merge: Alice keeps view/ui-scale, Bob and shared settings are unchanged, session still works.
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	savedA := db.Profiles[alice.ID]
	savedB := db.Profiles[bob.ID]
	profileMu.Unlock()
	if savedA.Nickname != "Alice Home" || savedA.Avatar != "builtin:cosmic-fox" || savedA.Preferences["theme"] != "rose" || savedA.Preferences["view"] != "list" || savedA.Preferences["ui-scale"] != "1.25" {
		t.Fatalf("Alice personal preferences did not merge cleanly: %+v", savedA)
	}
	if savedB.Nickname != "Bob" || savedB.Preferences["theme"] != "midnight" {
		t.Fatalf("unrelated profile Bob was modified: %+v", savedB)
	}
	settingsMu.RLock()
	sharedTheme := configuredSettings.Preferences["theme"]
	settingsMu.RUnlock()
	if sharedTheme != "classic" {
		t.Fatalf("shared settings theme was modified: %q", sharedTheme)
	}
	if w := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcA}, nil); w.Code != 200 {
		t.Fatalf("non-PIN save unexpectedly revoked active session: %d", w.Code)
	}

	// 3) Disallowed preference keys, invalid theme, and forbidden role/id fields are rejected without modifying stored data.
	for _, body := range []map[string]any{
		{"nickname": "Alice Bad1", "preferences": map[string]string{"settings-level": "advanced"}},
		{"nickname": "Alice Bad2", "preferences": map[string]string{"theme": "not-a-theme"}},
		{"nickname": "Alice Bad3", "roles": []string{"administrator"}},
		{"nickname": "Alice Bad4", "id": bob.ID},
	} {
		if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", body, []*http.Cookie{pcA}, nil); w.Code != 400 {
			t.Fatalf("invalid personal preference payload %v: got %d want 400", body, w.Code)
		}
	}
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	if db.Profiles[alice.ID].Nickname != "Alice Home" || db.Profiles[alice.ID].Preferences["theme"] != "rose" {
		profileMu.Unlock()
		t.Fatal("failed validation altered stored profile")
	}
	profileMu.Unlock()

	// 4) Sensitive PIN changes MUST reauthenticate with current PIN; failure is atomic and writes nothing.
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":    "Should Not Save",
		"preferences": map[string]string{"theme": "neon"},
		"newPIN":      "3579",
		"confirmPIN":  "3579",
	}, []*http.Cookie{pcA}, nil); w.Code != 401 {
		t.Fatalf("PIN change without currentPIN: got %d want 401", w.Code)
	}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":    "Should Not Save",
		"preferences": map[string]string{"theme": "neon"},
		"currentPIN":  "0000",
		"newPIN":      "3579",
		"confirmPIN":  "3579",
	}, []*http.Cookie{pcA}, nil); w.Code != 401 {
		t.Fatalf("PIN change with wrong currentPIN: got %d want 401", w.Code)
	}
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	if db.Profiles[alice.ID].Nickname != "Alice Home" || db.Profiles[alice.ID].Preferences["theme"] != "rose" {
		profileMu.Unlock()
		t.Fatal("failed PIN reauth leaked non-PIN writes")
	}
	profileMu.Unlock()
	if !pinWorks(alice.ID, "2468") || pinWorks(alice.ID, "3579") {
		t.Fatal("failed PIN reauth modified PIN")
	}
	// Correct currentPIN succeeds atomically and revokes session.
	profileAttempts = map[string]pinBudget{}
	pinOK := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":    "Alice Rotated",
		"preferences": map[string]string{"theme": "cosmos"},
		"currentPIN":  "2468",
		"newPIN":      "3579",
		"confirmPIN":  "3579",
	}, []*http.Cookie{pcA}, nil)
	if pinOK.Code != 200 {
		t.Fatalf("valid currentPIN rotation failed: %d %s", pinOK.Code, pinOK.Body.String())
	}
	if !pinWorks(alice.ID, "3579") || pinWorks(alice.ID, "2468") {
		t.Fatal("Alice PIN did not rotate cleanly")
	}
	if w := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcA}, nil); w.Code != 401 {
		t.Fatalf("old session stayed active after PIN rotation: got %d want 401", w.Code)
	}

	// 5) Unprotected profile (Carol): pinConfigured=false and cannot add a PIN via self preferences.
	pcC := login(carol.ID, "")
	getC := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcC}, nil)
	if getC.Code != 200 || !strings.Contains(getC.Body.String(), `"pinConfigured":false`) {
		t.Fatalf("unprotected Carol GET unexpected: %d %s", getC.Code, getC.Body.String())
	}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":   "Carol",
		"currentPIN": "",
		"newPIN":     "1111",
		"confirmPIN": "1111",
	}, []*http.Cookie{pcC}, nil); w.Code != 400 {
		t.Fatalf("unprotected Carol PIN creation via self: got %d want 400", w.Code)
	}
	if !pinWorks(carol.ID, "") {
		t.Fatal("unprotected Carol unexpectedly acquired a PIN")
	}

	// 6) Selected Guardian current-PIN reauth: Guardian 1 rejects Guardian 2's PIN, accepts Guardian 1's PIN, preserves Guardian 2.
	pcP := login(pat.ID, "7392")
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":   "Pat Bad",
		"currentPIN": "8642",
		"newPIN":     "4826",
		"confirmPIN": "4826",
	}, []*http.Cookie{pcP}, nil); w.Code != 401 {
		t.Fatalf("Guardian 1 self PIN change accepted Guardian 2 PIN: got %d want 401", w.Code)
	}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":    "Pat Personal",
		"preferences": map[string]string{"theme": "autumn"},
		"currentPIN":  "7392",
		"newPIN":      "4826",
		"confirmPIN":  "4826",
	}, []*http.Cookie{pcP}, nil); w.Code != 200 {
		t.Fatalf("Guardian 1 self PIN change with own currentPIN failed: %d %s", w.Code, w.Body.String())
	}
	if !pinWorks(pat.ID, "4826") || pinWorks(pat.ID, "7392") || !pinWorks(sam.ID, "8642") {
		t.Fatal("Guardian 1 self PIN change broke Guardian credentials")
	}

	// 7) Disabled theme rule enforced server-side while still allowing nickname update.
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	copyDB = cloneProfileDB(db)
	childRole := copyDB.Roles["child"]
	childRole.Rules["theme"] = accessRule{Mode: "disable"}
	copyDB.Roles["child"] = childRole
	if err := saveProfileDBLocked(copyDB, false); err != nil {
		profileMu.Unlock()
		t.Fatal(err)
	}
	profileMu.Unlock()
	pcA2 := login(alice.ID, "3579")
	getDisabled := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcA2}, nil)
	if getDisabled.Code != 200 || !strings.Contains(getDisabled.Body.String(), `"themeAllowed":false`) {
		t.Fatalf("disabled theme rule not reflected in GET: %d %s", getDisabled.Code, getDisabled.Body.String())
	}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":    "Alice Theme Denied",
		"preferences": map[string]string{"theme": "dark"},
	}, []*http.Cookie{pcA2}, nil); w.Code != 403 {
		t.Fatalf("disabled theme change was allowed: got %d want 403", w.Code)
	}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname": "Alice Name Only",
	}, []*http.Cookie{pcA2}, nil); w.Code != 200 {
		t.Fatalf("nickname-only update denied when theme disabled: got %d %s", w.Code, w.Body.String())
	}

	// 8) Rate-limit repeated wrong currentPIN attempts on PUT /api/profiles/self.
	profileAttempts = map[string]pinBudget{}
	got429 := false
	for i := 0; i < 12; i++ {
		w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
			"nickname":   "Alice Rate",
			"currentPIN": "9999",
			"newPIN":     "1111",
			"confirmPIN": "1111",
		}, []*http.Cookie{pcA2}, nil)
		if w.Code == 429 {
			got429 = true
			break
		}
		if w.Code != 401 {
			t.Fatalf("attempt %d: got %d want 401/429", i, w.Code)
		}
	}
	if !got429 {
		t.Fatal("expected 429 rate limit after repeated wrong currentPIN attempts")
	}
	profileAttempts = map[string]pinBudget{}
}

func TestGuardianNicknameSelfEditSyncsSlotNameAtomicallyWithoutSessionRevocation(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	t.Cleanup(func() { profileAttempts = map[string]pinBudget{} })

	alice := createProfileForTest(t, "Alice", []string{"child"})
	c := familyCreate(t, nil)
	c = secondGuardianForTest(t, c)
	familyUnlockGuardian(t, "7392", "guardian-1", []string{"admin"}, c)
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "linkGuardian",
		"profile":   familyProfile{Nickname: "Pat", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-1", AllLibraries: true, AllGames: true},
	}, c); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "linkGuardian",
		"profile":   familyProfile{Nickname: "Sam", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-2", AllLibraries: true, AllGames: true},
	}, c); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	enableProfilesForTest(t)

	profileMu.Lock()
	db, err := readProfileDBLocked()
	if err != nil {
		profileMu.Unlock()
		t.Fatal(err)
	}
	var pat, sam familyProfile
	for _, p := range db.Profiles {
		switch p.GuardianID {
		case "guardian-1":
			pat = p
		case "guardian-2":
			sam = p
		}
	}
	profileMu.Unlock()

	selfGate := profileGate(http.HandlerFunc(handleProfileSelf))
	login := func(id, pin string) *http.Cookie {
		t.Helper()
		profileAttempts = map[string]pinBudget{}
		w := profileTestCall(t, http.HandlerFunc(handleProfileLogin), "POST", "/api/profiles/login", map[string]string{"id": id, "pin": pin}, nil, nil)
		if w.Code != 200 {
			t.Fatalf("login %s failed: %d %s", id, w.Code, w.Body.String())
		}
		return cookieNamed(t, w, "gameshelf-profile")
	}

	pcPat := login(pat.ID, "7392")
	pcSam := login(sam.ID, "8642")
	pcAlice := login(alice.ID, "2468")
	// Establish an active Guardian approval session to verify nickname-only rename does not wipe accessSessions.
	familyUnlock(t, "7392", []string{"admin"}, c)

	// 1) Guardian 1 nickname-only self-edit syncs family-pin.json + family-profiles.json without revoking sessions.
	w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname": "Pat Renamed",
	}, []*http.Cookie{pcPat}, nil)
	if w.Code != 200 {
		t.Fatalf("guardian-1 nickname-only self-edit failed: %d %s", w.Code, w.Body.String())
	}
	var resp struct {
		Saved            bool          `json:"saved"`
		Profile          familyProfile `json:"profile"`
		ReSignInRequired bool          `json:"reSignInRequired"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil || !resp.Saved || resp.ReSignInRequired || resp.Profile.Nickname != "Pat Renamed" {
		t.Fatalf("unexpected guardian-1 self-edit response: %s", w.Body.String())
	}
	rec, err := readPINRecord()
	if err != nil || rec == nil {
		t.Fatalf("readPINRecord failed: %v", err)
	}
	if got := guardianSlotName(rec, "guardian-1"); got != "Pat Renamed" {
		t.Fatalf("guardian-1 slot name not synced: got %q want %q", got, "Pat Renamed")
	}
	if got := guardianSlotName(rec, "guardian-2"); got != "Sam" {
		t.Fatalf("guardian-2 slot name unexpectedly altered: got %q want %q", got, "Sam")
	}
	// All active profile sessions and admin approval remain valid.
	for name, cookie := range map[string]*http.Cookie{"Pat": pcPat, "Sam": pcSam, "Alice": pcAlice} {
		if check := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{cookie}, nil); check.Code != 200 {
			t.Fatalf("nickname-only self-edit revoked %s session: got %d want 200", name, check.Code)
		}
	}
	accessMu.Lock()
	adminSessionStillValid := accessSessions[c.Value] != nil
	accessMu.Unlock()
	if !adminSessionStillValid {
		t.Fatal("nickname-only self-edit unexpectedly revoked active Guardian accessSessions")
	}

	// 2) Guardian 2 nickname-only self-edit syncs Secondary.Name without revoking sessions.
	w = profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname": "Sam Renamed",
	}, []*http.Cookie{pcSam}, nil)
	if w.Code != 200 {
		t.Fatalf("guardian-2 nickname-only self-edit failed: %d %s", w.Code, w.Body.String())
	}
	rec, _ = readPINRecord()
	if got := guardianSlotName(rec, "guardian-2"); got != "Sam Renamed" {
		t.Fatalf("guardian-2 slot name not synced: got %q want %q", got, "Sam Renamed")
	}
	if check := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcSam}, nil); check.Code != 200 {
		t.Fatalf("guardian-2 nickname-only self-edit revoked session: got %d", check.Code)
	}

	// 3) Failure path: family-pin.json write failure returns 503 and leaves family-profiles.json and sessions untouched.
	origSavePIN := saveProfileSelfPIN
	saveProfileSelfPIN = func(string, any, os.FileMode) error { return errors.New("disk full") }
	w = profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname": "Pat Failed PIN Write",
	}, []*http.Cookie{pcPat}, nil)
	saveProfileSelfPIN = origSavePIN
	if w.Code != 503 {
		t.Fatalf("expected 503 on PIN file write failure, got %d %s", w.Code, w.Body.String())
	}
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	gotPatNick := db.Profiles[pat.ID].Nickname
	profileMu.Unlock()
	rec, _ = readPINRecord()
	if gotPatNick != "Pat Renamed" || guardianSlotName(rec, "guardian-1") != "Pat Renamed" {
		t.Fatalf("failed PIN write left state diverged: profile=%q slot=%q", gotPatNick, guardianSlotName(rec, "guardian-1"))
	}
	if check := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcPat}, nil); check.Code != 200 {
		t.Fatalf("failed PIN write revoked session: got %d", check.Code)
	}

	// 4) Failure path: family-profiles.json write failure rolls back family-pin.json slot name and keeps sessions intact.
	origSaveDB := saveProfileSelfDB
	pinWrittenBeforeDBFail := ""
	saveProfileSelfDB = func(*profileDatabase, bool) error {
		if mid, err := readPINRecord(); err == nil && mid != nil {
			pinWrittenBeforeDBFail = guardianSlotName(mid, "guardian-1")
		}
		return errors.New("profile db write failed")
	}
	w = profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname": "Pat Rollback",
	}, []*http.Cookie{pcPat}, nil)
	saveProfileSelfDB = origSaveDB
	if w.Code != 503 {
		t.Fatalf("expected 503 on profile DB write failure, got %d %s", w.Code, w.Body.String())
	}
	if pinWrittenBeforeDBFail != "Pat Rollback" {
		t.Fatalf("expected PIN slot name to be written before DB save, got %q", pinWrittenBeforeDBFail)
	}
	rec, _ = readPINRecord()
	if got := guardianSlotName(rec, "guardian-1"); got != "Pat Renamed" {
		t.Fatalf("family-pin.json slot name was not rolled back: got %q want %q", got, "Pat Renamed")
	}
	if check := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcPat}, nil); check.Code != 200 {
		t.Fatalf("rolled-back profile DB write revoked session: got %d", check.Code)
	}

	// 5) Nickname + PIN change still enforces fresh current-PIN check, rolls back both on DB failure, and revokes sessions on success.
	profileAttempts = map[string]pinBudget{}
	if w := profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":   "Pat No Current",
		"newPIN":     "5193",
		"confirmPIN": "5193",
	}, []*http.Cookie{pcPat}, nil); w.Code != 401 {
		t.Fatalf("Guardian self PIN change without currentPIN: got %d want 401", w.Code)
	}
	saveProfileSelfDB = func(*profileDatabase, bool) error { return errors.New("profile db write failed") }
	w = profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":   "Pat PIN Rollback",
		"currentPIN": "7392",
		"newPIN":     "5193",
		"confirmPIN": "5193",
	}, []*http.Cookie{pcPat}, nil)
	saveProfileSelfDB = origSaveDB
	if w.Code != 503 {
		t.Fatalf("expected 503 on PIN+name DB write failure, got %d %s", w.Code, w.Body.String())
	}
	rec, _ = readPINRecord()
	if guardianSlotName(rec, "guardian-1") != "Pat Renamed" || matchGuardianPIN(rec, "7392", "guardian-1") != "guardian-1" || matchGuardianPIN(rec, "5193", "guardian-1") != "" {
		t.Fatal("failed PIN+name DB write did not roll back PIN record cleanly")
	}

	// Valid PIN + nickname change succeeds, syncs slot name + verifier, and revokes sessions.
	profileAttempts = map[string]pinBudget{}
	w = profileTestCall(t, selfGate, "PUT", "/api/profiles/self", map[string]any{
		"nickname":   "Pat Final",
		"currentPIN": "7392",
		"newPIN":     "5193",
		"confirmPIN": "5193",
	}, []*http.Cookie{pcPat}, nil)
	if w.Code != 200 {
		t.Fatalf("Guardian PIN+name self-edit failed: %d %s", w.Code, w.Body.String())
	}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil || !resp.ReSignInRequired {
		t.Fatalf("expected reSignInRequired=true after PIN rotation: %s", w.Body.String())
	}
	rec, _ = readPINRecord()
	if guardianSlotName(rec, "guardian-1") != "Pat Final" || matchGuardianPIN(rec, "5193", "guardian-1") != "guardian-1" {
		t.Fatal("Guardian PIN+name self-edit did not persist both slot name and new PIN")
	}
	if check := profileTestCall(t, selfGate, "GET", "/api/profiles/self", nil, []*http.Cookie{pcPat}, nil); check.Code != 401 {
		t.Fatalf("Guardian session stayed valid after PIN rotation: got %d want 401", check.Code)
	}
	accessMu.Lock()
	remainingAccessSessions := len(accessSessions)
	accessMu.Unlock()
	if remainingAccessSessions != 0 {
		t.Fatalf("accessSessions not revoked after Guardian PIN rotation: got %d", remainingAccessSessions)
	}
}

func TestLinkGuardianStrictDecoderContract(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	t.Cleanup(func() { profileAttempts = map[string]pinBudget{} })
	ordinary := createProfileForTest(t, "Alex", []string{"adult"})
	c := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, c)

	// UI-only fields leaked by spreading editor state must be rejected with 400 by the strict decoder.
	leaked := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "linkGuardian",
		"profile": map[string]any{
			"id":                ordinary.ID,
			"nickname":          "Alex",
			"usesGuardianPIN":   true,
			"guardianID":        "guardian-1",
			"guardianWorkflow":  false,
			"pinPreference":     true,
			"selectedGames":     []string{},
			"selectedLibraries": []string{},
			"adminApproved":     false,
		},
		"acknowledgeAdmin": true,
	}, c)
	if leaked.Code != 400 {
		t.Fatalf("expected 400 for UI-only fields in linkGuardian payload, got %d %s", leaked.Code, leaked.Body.String())
	}

	// Explicit allowlisted payload matching web/profiles.js submitGuardianPromotion succeeds cleanly.
	allowlisted := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "linkGuardian",
		"profile": map[string]any{
			"id":              ordinary.ID,
			"nickname":        "Alex Guardian",
			"avatar":          "",
			"usesGuardianPIN": true,
			"guardianID":      "guardian-1",
			"hidden":          true,
			"tourPending":     true,
			"roles":           []string{"administrator"},

			"allLibraries": true,
			"libraries":    []string{},
			"allGames":     true,
			"games":        []string{},
			"preferences":  map[string]string{"theme": "cosmos"},
		},
		"clearAvatar":      false,
		"acknowledgeAdmin": true,
	}, c)
	if allowlisted.Code != 200 {
		t.Fatalf("expected 200 for allowlisted linkGuardian payload, got %d %s", allowlisted.Code, allowlisted.Body.String())
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	linked := db.Profiles[ordinary.ID]
	profileMu.Unlock()
	if !linked.UsesGuardianPIN || linked.GuardianID != "guardian-1" || linked.Nickname != "Alex Guardian" || !linked.Hidden || !linked.TourPending || linked.Preferences["theme"] != "cosmos" {
		t.Fatalf("allowlisted linkGuardian did not persist expected fields: %+v", linked)
	}
}

func TestPersonalPINPermitRevokedOnProfileLogout(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	accessBudgets = map[string]pinBudget{}
	alice := createProfileForTest(t, "Alice", []string{"adult"})
	bob := createProfileForTest(t, "Bob", []string{"adult"})
	familyCreate(t, map[string]accessRule{"theme": {Mode: "pin"}})
	enableProfilesForTest(t)
	login := func(id string) *http.Cookie {
		t.Helper()
		w := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": id, "pin": "2468"}, nil)
		if w.Code != 200 {
			t.Fatalf("login: %d %s", w.Code, w.Body.String())
		}
		return cookieNamed(t, w, "gameshelf-profile")
	}
	pcAlice, pcBob := login(alice.ID), login(bob.ID)
	accessHandler := profileGate(http.HandlerFunc(handleAccess))
	w := profileTestCall(t, accessHandler, "GET", "/api/access", nil, []*http.Cookie{pcAlice}, nil)
	fc := cookieNamed(t, w, "gameshelf-family")
	unlock := profileTestCall(t, profileGate(http.HandlerFunc(handleAccessUnlock)), "POST", "/api/access/unlock", map[string]any{"pin": "2468", "actions": []string{"theme"}, "remember": false}, []*http.Cookie{pcAlice, fc}, nil)
	var permit struct{ Token string }
	if unlock.Code != 200 || json.Unmarshal(unlock.Body.Bytes(), &permit) != nil || permit.Token == "" {
		t.Fatalf("personal PIN permit: %d %s", unlock.Code, unlock.Body.String())
	}
	saveHandler := profileGate(http.HandlerFunc(handleProfileSelf))
	save := func(pc *http.Cookie) int {
		return profileTestCall(t, saveHandler, "PUT", "/api/profiles/self", map[string]any{"nickname": "Replay", "preferences": map[string]string{"theme": "rose"}}, []*http.Cookie{pc, fc}, map[string]string{"X-GameShelf-PIN": permit.Token}).Code
	}
	if code := save(pcBob); code != 423 {
		t.Fatalf("cross-profile personal permit replay: got %d want 423", code)
	}
	// Confirm the denied replay did not consume Alice's otherwise valid permit.
	accessMu.Lock()
	session := accessSessions[fc.Value]
	valid := session != nil && session.GuardianID == "user:"+alice.ID
	if valid {
		_, valid = session.Permits[permit.Token]
	}
	accessMu.Unlock()
	if !valid {
		t.Fatal("personal permit was missing before logout")
	}
	logout := profileTestCall(t, http.HandlerFunc(handleProfileLogout), "POST", "/api/profiles/logout", nil, []*http.Cookie{pcAlice, fc}, nil)
	if logout.Code != 204 {
		t.Fatalf("logout: %d %s", logout.Code, logout.Body.String())
	}
	accessMu.Lock()
	_, retained := accessSessions[fc.Value]
	accessMu.Unlock()
	if retained {
		t.Fatal("logout retained the personal PIN approval session")
	}
	if code := save(pcAlice); code != 401 {
		t.Fatalf("logged-out profile replay: got %d want 401", code)
	}
	if code := save(pcBob); code != 423 {
		t.Fatalf("revoked personal permit replay by active profile: got %d want 423", code)
	}
}

func TestSignedInSettingsShellAndSessionPINBoundaries(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	accessBudgets = map[string]pinBudget{}

	// Create Adult (PIN), Child (PIN), Unprotected (no PIN, settings: pin), and Guardian (guardian-1).
	adult := createProfileForTest(t, "Alex Adult", []string{"adult"})
	child := createProfileForTest(t, "Casey Child", []string{"child"})
	unprotectedRoleRules := defaultProfileDB().Roles["adult"].Rules
	unprotectedRoleRules["settings"] = accessRule{Mode: "pin"}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "role",
		"role":      familyRole{ID: "r-open-pin", Name: "Open PIN Settings", Template: "adult", Rules: unprotectedRoleRules},
	}, nil); w.Code != 200 {
		t.Fatalf("create role: %d %s", w.Code, w.Body.String())
	}
	pinOff := false
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation":        "profile",
		"acknowledgeAdmin": true,
		"profile": familyProfile{
			Nickname:         "Open Shelf",
			Roles:            []string{"r-open-pin"},
			PINRequired:      &pinOff,
			UnprotectedAdmin: true,
			AllLibraries:     true,
			AllGames:         true,
		},
	}, nil); w.Code != 200 {
		t.Fatalf("create unprotected profile: %d %s", w.Code, w.Body.String())
	}
	fc := familyCreate(t, map[string]accessRule{
		"settings": {Mode: "pin"},
		"advanced": {Mode: "guardian"},
		"covers":   {Mode: "pin"},
	})
	familyUnlock(t, "7392", []string{"admin"}, fc)
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "linkGuardian",
		"profile":   familyProfile{Nickname: "Pat Guardian", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-1", AllLibraries: true, AllGames: true},
	}, fc); w.Code != 200 {
		t.Fatalf("link guardian: %d %s", w.Code, w.Body.String())
	}
	enableProfilesForTest(t)

	profileMu.Lock()
	db, _ := readProfileDBLocked()
	var openProfile, pat familyProfile
	for _, p := range db.Profiles {
		switch p.Nickname {
		case "Open Shelf":
			openProfile = p
		case "Pat Guardian":
			pat = p
		}
	}
	profileMu.Unlock()

	accessHandler := profileGate(http.HandlerFunc(handleAccess))
	enterHandler := profileGate(http.HandlerFunc(handleAccessEnter))
	settingsEventHandler := profileGate(accessGate(http.HandlerFunc(handleSettingsEvent)))
	logsHandler := profileGate(accessGate(http.HandlerFunc(handleLogs)))
	healthHandler := profileGate(accessGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })))
	profilesHandler := profileGate(http.HandlerFunc(handleProfiles))
	unlockHandler := profileGate(http.HandlerFunc(handleAccessUnlock))
	wipeHandler := profileGate(accessGate(http.HandlerFunc(handleResetServerSettings)))

	login := func(id, pin string, extra ...*http.Cookie) *http.Cookie {
		t.Helper()
		profileAttempts = map[string]pinBudget{}
		w := profileTestCall(t, http.HandlerFunc(handleProfileLogin), "POST", "/api/profiles/login", map[string]string{"id": id, "pin": pin}, extra, nil)
		if w.Code != 200 {
			t.Fatalf("login %s failed: %d %s", id, w.Code, w.Body.String())
		}
		return cookieNamed(t, w, "gameshelf-profile")
	}

	// 1) Signed-in PIN-authenticated Adult opens Basic Settings without repeat PIN,
	//    while Guardian-only actions and per-action 'pin' actions remain enforced.
	pcAdult := login(adult.ID, "2468")
	accessResp := profileTestCall(t, accessHandler, "GET", "/api/access", nil, []*http.Cookie{pcAdult}, nil)
	if accessResp.Code != 200 {
		t.Fatalf("GET /api/access adult: %d", accessResp.Code)
	}
	fcAdult := cookieNamed(t, accessResp, "gameshelf-family")
	var accessState struct {
		PersonalPIN bool `json:"personalPIN"`
		SessionPIN  bool `json:"sessionPIN"`
	}
	if err := json.Unmarshal(accessResp.Body.Bytes(), &accessState); err != nil || !accessState.PersonalPIN || !accessState.SessionPIN {
		t.Fatalf("expected sessionPIN=true for PIN-authenticated adult, got %s", accessResp.Body.String())
	}
	memberAccess := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		accessHandler.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), memberContextKey{}, true)))
	})
	memberResp := profileTestCall(t, memberAccess, "GET", "/api/access", nil, []*http.Cookie{pcAdult, fcAdult}, nil)
	if memberResp.Code != 200 || json.Unmarshal(memberResp.Body.Bytes(), &accessState) != nil || accessState.SessionPIN {
		t.Fatalf("shelf member acquired profile PIN authority: %d %s", memberResp.Code, memberResp.Body.String())
	}
	entered := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "basic"}, []*http.Cookie{pcAdult, fcAdult}, nil)
	if entered.Code != 200 {
		t.Fatalf("signed-in adult settings shell denied: %d %s", entered.Code, entered.Body.String())
	}
	var adultLease struct{ Lease string }
	json.Unmarshal(entered.Body.Bytes(), &adultLease)
	if w := profileTestCall(t, settingsEventHandler, "POST", "/api/settings-events", map[string]string{"show-game-titles": "true"}, []*http.Cookie{pcAdult, fcAdult}, map[string]string{"X-GameShelf-Menu": adultLease.Lease}); w.Code != 204 {
		t.Fatalf("signed-in adult basic preference failed: %d %s", w.Code, w.Body.String())
	}
	// Requesting level: advanced or Guardian-only routes still requires Guardian PIN (423), and personal PIN is rejected (401).
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "advanced"}, []*http.Cookie{pcAdult, fcAdult}, nil); w.Code != 423 || !strings.Contains(w.Body.String(), `"advanced"`) || strings.Contains(w.Body.String(), `"settings"`) {
		t.Fatalf("adult advanced settings entry: got %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, logsHandler, "GET", "/api/logs", nil, []*http.Cookie{pcAdult, fcAdult}, map[string]string{"X-GameShelf-Menu": adultLease.Lease}); w.Code != 423 || !strings.Contains(w.Body.String(), `"logs"`) {
		t.Fatalf("adult logs bypassed guardian gate: got %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, healthHandler, "GET", "/api/health", nil, []*http.Cookie{pcAdult, fcAdult}, map[string]string{"X-GameShelf-Menu": adultLease.Lease}); w.Code != 423 {
		t.Fatalf("adult health bypassed guardian gate: got %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, profilesHandler, "GET", "/api/profiles?manage=1", nil, []*http.Cookie{pcAdult, fcAdult}, map[string]string{"X-GameShelf-Menu": adultLease.Lease}); w.Code != 423 {
		t.Fatalf("adult admin bypassed guardian gate: got %d %s", w.Code, w.Body.String())
	}
	accessBudgets = map[string]pinBudget{}
	if w := profileTestCall(t, unlockHandler, "POST", "/api/access/unlock", map[string]any{"pin": "2468", "actions": []string{"advanced"}, "remember": false}, []*http.Cookie{pcAdult, fcAdult}, nil); w.Code != 401 {
		t.Fatalf("adult personal PIN unlocked guardian advanced tab: got %d %s", w.Code, w.Body.String())
	}
	// The profile session must not satisfy a separate per-action PIN rule.
	record, _ := readPINRecord()
	record.Rules["theme"] = accessRule{Mode: "pin"}
	if err := saveJSONFile(pinPath(), record, 0600); err != nil {
		t.Fatal(err)
	}
	if w := profileTestCall(t, settingsEventHandler, "POST", "/api/settings-events", map[string]string{"theme": "dark"}, []*http.Cookie{pcAdult, fcAdult}, map[string]string{"X-GameShelf-Menu": adultLease.Lease}); w.Code != 423 || !strings.Contains(w.Body.String(), `"theme"`) || strings.Contains(w.Body.String(), `"settings"`) {
		t.Fatalf("per-action theme:pin was bypassed by profile session: got %d %s", w.Code, w.Body.String())
	}

	// 2) Signed-in Guardian: opens settings:pin shell without repeat PIN, but NEVER bypasses admin or explicit settings:guardian.
	pcGuard := login(pat.ID, "7392")
	guardAccess := profileTestCall(t, accessHandler, "GET", "/api/access", nil, []*http.Cookie{pcGuard}, nil)
	fcGuard := cookieNamed(t, guardAccess, "gameshelf-family")
	if !strings.Contains(guardAccess.Body.String(), `"sessionPIN":true`) {
		t.Fatalf("guardian sessionPIN missing: %s", guardAccess.Body.String())
	}
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "basic"}, []*http.Cookie{pcGuard, fcGuard}, nil); w.Code != 200 {
		t.Fatalf("signed-in guardian settings:pin shell failed: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, profilesHandler, "GET", "/api/profiles?manage=1", nil, []*http.Cookie{pcGuard, fcGuard}, nil); w.Code != 423 {
		t.Fatalf("signed-in guardian bypassed admin Guardian PIN: got %d", w.Code)
	}
	// Explicit settings: guardian must STILL prompt even for signed-in Guardian and Adult.
	record, _ = readPINRecord()
	record.Rules["settings"] = accessRule{Mode: "guardian"}
	if err := saveJSONFile(pinPath(), record, 0600); err != nil {
		t.Fatal(err)
	}
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "basic"}, []*http.Cookie{pcGuard, fcGuard}, nil); w.Code != 423 {
		t.Fatalf("explicit settings:guardian bypassed by signed-in guardian: got %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "basic"}, []*http.Cookie{pcAdult, fcAdult}, nil); w.Code != 423 {
		t.Fatalf("explicit settings:guardian bypassed by signed-in adult: got %d %s", w.Code, w.Body.String())
	}
	record.Rules["settings"] = accessRule{Mode: "pin"}
	if err := saveJSONFile(pinPath(), record, 0600); err != nil {
		t.Fatal(err)
	}

	// 3) Child profile (settings: disable) and wrong/switched profile isolation.
	pcChild := login(child.ID, "2468", pcAdult, fcAdult)
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "basic"}, []*http.Cookie{pcChild, fcAdult}, nil); w.Code != 403 {
		t.Fatalf("child settings:disable bypassed: got %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, settingsEventHandler, "POST", "/api/settings-events", map[string]string{"show-game-titles": "true"}, []*http.Cookie{pcChild, fcAdult}, nil); w.Code != 403 {
		t.Fatalf("child settings-events bypassed disable: got %d %s", w.Code, w.Body.String())
	}

	// 4) Unprotected profile (pinRequired: false) has no PIN proof and cannot satisfy settings:pin.
	pcOpen := login(openProfile.ID, "")
	openAccess := profileTestCall(t, accessHandler, "GET", "/api/access", nil, []*http.Cookie{pcOpen}, nil)
	if !strings.Contains(openAccess.Body.String(), `"sessionPIN":false`) {
		t.Fatalf("unprotected profile advertised sessionPIN=true: %s", openAccess.Body.String())
	}
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "basic"}, []*http.Cookie{pcOpen}, nil); w.Code != 423 {
		t.Fatalf("unprotected profile bypassed settings:pin: got %d %s", w.Code, w.Body.String())
	}

	// 5) Stale / expired / logged-out profile sessions are rejected with 401 profile_required.
	pcExpiring := login(adult.ID, "2468")
	profileMu.Lock()
	s := profileSessions[pcExpiring.Value]
	s.Until = time.Now().Add(-time.Second)
	profileSessions[pcExpiring.Value] = s
	profileMu.Unlock()
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "basic"}, []*http.Cookie{pcExpiring}, nil); w.Code != 401 || !strings.Contains(w.Body.String(), "profile_required") {
		t.Fatalf("expired profile session entered settings: got %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, settingsEventHandler, "POST", "/api/settings-events", map[string]string{"show-game-titles": "true"}, []*http.Cookie{pcExpiring}, nil); w.Code != 401 {
		t.Fatalf("expired profile session saved preference: got %d %s", w.Code, w.Body.String())
	}
	pcLoggedOut := login(adult.ID, "2468")
	if w := familyCall(t, handleProfileLogout, "POST", "/api/profiles/logout", nil, pcLoggedOut); w.Code != 204 {
		t.Fatalf("logout failed: %d", w.Code)
	}
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "basic"}, []*http.Cookie{pcLoggedOut}, nil); w.Code != 401 {
		t.Fatalf("logged-out profile session entered settings: got %d %s", w.Code, w.Body.String())
	}
	// Guardian admin entry still works without an active profile session (picker Guardian button).
	accessBudgets = map[string]pinBudget{}
	fcPicker := cookieNamed(t, familyCall(t, handleAccess, "GET", "/api/access", nil, nil), "gameshelf-family")
	familyUnlock(t, "7392", []string{"admin"}, fcPicker)
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "admin"}, []*http.Cookie{fcPicker}, nil); w.Code != 200 {
		t.Fatalf("picker admin entry blocked when profiles enabled: got %d %s", w.Code, w.Body.String())
	}

	// 6) Fresh one-use Wipe proof remains strictly enforced even for signed-in Guardian with remembered grants.
	pcGuard2 := login(pat.ID, "7392")
	fcGuard2 := cookieNamed(t, profileTestCall(t, accessHandler, "GET", "/api/access", nil, []*http.Cookie{pcGuard2}, nil), "gameshelf-family")
	accessBudgets = map[string]pinBudget{}
	if w := profileTestCall(t, unlockHandler, "POST", "/api/access/unlock", map[string]any{"pin": "7392", "actions": []string{"admin", "settings", "advanced"}, "remember": true}, []*http.Cookie{pcGuard2, fcGuard2}, nil); w.Code != 200 {
		t.Fatalf("guardian unlock failed: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "wipe"}, []*http.Cookie{pcGuard2, fcGuard2}, nil); w.Code != 423 {
		t.Fatalf("wipe bypassed fresh one-use proof: got %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, wipeHandler, "POST", "/api/server-settings/reset", map[string]any{"confirm": "Game Over", "acknowledgeBackup": true}, []*http.Cookie{pcGuard2, fcGuard2}, nil); w.Code != 423 {
		t.Fatalf("direct wipe bypassed fresh one-use proof: got %d %s", w.Code, w.Body.String())
	}
	policy, _, _ := currentAccessPolicy()
	wipeActions := accessDependencies(policy, resetAccessActions(), true)
	accessBudgets = map[string]pinBudget{}
	wipeUnlock := profileTestCall(t, unlockHandler, "POST", "/api/access/unlock", map[string]any{"pin": "7392", "actions": wipeActions, "remember": true}, []*http.Cookie{pcGuard2, fcGuard2}, nil)
	if wipeUnlock.Code != 200 {
		t.Fatalf("wipe unlock failed: %d %s", wipeUnlock.Code, wipeUnlock.Body.String())
	}
	var wipePermit struct {
		Token      string `json:"token"`
		Remembered bool   `json:"remembered"`
	}
	if err := json.Unmarshal(wipeUnlock.Body.Bytes(), &wipePermit); err != nil || wipePermit.Remembered || wipePermit.Token == "" {
		t.Fatalf("wipe unlock must remain non-remembered one-use token: %s", wipeUnlock.Body.String())
	}
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "wipe"}, []*http.Cookie{pcGuard2, fcGuard2}, map[string]string{"X-GameShelf-PIN": wipePermit.Token}); w.Code != 200 {
		t.Fatalf("fresh one-use wipe entry failed: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, enterHandler, "POST", "/api/access/enter", map[string]string{"action": "wipe"}, []*http.Cookie{pcGuard2, fcGuard2}, map[string]string{"X-GameShelf-PIN": wipePermit.Token}); w.Code != 423 {
		t.Fatalf("replayed one-use wipe permit accepted: got %d", w.Code)
	}
}

func TestAdultDisplayPreferencePolicyBoundaries(t *testing.T) {
	for _, tc := range []struct {
		name, storedMode    string
		shared              map[string]accessRule
		wantEnter, wantSave int
	}{
		{"new defaults", "", nil, 200, 204},
		{"stored guardian", "guardian", nil, 423, 423},
		{"stored personal PIN", "pin", nil, 423, 423},
		{"stored disabled", "disable", nil, 403, 403},
		{"shared guardian", "", map[string]accessRule{"advanced": {Mode: "guardian"}}, 423, 423},
		{"shared personal PIN", "", map[string]accessRule{"advanced": {Mode: "pin"}}, 423, 423},
		{"per-action disabled", "", map[string]accessRule{"uiScale": {Mode: "disable"}}, 200, 403},
		{"per-action personal PIN", "", map[string]accessRule{"uiScale": {Mode: "pin"}}, 200, 423},
	} {
		t.Run(tc.name, func(t *testing.T) {
			setupFreshServer(t)
			// Each scenario owns its sign-in budget, independent of other tests.
			profileMu.Lock()
			previousAttempts := profileAttempts
			profileAttempts = map[string]pinBudget{}
			profileMu.Unlock()
			t.Cleanup(func() {
				profileMu.Lock()
				profileAttempts = previousAttempts
				profileMu.Unlock()
			})
			adult := createProfileForTest(t, "Adult", []string{"adult"})
			if tc.storedMode != "" {
				profileMu.Lock()
				db, err := readProfileDBLocked()
				if err == nil {
					copy := cloneProfileDB(db)
					role := copy.Roles["adult"]
					role.Rules["advanced"] = accessRule{Mode: tc.storedMode}
					copy.Roles["adult"] = role
					err = saveProfileDBLocked(copy, false)
				}
				profileMu.Unlock()
				if err != nil {
					t.Fatal(err)
				}
			}
			familyCreate(t, tc.shared)
			enableProfilesForTest(t)
			pc := profileLoginTest(t, adult.ID, nil)
			mux := http.NewServeMux()
			registerAppRoutes(mux)
			handler := setupGate(profileGate(accessGate(mux)))
			access := profileTestCall(t, handler, "GET", "/api/access", nil, []*http.Cookie{pc}, nil)
			fc := cookieNamed(t, access, "gameshelf-family")
			cookies := []*http.Cookie{pc, fc}
			entered := profileTestCall(t, handler, "POST", "/api/access/enter", map[string]string{"action": "settings", "level": "advanced"}, cookies, nil)
			if entered.Code != tc.wantEnter {
				t.Fatalf("Advanced entry: %d %s, want %d", entered.Code, entered.Body.String(), tc.wantEnter)
			}
			var lease struct{ Lease string }
			if entered.Code == 200 {
				if err := json.Unmarshal(entered.Body.Bytes(), &lease); err != nil {
					t.Fatal(err)
				}
			}
			saved := profileTestCall(t, handler, "POST", "/api/settings-events", map[string]string{"ui-scale": "1.25"}, cookies, map[string]string{"X-GameShelf-Menu": lease.Lease})
			if saved.Code != tc.wantSave {
				t.Fatalf("preference save: %d %s, want %d", saved.Code, saved.Body.String(), tc.wantSave)
			}
			challenges := 0
			if entered.Code == 423 {
				challenges++
			}
			if entered.Code == 200 && saved.Code == 423 {
				challenges++
			}
			t.Logf("HTTP PIN challenges for Advanced preference workflow: %d", challenges)
			if tc.name != "new defaults" {
				return
			}
			profileMu.Lock()
			db, err := readProfileDBLocked()
			stored := db.Profiles[adult.ID].Preferences["ui-scale"]
			profileMu.Unlock()
			if err != nil || stored != "1.25" {
				t.Fatalf("preference was not persisted: %q %v", stored, err)
			}
			for _, action := range []string{"admin", "libraryManager", "sources", "storage", "refresh", "logging", "logs", "health", "healthView", "export", "restore", "setup", "covers", "titles", "metadata", "wipe"} {
				w := profileTestCall(t, handler, "POST", "/api/access/enter", map[string]string{"action": action}, cookies, nil)
				if w.Code != 423 {
					t.Errorf("%s lost Guardian protection: %d %s", action, w.Code, w.Body.String())
				}
			}
			for _, path := range []string{"/api/logs", "/api/health", "/api/profiles?manage=1"} {
				w := profileTestCall(t, handler, "GET", path, nil, cookies, nil)
				if w.Code != 423 {
					t.Errorf("protected read %s: %d %s", path, w.Code, w.Body.String())
				}
			}
			profileMu.Lock()
			session := profileSessions[pc.Value]
			session.Until = time.Now().Add(-time.Second)
			profileSessions[pc.Value] = session
			profileMu.Unlock()
			if w := profileTestCall(t, handler, "POST", "/api/settings-events", map[string]string{"ui-scale": "1.5"}, cookies, nil); w.Code != 401 {
				t.Fatalf("expired session saved preference: %d %s", w.Code, w.Body.String())
			}
		})
	}
}

func TestAdultDisplayDefaultsPreservePersistedRolesUntilReset(t *testing.T) {
	setupFreshServer(t)
	db := defaultProfileDB()
	adult := db.Roles["adult"]
	adult.Rules["advanced"] = accessRule{Mode: "guardian"}
	db.Roles["adult"] = adult
	custom := cloneProfileDB(db).Roles["adult"]
	custom.ID = "r-existing"
	custom.Name = "Existing"
	custom.Rules["advanced"] = accessRule{Mode: "pin"}
	db.Roles[custom.ID] = custom
	profileMu.Lock()
	err := saveProfileDBLocked(db, false)
	profileMu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(profilePath())
	if err != nil {
		t.Fatal(err)
	}
	profileMu.Lock()
	profileCache = nil
	loaded, err := readProfileDBLocked()
	profileMu.Unlock()
	if err != nil || !reflect.DeepEqual(loaded.Roles, db.Roles) {
		t.Fatalf("persisted roles changed on read: %v", err)
	}
	after, err := os.ReadFile(profilePath())
	if err != nil || string(before) != string(after) {
		t.Fatalf("reading rewrote persisted roles: %v", err)
	}
	fc := familyCreate(t, nil)
	if w := familyUnlock(t, "7392", []string{"admin"}, fc); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	handler := profileGate(accessGate(http.HandlerFunc(handleProfiles)))
	if w := profileTestCall(t, handler, "POST", "/api/profiles", map[string]any{"operation": "resetRole", "role": familyRole{ID: "adult"}}, []*http.Cookie{fc}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	profileMu.Lock()
	loaded, err = readProfileDBLocked()
	profileMu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	if loaded.Roles["adult"].Rules["settings"].Mode != "allow" || loaded.Roles["adult"].Rules["advanced"].Mode != "allow" {
		t.Fatal("explicit reset did not apply new Adult navigation defaults")
	}
	if !reflect.DeepEqual(loaded.Roles[custom.ID], custom) {
		t.Fatal("resetting Adult changed a custom role")
	}
	for _, action := range []string{"admin", "libraryManager", "sources", "storage", "refresh", "logging", "logs", "health", "healthView", "export", "restore", "setup", "covers", "titles", "metadata", "wipe"} {
		if loaded.Roles["adult"].Rules[action].Mode != "guardian" {
			t.Errorf("Adult default %s lost Guardian protection", action)
		}
	}
}

func TestDefaultExportRestoreWipeLockedToGuardiansWhenProfilesEnabled(t *testing.T) {
	setupFreshServer(t)
	profileMu.Lock()
	previousAttempts := profileAttempts
	profileAttempts = map[string]pinBudget{}
	profileMu.Unlock()
	t.Cleanup(func() {
		profileMu.Lock()
		profileAttempts = previousAttempts
		profileMu.Unlock()
	})

	defaults := defaultProfileDB()
	for _, action := range []string{"export", "restore", "wipe"} {
		if defaults.Roles["adult"].Rules[action].Mode != "guardian" {
			t.Fatalf("adult default %s = %+v, want guardian", action, defaults.Roles["adult"].Rules[action])
		}
	}
	if defaults.Roles["child"].Rules["export"] != (accessRule{Mode: "disable", Hidden: true}) ||
		defaults.Roles["child"].Rules["restore"] != (accessRule{Mode: "disable", Hidden: true}) ||
		defaults.Roles["child"].Rules["wipe"] != (accessRule{Mode: "guardian", Hidden: true}) {
		t.Fatalf("child defaults unexpected: export=%+v restore=%+v wipe=%+v",
			defaults.Roles["child"].Rules["export"], defaults.Roles["child"].Rules["restore"], defaults.Roles["child"].Rules["wipe"])
	}

	adult := createProfileForTest(t, "Alex Adult", []string{"adult"})
	child := createProfileForTest(t, "Jamie Child", []string{"child"})
	fc := familyCreate(t, map[string]accessRule{
		"export":  {Mode: "guardian"},
		"restore": {Mode: "guardian"},
		"wipe":    {Mode: "guardian"},
	})
	enableProfilesForTest(t)

	mux := http.NewServeMux()
	registerAppRoutes(mux)
	handler := setupGate(profileGate(accessGate(mux)))

	// Even if a non-Guardian role attempts to save export/restore as allow, server clamps to guardian.
	familyUnlock(t, "7392", []string{"admin"}, fc)
	weakRole := familyRole{
		ID:       "r-weak-data",
		Name:     "Weak Data",
		Template: "adult",
		Rules: map[string]accessRule{
			"export":  {Mode: "allow"},
			"restore": {Mode: "pin"},
			"wipe":    {Mode: "allow"},
		},
	}
	if w := profileTestCall(t, handler, "POST", "/api/profiles", map[string]any{"operation": "role", "role": weakRole}, []*http.Cookie{fc}, nil); w.Code != 200 {
		t.Fatalf("save role: %d %s", w.Code, w.Body.String())
	}
	profileMu.Lock()
	savedDB, _ := readProfileDBLocked()
	savedWeak := savedDB.Roles[weakRole.ID]
	profileMu.Unlock()
	for _, action := range []string{"export", "restore", "wipe"} {
		if savedWeak.Rules[action].Mode != "guardian" {
			t.Fatalf("non-guardian role weakened %s to %q", action, savedWeak.Rules[action].Mode)
		}
	}

	// Even if a persisted role on disk had legacy allow/pin rules for export/restore,
	// runtime combinedAccessPolicy still requires Guardian PIN while Family Profiles are enabled.
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	copyDB := cloneProfileDB(db)
	rAdult := copyDB.Roles["adult"]
	rAdult.Rules["export"] = accessRule{Mode: "allow"}
	rAdult.Rules["restore"] = accessRule{Mode: "allow"}
	copyDB.Roles["adult"] = rAdult
	if err := saveProfileDBLocked(copyDB, false); err != nil {
		profileMu.Unlock()
		t.Fatal(err)
	}
	profileMu.Unlock()

	adultCookie := profileLoginTest(t, adult.ID, nil)
	adultAccess := profileTestCall(t, handler, "GET", "/api/access", nil, []*http.Cookie{adultCookie}, nil)
	adultFamilyCookie := cookieNamed(t, adultAccess, "gameshelf-family")
	adultCookies := []*http.Cookie{adultCookie, adultFamilyCookie}

	var backup bytes.Buffer
	if err := writeLibraryBackup(&backup, backupOptions{IncludeState: true, SelectedCovers: map[string]bool{}}); err != nil {
		t.Fatal(err)
	}
	backupBytes := backup.Bytes()

	// Adult cannot export, restore (preview or apply), or wipe without Guardian PIN.
	if w := profileTestCall(t, handler, "GET", "/api/library-backup?select=1&state=1", nil, adultCookies, nil); w.Code != 423 {
		t.Fatalf("adult export not challenged: %d %s", w.Code, w.Body.String())
	}
	restorePreviewReq := httptest.NewRequest("POST", "/api/library-restore", bytes.NewReader(backupBytes))
	for _, c := range adultCookies {
		restorePreviewReq.AddCookie(c)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, restorePreviewReq)
	if w.Code != 423 {
		t.Fatalf("adult restore preview not challenged: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, handler, "POST", "/api/access/enter", map[string]string{"action": "wipe"}, adultCookies, nil); w.Code != 423 {
		t.Fatalf("adult wipe enter not challenged: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, handler, "POST", "/api/server-settings/reset", map[string]any{"confirm": "Game Over", "acknowledgeBackup": true}, adultCookies, nil); w.Code != 423 {
		t.Fatalf("adult wipe reset not challenged: %d %s", w.Code, w.Body.String())
	}

	// Adult's personal PIN (2468) is rejected for export, restore, and wipe.
	for _, action := range []string{"export", "restore", "wipe"} {
		if w := profileTestCall(t, handler, "POST", "/api/access/unlock", map[string]any{"pin": "2468", "actions": []string{action}}, adultCookies, nil); w.Code != 401 {
			t.Fatalf("adult personal PIN unlocked %s: %d %s", action, w.Code, w.Body.String())
		}
	}

	// Child is explicitly denied (403) on export, restore, and wipe.
	childCookie := profileLoginTest(t, child.ID, nil)
	if w := profileTestCall(t, handler, "GET", "/api/library-backup?select=1&state=1", nil, []*http.Cookie{childCookie}, nil); w.Code != 403 {
		t.Fatalf("child export not forbidden: %d %s", w.Code, w.Body.String())
	}
	childRestoreReq := httptest.NewRequest("POST", "/api/library-restore", bytes.NewReader(backupBytes))
	childRestoreReq.AddCookie(childCookie)
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, childRestoreReq)
	if w.Code != 403 {
		t.Fatalf("child restore not forbidden: %d %s", w.Code, w.Body.String())
	}

	// Guardian PIN (7392) can unlock export and restore.
	if w := profileTestCall(t, handler, "POST", "/api/access/unlock", map[string]any{"pin": "7392", "actions": []string{"export", "restore"}, "remember": true}, adultCookies, nil); w.Code != 200 {
		t.Fatalf("guardian unlock for export/restore failed: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, handler, "GET", "/api/library-backup?select=1&state=1", nil, adultCookies, nil); w.Code != 200 {
		t.Fatalf("guardian-approved export failed: %d %s", w.Code, w.Body.String())
	}
	restorePreviewReq = httptest.NewRequest("POST", "/api/library-restore", bytes.NewReader(backupBytes))
	for _, c := range adultCookies {
		restorePreviewReq.AddCookie(c)
	}
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, restorePreviewReq)
	if w.Code != 200 {
		t.Fatalf("guardian-approved restore preview failed: %d %s", w.Code, w.Body.String())
	}

	// Removing the last Guardian without confirmation warns about export, restore, and wipe.
	familyUnlock(t, "7392", []string{"admin"}, fc)
	if w := familyCall(t, handleAccess, "DELETE", "/api/access?guardianID=guardian-1&role=adult", nil, fc); w.Code != 409 || !strings.Contains(w.Body.String(), "export, restore, and wipe") {
		t.Fatalf("last-guardian 409 missing export/restore/wipe warning: %d %s", w.Code, w.Body.String())
	}

	// Disabling Family Profiles (even while retaining family-pin.json with guardian rules)
	// restores unrestricted export, restore, and wipe on the shared shelf.
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	disabledDB := cloneProfileDB(db)
	disabledDB.Enabled = false
	if err := saveProfileDBLocked(disabledDB, true); err != nil {
		profileMu.Unlock()
		t.Fatal(err)
	}
	profileMu.Unlock()

	sharedAccess := profileTestCall(t, handler, "GET", "/api/access", nil, nil, nil)
	var accessReply struct {
		Policy accessPolicy `json:"policy"`
	}
	if err := json.Unmarshal(sharedAccess.Body.Bytes(), &accessReply); err != nil {
		t.Fatal(err)
	}
	for _, action := range []string{"export", "restore", "wipe"} {
		if policyMode(&accessReply.Policy, action) != "allow" {
			t.Fatalf("disabled-profiles GET /api/access kept %s=%q", action, policyMode(&accessReply.Policy, action))
		}
	}
	if w := profileTestCall(t, handler, "GET", "/api/library-backup?select=1&state=1", nil, nil, nil); w.Code != 200 {
		t.Fatalf("disabled-profiles export required PIN: %d %s", w.Code, w.Body.String())
	}
	sharedRestoreReq := httptest.NewRequest("POST", "/api/library-restore", bytes.NewReader(backupBytes))
	w = httptest.NewRecorder()
	handler.ServeHTTP(w, sharedRestoreReq)
	if w.Code != 200 {
		t.Fatalf("disabled-profiles restore preview required PIN: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, handler, "POST", "/api/access/enter", map[string]string{"action": "wipe"}, nil, nil); w.Code != 204 {
		t.Fatalf("disabled-profiles wipe enter required PIN: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, handler, "POST", "/api/server-settings/reset", map[string]any{"confirm": "Game Over", "acknowledgeBackup": true}, nil, nil); w.Code != 200 {
		t.Fatalf("disabled-profiles wipe reset failed: %d %s", w.Code, w.Body.String())
	}
}

func TestAdultServerSettingsCannotDowngradeSetupOrOverwriteGlobalPreferences(t *testing.T) {
	root, data := setupFreshServer(t)
	profileMu.Lock()
	previousAttempts := profileAttempts
	profileAttempts = map[string]pinBudget{}
	profileMu.Unlock()
	accessMu.Lock()
	previousBudgets := accessBudgets
	accessBudgets = map[string]pinBudget{}
	accessMu.Unlock()
	t.Cleanup(func() {
		profileMu.Lock()
		profileAttempts = previousAttempts
		profileMu.Unlock()
		accessMu.Lock()
		accessBudgets = previousBudgets
		accessMu.Unlock()
	})

	initial := serverSettings{
		RootDir:         root,
		RootDirs:        []string{root},
		DataDir:         data,
		RefreshInterval: "168h",
		SetupCompleted:  true,
		SetupStatus:     "complete",
		Preferences:     map[string]string{"theme": "classic", "view": "grid"},
	}
	if err := saveServerSettings(initial); err != nil {
		t.Fatal(err)
	}
	setupRequired.Store(false)

	adult := createProfileForTest(t, "Adult Member", []string{"adult"})
	fc := familyCreate(t, nil)
	enableProfilesForTest(t)
	pc := profileLoginTest(t, adult.ID, nil)

	mux := http.NewServeMux()
	registerAppRoutes(mux)
	handler := setupGate(profileGate(accessGate(mux)))

	// 1) Signed-in default adult attempting to downgrade setup state is rejected at accessGate.
	settingsMu.RLock()
	downgrade := configuredSettings
	settingsMu.RUnlock()
	downgrade.SetupCompleted = false
	downgrade.SetupStatus = "pending"
	if w := profileTestCall(t, handler, "PUT", "/api/server-settings", downgrade, []*http.Cookie{pc}, nil); w.Code != 423 || !strings.Contains(w.Body.String(), `"setup"`) {
		t.Fatalf("adult setup downgrade via PUT /api/server-settings: got %d %s, want 423 requiring setup", w.Code, w.Body.String())
	}
	settingsMu.RLock()
	stillCompleted := configuredSettings.SetupCompleted
	stillStatus := configuredSettings.SetupStatus
	settingsMu.RUnlock()
	if !stillCompleted || stillStatus != "complete" {
		t.Fatalf("setup state was altered: completed=%v status=%q", stillCompleted, stillStatus)
	}

	// 2) Even reaching handleServerSettings directly under a non-Guardian profile preserves
	//    server-owned SetupCompleted/SetupStatus and shared global Preferences.
	tamper := downgrade
	tamper.Preferences = map[string]string{"theme": "neon", "view": "list"}
	direct := profileGate(http.HandlerFunc(handleServerSettings))
	if w := profileTestCall(t, direct, "PUT", "/api/server-settings", tamper, []*http.Cookie{pc}, nil); w.Code != 200 {
		t.Fatalf("direct PUT /api/server-settings: got %d %s", w.Code, w.Body.String())
	}
	settingsMu.RLock()
	after := configuredSettings
	settingsMu.RUnlock()
	if !after.SetupCompleted || after.SetupStatus != "complete" {
		t.Fatalf("handleServerSettings allowed setup downgrade: completed=%v status=%q", after.SetupCompleted, after.SetupStatus)
	}
	if after.Preferences["theme"] != "classic" || after.Preferences["view"] != "grid" {
		t.Fatalf("non-Guardian profile overwrote global preferences: %#v", after.Preferences)
	}

	// Setup cannot be reopened via /api/setup/restart because setup remains complete.
	if w := familyUnlock(t, "7392", []string{"setup", "settings", "admin"}, fc); w.Code != 200 {
		t.Fatalf("guardian unlock: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, handler, "POST", "/api/setup/restart", nil, []*http.Cookie{fc}, nil); w.Code != 409 {
		t.Fatalf("completed setup reopened: got %d %s, want 409", w.Code, w.Body.String())
	}

	// 3) When a Guardian PIN is configured and setup is pending, unauthenticated callers
	//    cannot overwrite or skip setup via POST /api/setup, while an approved Guardian can.
	setupRequired.Store(true)
	if w := profileTestCall(t, handler, "POST", "/api/setup?skip=1", nil, nil, nil); w.Code != 423 || !setupRequired.Load() {
		t.Fatalf("unauthenticated POST /api/setup?skip=1 with active Guardian PIN: got %d %s (required=%v)", w.Code, w.Body.String(), setupRequired.Load())
	}
	if w := profileTestCall(t, handler, "POST", "/api/setup", initial, nil, nil); w.Code != 423 || !setupRequired.Load() {
		t.Fatalf("unauthenticated POST /api/setup with active Guardian PIN: got %d %s (required=%v)", w.Code, w.Body.String(), setupRequired.Load())
	}
	if w := familyCall(t, handleSetup, "POST", "/api/setup?skip=1", nil, nil); w.Code != 423 || !setupRequired.Load() {
		t.Fatalf("direct unauthenticated handleSetup with active Guardian PIN: got %d %s", w.Code, w.Body.String())
	}
	if w := familyUnlock(t, "7392", []string{"admin", "setup", "sources", "storage", "refresh", "libraryManager"}, fc); w.Code != 200 {
		t.Fatalf("guardian setup unlock: %d %s", w.Code, w.Body.String())
	}
	if w := profileTestCall(t, handler, "POST", "/api/setup", initial, []*http.Cookie{fc}, nil); w.Code != 200 || setupRequired.Load() || !configuredSettings.SetupCompleted {
		t.Fatalf("authorized Guardian POST /api/setup failed: %d %s (required=%v)", w.Code, w.Body.String(), setupRequired.Load())
	}
}

func TestIssue249DisabledProfilesNoZombieLocksAndCleanTeardown(t *testing.T) {
	setupFreshServer(t)
	profileMu.Lock()
	profileAttempts = map[string]pinBudget{}
	profileMu.Unlock()
	accessMu.Lock()
	accessBudgets = map[string]pinBudget{}
	accessMu.Unlock()

	fc := familyCreate(t, map[string]accessRule{
		"theme":      {Mode: "pin"},
		"downloads":  {Mode: "disable"},
		"logs":       {Mode: "guardian"},
		"healthView": {Mode: "disable"},
		"sources":    {Mode: "guardian"},
	})
	enableProfilesForTest(t)
	setupRequired.Store(false)

	mux := http.NewServeMux()
	registerAppRoutes(mux)
	handler := setupGate(profileGate(accessGate(mux)))

	// Disable Family Profiles using a fresh single-use Guardian permit.
	token, _ := onePIN(t, fc, []string{"admin"}, false)
	disableRes := profileTestCall(t, handler, "POST", "/api/profiles", map[string]any{
		"operation": "configure",
		"enabled":   false,
	}, []*http.Cookie{fc}, map[string]string{"X-GameShelf-PIN": token})
	if disableRes.Code != 200 {
		t.Fatalf("disable profiles: %d %s", disableRes.Code, disableRes.Body.String())
	}

	// Teardown revokes all accessSessions and expires auth cookies.
	accessMu.Lock()
	remainingSessions := len(accessSessions)
	accessMu.Unlock()
	if remainingSessions != 0 {
		t.Fatalf("expected accessSessions cleared on disable, got %d", remainingSessions)
	}
	expired := map[string]bool{}
	for _, c := range disableRes.Result().Cookies() {
		if c.MaxAge < 0 {
			expired[c.Name] = true
		}
	}
	for _, name := range []string{"gameshelf-profile", "gameshelf-family", "gameshelf-once"} {
		if !expired[name] {
			t.Fatalf("expected cookie %s expired on disable", name)
		}
	}

	// GET /api/access exposes profilesEnabled=false and empty rules (no zombie locks).
	accRes := profileTestCall(t, handler, "GET", "/api/access", nil, nil, nil)
	if accRes.Code != 200 {
		t.Fatalf("GET /api/access: %d %s", accRes.Code, accRes.Body.String())
	}
	var accBody struct {
		ProfilesEnabled bool                  `json:"profilesEnabled"`
		Configured      bool                  `json:"configured"`
		Policy          accessPolicy          `json:"policy"`
		Guardians       []publicGuardianSummary `json:"guardians"`
	}
	if err := json.Unmarshal(accRes.Body.Bytes(), &accBody); err != nil {
		t.Fatal(err)
	}
	if accBody.ProfilesEnabled || !accBody.Configured || len(accBody.Policy.Rules) != 0 || len(accBody.Guardians) != 1 {
		t.Fatalf("unexpected disabled /api/access payload: %+v", accBody)
	}

	// Ordinary shared-shelf operations work without PIN or disable locks.
	for _, tc := range []struct {
		method, path string
		body         any
	}{
		{"GET", "/api/logs", nil},
		{"GET", "/api/health", nil},
		{"GET", "/api/library-backup?state=1&settings=1", nil},
		{"POST", "/api/settings-events", map[string]string{"theme": "dark"}},
	} {
		w := profileTestCall(t, handler, tc.method, tc.path, tc.body, nil, nil)
		if w.Code >= 400 {
			t.Fatalf("disabled profiles blocked ordinary %s %s: %d %s", tc.method, tc.path, w.Code, w.Body.String())
		}
	}

	// Library health is NOT restricted when profiles are disabled.
	if !libraryViewHealthAllowed(httptest.NewRequest("GET", "/api/libraries", nil)) {
		t.Fatal("expected libraryViewHealthAllowed=true while Family Profiles are disabled")
	}

	// Saved profile management and profile backup still require Guardian PIN.
	for _, tc := range []struct{ method, path string }{
		{"GET", "/api/profiles?manage=1"},
		{"GET", "/api/access?manage=1"},
		{"GET", "/api/library-backup?profiles=1"},
	} {
		w := profileTestCall(t, handler, tc.method, tc.path, nil, nil, nil)
		if w.Code != 423 {
			t.Fatalf("expected 423 for protected %s %s while disabled, got %d %s", tc.method, tc.path, w.Code, w.Body.String())
		}
	}
}

func TestIssue249ReEnableRequiresFreshGuardianPermitAndEstablishesSession(t *testing.T) {
	setupFreshServer(t)
	profileMu.Lock()
	profileAttempts = map[string]pinBudget{}
	profileMu.Unlock()
	accessMu.Lock()
	accessBudgets = map[string]pinBudget{}
	accessMu.Unlock()

	fc := familyCreate(t, nil)
	fc = secondGuardianForTest(t, fc)
	familyUnlockWithGuardian := func(pin, gid string, actions []string, remember bool, cookies []*http.Cookie) *httptest.ResponseRecorder {
		return profileTestCall(t, http.HandlerFunc(handleAccessUnlock), "POST", "/api/access/unlock", map[string]any{
			"pin":        pin,
			"guardianID": gid,
			"actions":    actions,
			"remember":   remember,
		}, cookies, nil)
	}
	// Link hidden Guardian 2 profile so hidden sole/second Guardians can always re-enable.
	if w := familyUnlockWithGuardian("7392", "guardian-1", []string{"admin"}, true, []*http.Cookie{fc}); w.Code != 200 {
		t.Fatalf("unlock g1: %d %s", w.Code, w.Body.String())
	}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "linkGuardian",
		"profile": familyProfile{
			Nickname:        "Hidden Sam",
			Roles:           []string{"administrator"},
			UsesGuardianPIN: true,
			GuardianID:      "guardian-2",
			Hidden:          true,
			AllLibraries:    true,
			AllGames:        true,
		},
	}, fc); w.Code != 200 {
		t.Fatalf("link hidden g2: %d %s", w.Code, w.Body.String())
	}
	setupRequired.Store(false)

	mux := http.NewServeMux()
	registerAppRoutes(mux)
	handler := setupGate(profileGate(accessGate(mux)))

	// Public /api/profiles exposes hidden Guardian in guardians summary (not in visible profiles list).
	pubRes := profileTestCall(t, handler, "GET", "/api/profiles", nil, nil, nil)
	if pubRes.Code != 200 {
		t.Fatalf("GET /api/profiles: %d %s", pubRes.Code, pubRes.Body.String())
	}
	var pubData struct {
		Guardians []publicGuardianSummary `json:"guardians"`
		Profiles  []map[string]any        `json:"profiles"`
	}
	if err := json.Unmarshal(pubRes.Body.Bytes(), &pubData); err != nil {
		t.Fatal(err)
	}
	if len(pubData.Guardians) != 2 || len(pubData.Profiles) != 0 {
		t.Fatalf("expected 2 guardians (including hidden) and 0 public profiles: %+v", pubData)
	}

	// Remembered grant must NOT satisfy re-enablement.
	remRes := familyUnlockWithGuardian("8642", "guardian-2", []string{"admin"}, true, nil)
	if remRes.Code != 200 {
		t.Fatalf("remembered unlock g2: %d %s", remRes.Code, remRes.Body.String())
	}
	remCookie := remRes.Result().Cookies()[0]
	if w := profileTestCall(t, handler, "POST", "/api/profiles", map[string]any{"operation": "configure", "enabled": true}, []*http.Cookie{remCookie}, nil); w.Code != 423 {
		t.Fatalf("remembered grant re-enabled profiles: got %d %s, want 423", w.Code, w.Body.String())
	}

	// Fresh single-use permit bound to guardian-2 atomically enables profiles, bumps epoch, signs in guardian-2, and issues admin lease.
	freshRes := familyUnlockWithGuardian("8642", "guardian-2", []string{"admin"}, false, []*http.Cookie{remCookie})
	if freshRes.Code != 200 {
		t.Fatalf("fresh unlock g2: %d %s", freshRes.Code, freshRes.Body.String())
	}
	var freshBody struct {
		Token      string `json:"token"`
		GuardianID string `json:"guardianID"`
	}
	json.Unmarshal(freshRes.Body.Bytes(), &freshBody)
	if freshBody.Token == "" || freshBody.GuardianID != "guardian-2" {
		t.Fatalf("unexpected fresh unlock reply: %+v", freshBody)
	}

	enableRes := profileTestCall(t, handler, "POST", "/api/profiles", map[string]any{"operation": "configure", "enabled": true}, []*http.Cookie{remCookie}, map[string]string{"X-GameShelf-PIN": freshBody.Token})
	if enableRes.Code != 200 {
		t.Fatalf("re-enable profiles: %d %s", enableRes.Code, enableRes.Body.String())
	}
	var enableBody struct {
		Enabled    bool          `json:"enabled"`
		GuardianID string        `json:"guardianID"`
		Lease      string        `json:"lease"`
		Profile    familyProfile `json:"profile"`
	}
	json.Unmarshal(enableRes.Body.Bytes(), &enableBody)
	if !enableBody.Enabled || enableBody.GuardianID != "guardian-2" || enableBody.Lease == "" || enableBody.Profile.Nickname != "Hidden Sam" {
		t.Fatalf("unexpected re-enable payload: %+v", enableBody)
	}
	var profileSessCookie *http.Cookie
	for _, c := range enableRes.Result().Cookies() {
		if c.Name == "gameshelf-profile" && c.Value != "" {
			profileSessCookie = c
		}
	}
	if profileSessCookie == nil {
		t.Fatal("expected gameshelf-profile session cookie on re-enable")
	}

	// Authorizing Guardian is immediately signed in and needsProfile is false.
	afterRes := profileTestCall(t, handler, "GET", "/api/profiles", nil, []*http.Cookie{profileSessCookie}, nil)
	var afterData struct {
		Enabled      bool           `json:"enabled"`
		NeedsProfile bool           `json:"needsProfile"`
		Active       *familyProfile `json:"active"`
	}
	json.Unmarshal(afterRes.Body.Bytes(), &afterData)
	if !afterData.Enabled || afterData.NeedsProfile || afterData.Active == nil || afterData.Active.Nickname != "Hidden Sam" {
		t.Fatalf("authorizing Guardian not signed in after re-enable: %+v", afterData)
	}
}

func TestIssue249MultiGuardianExplicitSelectorAndCrossGuardianAuth(t *testing.T) {
	setupFreshServer(t)
	profileMu.Lock()
	profileAttempts = map[string]pinBudget{}
	profileMu.Unlock()
	accessMu.Lock()
	accessBudgets = map[string]pinBudget{}
	accessMu.Unlock()

	fc := familyCreate(t, nil)
	fc = secondGuardianForTest(t, fc)
	if w := profileTestCall(t, http.HandlerFunc(handleAccessUnlock), "POST", "/api/access/unlock", map[string]any{
		"pin": "7392", "guardianID": "guardian-1", "actions": []string{"admin"}, "remember": true,
	}, []*http.Cookie{fc}, nil); w.Code != 200 {
		t.Fatalf("unlock g1: %d %s", w.Code, w.Body.String())
	}
	g1Res := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "linkGuardian",
		"profile":   familyProfile{Nickname: "Pat", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-1", AllLibraries: true, AllGames: true},
	}, fc)
	if g1Res.Code != 200 {
		t.Fatalf("link g1: %d %s", g1Res.Code, g1Res.Body.String())
	}
	var g1Saved struct{ Profile familyProfile }
	json.Unmarshal(g1Res.Body.Bytes(), &g1Saved)
	enableProfilesForTest(t)
	setupRequired.Store(false)

	// Sign in as Guardian 1 (Pat), simulating Switch Profile where Pat's cookie stays attached.
	loginRes := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": g1Saved.Profile.ID, "pin": "7392"}, nil)
	if loginRes.Code != 200 {
		t.Fatalf("login g1: %d %s", loginRes.Code, loginRes.Body.String())
	}
	patCookie := cookieNamed(t, loginRes, "gameshelf-profile")

	mux := http.NewServeMux()
	registerAppRoutes(mux)
	handler := setupGate(profileGate(accessGate(mux)))

	// Omitting guardianID with 2 Guardians configured returns 400 guardian_required.
	noSlot := profileTestCall(t, handler, "POST", "/api/access/unlock", map[string]any{
		"pin": "8642", "actions": []string{"admin"}, "remember": false,
	}, []*http.Cookie{patCookie}, nil)
	if noSlot.Code != 400 || !strings.Contains(noSlot.Body.String(), "guardian_required") {
		t.Fatalf("expected 400 guardian_required without guardianID, got %d %s", noSlot.Code, noSlot.Body.String())
	}

	// Guardian 2 explicitly authorizes Family Controls even while Guardian 1's cookie is attached.
	g2Unlock := profileTestCall(t, handler, "POST", "/api/access/unlock", map[string]any{
		"pin": "8642", "guardianID": "guardian-2", "actions": []string{"admin"}, "remember": false,
	}, []*http.Cookie{patCookie}, nil)
	if g2Unlock.Code != 200 {
		t.Fatalf("Guardian 2 unlock while Guardian 1 signed in failed: %d %s", g2Unlock.Code, g2Unlock.Body.String())
	}
	var g2Reply struct {
		Token      string `json:"token"`
		GuardianID string `json:"guardianID"`
	}
	json.Unmarshal(g2Unlock.Body.Bytes(), &g2Reply)
	if g2Reply.GuardianID != "guardian-2" || g2Reply.Token == "" {
		t.Fatalf("unexpected Guardian 2 unlock reply: %+v", g2Reply)
	}
	var famCookie *http.Cookie
	for _, c := range g2Unlock.Result().Cookies() {
		if c.Name == "gameshelf-family" {
			famCookie = c
		}
	}

	// Enter admin menu and fetch /api/profiles?manage=1 with Guardian 1's profile cookie + Guardian 2's family session.
	enterRes := profileTestCall(t, handler, "POST", "/api/access/enter", map[string]string{"action": "admin"}, []*http.Cookie{patCookie, famCookie}, map[string]string{"X-GameShelf-PIN": g2Reply.Token})
	if enterRes.Code != 200 {
		t.Fatalf("Guardian 2 enter admin failed while Guardian 1 signed in: %d %s", enterRes.Code, enterRes.Body.String())
	}
	var leaseReply struct{ Lease string }
	json.Unmarshal(enterRes.Body.Bytes(), &leaseReply)
	manageRes := profileTestCall(t, handler, "GET", "/api/profiles?manage=1", nil, []*http.Cookie{patCookie, famCookie}, map[string]string{"X-GameShelf-Menu": leaseReply.Lease})
	if manageRes.Code != 200 {
		t.Fatalf("Guardian 2 manage profiles failed while Guardian 1 signed in: %d %s", manageRes.Code, manageRes.Body.String())
	}
}

func TestIssue249AdultSamePINNoEscalationAndGuardianManagedRoleInvariants(t *testing.T) {
	setupFreshServer(t)
	profileMu.Lock()
	profileAttempts = map[string]pinBudget{}
	profileMu.Unlock()
	accessMu.Lock()
	accessBudgets = map[string]pinBudget{}
	accessMu.Unlock()

	// Create Adult profile with personal PIN 7392 (same PIN as Guardian 1!) and a second Adult with PIN 1111.
	reqPIN := true
	adultSameRes := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation":  "profile",
		"profile":    familyProfile{Nickname: "Adult Same", Roles: []string{"adult"}, PINRequired: &reqPIN, AllLibraries: true, AllGames: true},
		"pin":        "7392",
		"confirmPIN": "7392",
	}, nil)
	if adultSameRes.Code != 200 {
		t.Fatalf("create adultSame: %d %s", adultSameRes.Code, adultSameRes.Body.String())
	}
	var adultSame struct{ Profile familyProfile }
	json.Unmarshal(adultSameRes.Body.Bytes(), &adultSame)

	adultDiffRes := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation":  "profile",
		"profile":    familyProfile{Nickname: "Adult Diff", Roles: []string{"adult"}, PINRequired: &reqPIN, AllLibraries: true, AllGames: true},
		"pin":        "1111",
		"confirmPIN": "1111",
	}, nil)
	if adultDiffRes.Code != 200 {
		t.Fatalf("create adultDiff: %d %s", adultDiffRes.Code, adultDiffRes.Body.String())
	}
	var adultDiff struct{ Profile familyProfile }
	json.Unmarshal(adultDiffRes.Body.Bytes(), &adultDiff)

	fc := familyCreate(t, map[string]accessRule{"theme": {Mode: "pin"}})
	enableProfilesForTest(t)
	setupRequired.Store(false)

	mux := http.NewServeMux()
	registerAppRoutes(mux)
	handler := setupGate(profileGate(accessGate(mux)))

	// 1) Adult with same PIN as Guardian unlocking personal action ("theme") gets a personal session, NEVER Guardian elevation.
	loginSame := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": adultSame.Profile.ID, "pin": "7392"}, nil)
	if loginSame.Code != 200 {
		t.Fatalf("login adultSame: %d %s", loginSame.Code, loginSame.Body.String())
	}
	sameCookie := cookieNamed(t, loginSame, "gameshelf-profile")
	unlockPersonal := profileTestCall(t, handler, "POST", "/api/access/unlock", map[string]any{
		"pin": "7392", "actions": []string{"theme"}, "remember": true,
	}, []*http.Cookie{sameCookie}, nil)
	if unlockPersonal.Code != 200 {
		t.Fatalf("adult personal theme unlock: %d %s", unlockPersonal.Code, unlockPersonal.Body.String())
	}
	var famCookie *http.Cookie
	for _, c := range unlockPersonal.Result().Cookies() {
		if c.Name == "gameshelf-family" {
			famCookie = c
		}
	}
	accessMu.Lock()
	sessGuardian := accessSessions[famCookie.Value].GuardianID
	accessMu.Unlock()
	if sessGuardian != "user:"+adultSame.Profile.ID {
		t.Fatalf("Adult same-PIN escalated to Guardian session %q", sessGuardian)
	}
	if w := profileTestCall(t, handler, "GET", "/api/profiles?manage=1", nil, []*http.Cookie{sameCookie, famCookie}, nil); w.Code != 423 {
		t.Fatalf("Adult personal session reached manage profiles: %d %s", w.Code, w.Body.String())
	}

	// 2) Adult personal PIN (1111) can NEVER authorize Guardian-managed actions (admin, sources, logs, healthView, etc.).
	loginDiff := familyCall(t, handleProfileLogin, "POST", "/api/profiles/login", map[string]string{"id": adultDiff.Profile.ID, "pin": "1111"}, nil)
	diffCookie := cookieNamed(t, loginDiff, "gameshelf-profile")
	for _, action := range []string{"admin", "sources", "logs", "healthView", "libraryManager", "setup"} {
		accessMu.Lock()
		accessBudgets = map[string]pinBudget{}
		accessMu.Unlock()
		w := profileTestCall(t, handler, "POST", "/api/access/unlock", map[string]any{
			"pin": "1111", "actions": []string{action}, "remember": false,
		}, []*http.Cookie{diffCookie}, nil)
		if w.Code != 401 {
			t.Fatalf("Adult personal PIN authorized Guardian-managed %s: got %d %s", action, w.Code, w.Body.String())
		}
	}
	accessMu.Lock()
	accessBudgets = map[string]pinBudget{}
	accessMu.Unlock()

	// 3) Role saves and migration clamp all Guardian-managed actions on non-Guardian roles to guardian/disable.
	if w := familyUnlock(t, "7392", []string{"admin"}, fc); w.Code != 200 {
		t.Fatalf("guardian unlock: %d %s", w.Code, w.Body.String())
	}
	weakRules := map[string]accessRule{
		"admin":          {Mode: "allow"},
		"libraryManager": {Mode: "pin"},
		"sources":        {Mode: "allow"},
		"storage":        {Mode: "pin"},
		"refresh":        {Mode: "allow"},
		"health":         {Mode: "pin"},
		"healthView":     {Mode: "allow"},
		"logging":        {Mode: "pin"},
		"logs":           {Mode: "allow"},
		"setup":          {Mode: "pin"},
		"export":         {Mode: "allow"},
		"restore":        {Mode: "pin"},
		"wipe":           {Mode: "disable"},
		"theme":          {Mode: "allow"},
	}
	roleRes := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{
		"operation": "role",
		"role":      familyRole{ID: "adult", Name: "Adult", Template: "adult", Rules: weakRules},
	}, fc)
	if roleRes.Code != 200 {
		t.Fatalf("save adult role: %d %s", roleRes.Code, roleRes.Body.String())
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	savedAdult := db.Roles["adult"]
	profileMu.Unlock()
	for _, action := range guardianManagedActions {
		if _, ok := accessActions[action]; !ok {
			continue
		}
		got := savedAdult.Rules[action].Mode
		if got != "guardian" {
			t.Fatalf("expected Guardian-managed action %s clamped to guardian on Adult role, got %q", action, got)
		}
	}
	if savedAdult.Rules["theme"].Mode != "allow" {
		t.Fatalf("expected non-Guardian-managed theme to remain allow, got %q", savedAdult.Rules["theme"].Mode)
	}
}
