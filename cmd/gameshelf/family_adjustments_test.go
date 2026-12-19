package main

import (
	"reflect"
	"testing"
)

func TestGroupMigrationNeverRecreatesDefaultGroupsAndPreservesRoles(t *testing.T) {
	db := defaultProfileDB()
	if len(db.Groups) != 0 || db.GroupDefaultsVersion != groupMigrationVersion {
		t.Fatalf("new profile DB should not create default groups: groups=%v version=%d", db.Groups, db.GroupDefaultsVersion)
	}
	db.GroupDefaultsVersion = 0
	db.Groups = map[string]familyGroup{
		"club": {
			ID:    "club",
			Name:  "Club",
			Roles: []string{"child"},
			Rules: map[string]accessRule{"downloads": {Mode: "disable", Hidden: true}},
		},
	}
	if err := prepareProfileDB(db); err != nil {
		t.Fatal(err)
	}
	if len(db.Groups) != 0 || db.GroupDefaultsVersion != groupMigrationVersion {
		t.Fatalf("migration left groups or wrong version: groups=%v version=%d", db.Groups, db.GroupDefaultsVersion)
	}
	for _, id := range []string{"g-guardians", "g-adults", "g-children"} {
		if _, exists := db.Groups[id]; exists {
			t.Fatalf("default group %s was recreated", id)
		}
	}
	migrated, ok := db.Roles["r-group-club"]
	if !ok || migrated.Name != "Club" || migrated.Rules["downloads"].Mode != "disable" || !migrated.Rules["downloads"].Hidden {
		t.Fatalf("unused custom group rules were not preserved as reusable role: %+v", db.Roles)
	}
	// Reloading / re-running migration must remain idempotent and keep saved custom role edits.
	migrated.Name = "Household Club"
	db.Roles[migrated.ID] = migrated
	if err := prepareProfileDB(db); err != nil {
		t.Fatal(err)
	}
	if db.Roles[migrated.ID].Name != "Household Club" || len(db.Groups) != 0 {
		t.Fatalf("repeated migration mutated saved custom role or recreated groups: %+v", db)
	}
}

func TestGuardianMembershipOnlyChangesThroughGuardianWorkflow(t *testing.T) {
	setupFreshServer(t)
	c := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, c)
	p := familyProfile{Nickname: "Pat", Roles: []string{"administrator"}, UsesGuardianPIN: true, GuardianID: "guardian-1", AllLibraries: true, AllGames: true}
	for _, operation := range []string{"profile", "linkGuardian"} {
		w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": operation, "profile": p}, c)
		want := 200
		if operation == "profile" {
			want = 400
		}
		if w.Code != want {
			t.Fatal(operation, w.Code, w.Body.String())
		}
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	for _, item := range db.Profiles {
		p = item
	}
	profileMu.Unlock()
	if len(p.Groups) != 0 || p.InheritLibraries || !reflect.DeepEqual(p.Roles, []string{"administrator"}) || !profileRequiresPIN(p) {
		t.Fatal("Guardian access was not fixed", p)
	}
	plain := p
	plain.UsesGuardianPIN = false
	plain.GuardianID = ""
	plain.Roles = []string{"child"}
	plain.Groups = nil
	required := false
	plain.PINRequired = &required
	for _, operation := range []string{"profile", "unlinkGuardian"} {
		w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": operation, "profile": plain}, c)
		want := 200
		if operation == "profile" {
			want = 400
		}
		if w.Code != want {
			t.Fatal(operation, w.Code, w.Body.String())
		}
	}
	if !guardianAvailable() {
		t.Fatal("unlink removed the private Guardian credential")
	}
	plain.Roles = []string{"administrator"}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "profile", "profile": plain}, c); w.Code != 400 {
		t.Fatal("ordinary editor assigned Guardian role", w.Code)
	}
}

func TestGuardianPermissionsAndRoleImmutableWhileGroupWritesRejected(t *testing.T) {
	setupFreshServer(t)
	role := defaultProfileDB().Roles["administrator"]
	role.Name = "Shelf Guardians"
	role.Rules["settings"] = accessRule{Mode: "disable"}
	w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "role", "role": role}, nil)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	saved := db.Roles["administrator"]
	profileMu.Unlock()
	if saved.Name != role.Name || saved.Rules["settings"].Mode != "allow" {
		t.Fatal("Guardian permissions changed", saved)
	}
	for _, body := range []map[string]any{
		{"operation": "group", "group": familyGroup{Name: "Custom", Roles: []string{"child"}}},
		{"operation": "resetGroup", "group": familyGroup{ID: "g-adults"}},
		{"operation": "deleteGroup", "group": familyGroup{ID: "g-adults"}},
	} {
		if w := familyCall(t, handleProfiles, "POST", "/api/profiles", body, nil); w.Code != 400 {
			t.Fatalf("group operation %v was not rejected: %d %s", body["operation"], w.Code, w.Body.String())
		}
	}
}

func TestRoleResetPreservesAssignmentsAndAdminProfileRequiresConsent(t *testing.T) {
	setupFreshServer(t)
	p := createProfileForTest(t, "Jamie", []string{"adult"})
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	role := db.Roles["adult"]
	profileMu.Unlock()
	role.Name = "Edited Adult"
	role.Rules["downloads"] = accessRule{Mode: "disable"}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "role", "role": role}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "resetRole", "role": familyRole{ID: "adult"}}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	saved, member := db.Roles["adult"], db.Profiles[p.ID]
	profileMu.Unlock()
	if saved.Name != "Adult" || saved.Rules["downloads"].Mode != "allow" || !containsProfileID(member.Roles, "adult") {
		t.Fatal("reset lost defaults or profile role assignment", saved, member)
	}
	// An unprotected profile with an administrative custom role requires explicit acknowledgment.
	custom := familyRole{ID: "r-admin-helper", Name: "Helper", Template: "child", Rules: defaultProfileDB().Roles["child"].Rules}
	custom.Rules["covers"] = accessRule{Mode: "allow"}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "role", "role": custom}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	required := false
	openProfile := familyProfile{Nickname: "Open Helper", Roles: []string{custom.ID}, PINRequired: &required, AllLibraries: true, AllGames: true}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "profile", "profile": openProfile}, nil); w.Code != 400 {
		t.Fatal("administrative profile without PIN skipped confirmation", w.Code)
	}
}
