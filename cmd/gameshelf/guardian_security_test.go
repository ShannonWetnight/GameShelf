package main

import (
	"encoding/json"
	"net/http"
	"reflect"
	"testing"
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

func TestGroupCustomPermissionsPersistAndEnforce(t *testing.T) {
	setupFreshServer(t)
	p := createProfileForTest(t, "Group member", []string{"child"})
	rules := defaultProfileDB().Roles["child"].Rules
	rules["downloads"] = accessRule{Mode: "disable", Hidden: true}
	rules["theme"] = accessRule{Mode: "allow", Level: "advanced"}
	group := familyGroup{ID: "club", Name: "Club", Roles: []string{"adult"}, Rules: rules}
	w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "group", "group": group, "members": []string{p.ID}}, nil)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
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
	data, err := encodeProfilesBackup("")
	if err != nil {
		t.Fatal(err)
	}
	restored, err := decodeProfilesBackup(data, "")
	if err != nil || restored.Groups["club"].Rules["downloads"].Mode != "disable" {
		t.Fatal("custom rules lost in backup", err)
	}
	// A separately assigned grant still combines using the existing union model.
	profileMu.Lock()
	defer profileMu.Unlock()
	db, _ = readProfileDBLocked()
	p = db.Profiles[p.ID]
	p.Roles = []string{"adult"}
	p.AllowMultipleRoles = true
	if mergedProfileRules(db, p)["downloads"].Mode != "allow" {
		t.Fatal("separate role grant was lost")
	}
}

func TestGroupCustomPermissionsValidateAndRequireAcknowledgement(t *testing.T) {
	setupFreshServer(t)
	rules := defaultProfileDB().Roles["child"].Rules
	rules["settings"] = accessRule{Mode: "allow"}
	rules["wipe"] = accessRule{Mode: "allow"}
	group := familyGroup{ID: "custom", Name: "Custom", Roles: []string{"child"}, Rules: rules}
	body := map[string]any{"operation": "group", "group": group}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", body, nil); w.Code != 400 {
		t.Fatal("custom administrative grant accepted without acknowledgment", w.Code)
	}
	body["acknowledgeAdmin"] = true
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", body, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	wipe := db.Groups[group.ID].Rules["wipe"].Mode
	profileMu.Unlock()
	if wipe != "guardian" {
		t.Fatal("custom group bypassed Wipe protection")
	}
	for _, rule := range []accessRule{{Mode: "unknown"}, {Mode: "allow", Level: "unknown"}} {
		group.Rules["settings"] = rule
		body["group"] = group
		if w := familyCall(t, handleProfiles, "POST", "/api/profiles", body, nil); w.Code != 400 {
			t.Fatal("invalid custom rule accepted", w.Code)
		}
	}
}

func TestPartialGroupRulesInheritOmittedPermissions(t *testing.T) {
	db := defaultProfileDB()
	db.Groups["limited"] = familyGroup{ID: "limited", Name: "Limited", Roles: []string{"child"}, Rules: map[string]accessRule{"downloads": {Mode: "disable"}}}
	rules := mergedProfileRules(db, familyProfile{Groups: []string{"limited"}})
	if rules["settings"].Mode != "disable" || rules["admin"].Mode != "disable" || rules["downloads"].Mode != "disable" {
		t.Fatal("partial rules granted omitted permissions", rules)
	}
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
	if restored.Groups[group.ID].Rules["wipe"].Mode != "guardian" {
		t.Fatal("loaded custom Wipe rule not normalized")
	}
	if mergedProfileRules(restored, familyProfile{Groups: []string{"limited"}})["settings"].Mode != "disable" {
		t.Fatal("backup lost inherited restrictions")
	}
	invalid := cloneProfileDB(restored)
	invalid.Groups["limited"].Rules["unknown-action"] = accessRule{Mode: "allow"}
	if validateProfileDB(invalid) == nil {
		t.Fatal("unknown group action accepted")
	}
	guardians := db.Groups["g-guardians"]
	guardians.Rules = map[string]accessRule{"settings": {Mode: "disable"}}
	db.Groups[guardians.ID] = guardians
	if validateProfileDB(db) == nil {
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
	familyUnlock(t, "7392", []string{"admin"}, c)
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
	familyUnlock(t, "9513", []string{"admin"}, fc)
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "profile", "profile": familyProfile{ID: bob.ID, Nickname: "Bob Managed", Roles: []string{"child"}, AllLibraries: true, AllGames: true}, "pin": "5555", "confirmPIN": "5555"}, fc); w.Code != 200 {
		t.Fatalf("Guardian admin update failed: %d %s", w.Code, w.Body.String())
	}
	if !pinWorks(bob.ID, "5555") {
		t.Fatal("Guardian admin PIN reset did not persist")
	}
}
