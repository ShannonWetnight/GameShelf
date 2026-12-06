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
