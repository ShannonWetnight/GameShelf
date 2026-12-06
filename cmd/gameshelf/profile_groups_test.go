package main

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"os"
	"reflect"
	"sort"
	"strings"
	"testing"
)

func TestPersonalApprovalCannotBecomeGuardianApproval(t *testing.T) {
	setupFreshServer(t)
	p := createProfileForTest(t, "Personal", []string{"child"})
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	copy := cloneProfileDB(db)
	role := copy.Roles["child"]
	role.Rules["theme"] = accessRule{Mode: "pin"}
	role.Rules["downloads"] = accessRule{Mode: "guardian"}
	copy.Roles[role.ID] = role
	copy.Enabled = true
	err := saveProfileDBLocked(copy, true)
	profileMu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	c := familyCreate(t, nil)
	setupRequired.Store(false)
	pc := profileLoginTest(t, p.ID, nil)
	unlock := profileGate(http.HandlerFunc(handleAccessUnlock))
	w := profileTestCall(t, unlock, "POST", "/api/access/unlock", map[string]any{"pin": "2468", "actions": []string{"theme"}, "remember": true}, []*http.Cookie{c, pc}, nil)
	if w.Code != 200 {
		t.Fatal("personal PIN rejected", w.Code, w.Body.String())
	}
	gate := profileGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if checkAccess(w, r, []string{"theme"}) {
			w.WriteHeader(204)
		}
	}))
	if w := profileTestCall(t, gate, "GET", "/api/settings-events", nil, []*http.Cookie{c, pc}, nil); w.Code != 204 {
		t.Fatal("personal approval unavailable", w.Code)
	}
	for _, action := range []string{"downloads", "wipe", "admin"} {
		w := profileTestCall(t, unlock, "POST", "/api/access/unlock", map[string]any{"pin": "2468", "actions": []string{action}}, []*http.Cookie{c, pc}, nil)
		if w.Code != 401 {
			t.Fatal("personal PIN authorized Guardian action", action, w.Code, w.Body.String())
		}
	}
	w = profileTestCall(t, unlock, "POST", "/api/access/unlock", map[string]any{"pin": "7392", "actions": []string{"downloads"}, "remember": true}, []*http.Cookie{c, pc}, nil)
	if w.Code != 200 {
		t.Fatal("Guardian could not approve", w.Code, w.Body.String())
	}
}

func TestMultiRoleAssignmentsBackupRoundTripAndStarterRoles(t *testing.T) {
	setupFreshServer(t)
	p := createProfileForTest(t, "MultiRole", []string{"adult", "child"})
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	p = db.Profiles[p.ID]
	rules := mergedProfileRules(db, p)
	profileMu.Unlock()
	if !p.AllowMultipleRoles || !reflect.DeepEqual(p.Roles, []string{"adult", "child"}) || len(p.Groups) != 0 || rules["settings"].Mode != "allow" || rules["wipe"].Mode != "guardian" {
		t.Fatal("multi-role grants missing", p, rules)
	}
	data, err := encodeProfilesBackup("")
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(data), `"groups"`) || strings.Contains(string(data), `"inheritLibraries"`) {
		t.Fatalf("new backup serialized legacy group fields: %s", string(data))
	}
	restored, err := decodeProfilesBackup(data, "")
	if err != nil || !reflect.DeepEqual(restored.Profiles[p.ID].Roles, []string{"adult", "child"}) || !restored.Profiles[p.ID].AllowMultipleRoles {
		t.Fatal("multi-role profile lost in backup", err)
	}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "deleteRole", "role": familyRole{ID: "adult"}}, nil); w.Code != 409 {
		t.Fatal("built-in role removed", w.Code)
	}
	w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "resetRole", "role": familyRole{ID: "adult"}}, nil)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
}

func legacyEffectiveRulesOracle(db *profileDatabase, p familyProfile) map[string]accessRule {
	norm := func(id string) string {
		if id == "elevated" {
			return "adult"
		}
		return id
	}
	fold := func(bundles []map[string]accessRule) map[string]accessRule {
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
		return result
	}
	bundles := []map[string]accessRule{}
	for _, id := range p.Roles {
		bundles = append(bundles, db.Roles[norm(id)].Rules)
	}
	for _, id := range p.Groups {
		group := db.Groups[id]
		if len(group.Rules) != 0 {
			roleBundles := []map[string]accessRule{}
			for _, rid := range group.Roles {
				roleBundles = append(roleBundles, db.Roles[norm(rid)].Rules)
			}
			rules := fold(roleBundles)
			wipe := rules["wipe"]
			wipe.Mode = "guardian"
			rules["wipe"] = wipe
			for action, rule := range group.Rules {
				if action == "wipe" {
					rule.Mode = "guardian"
				}
				rules[action] = rule
			}
			// The legacy read migration always inserted a Wipe rule for custom
			// groups, using zero presentation fields when Wipe was omitted.
			groupWipe := group.Rules["wipe"]
			groupWipe.Mode = "guardian"
			rules["wipe"] = groupWipe
			bundles = append(bundles, rules)
		} else {
			for _, rid := range group.Roles {
				bundles = append(bundles, db.Roles[norm(rid)].Rules)
			}
		}
	}
	result := fold(bundles)
	if p.UsesGuardianPIN {
		for action := range result {
			result[action] = accessRule{Mode: "allow"}
			if action == "admin" || action == "libraryManager" {
				result[action] = accessRule{Mode: "allow", Level: "basic"}
			}
		}
	}
	wipe := result["wipe"]
	wipe.Mode = "guardian"
	result["wipe"] = wipe
	return result
}

func legacyAllowsLibraryOracle(db *profileDatabase, p familyProfile, lib string) bool {
	if !p.InheritLibraries || p.UsesGuardianPIN {
		return p.AllLibraries || containsProfileID(p.Libraries, lib)
	}
	all := false
	granted := map[string]bool{}
	for _, id := range p.Groups {
		g, ok := db.Groups[id]
		if !ok {
			continue
		}
		if g.LibraryPolicy == "all" {
			all = true
		} else if g.LibraryPolicy == "selected" {
			for _, l := range g.Libraries {
				granted[l] = true
			}
		}
	}
	if all {
		return p.AllLibraries || containsProfileID(p.Libraries, lib)
	}
	return granted[lib] && (p.AllLibraries || containsProfileID(p.Libraries, lib))
}

func sealLegacyBackupForTest(t *testing.T, db *profileDatabase, pass string) []byte {
	t.Helper()
	raw, err := json.Marshal(db)
	if err != nil {
		t.Fatal(err)
	}
	if pass == "" {
		out, err := json.Marshal(protectedProfiles{Version: 2, Plain: db})
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	salt := make([]byte, 16)
	rand.Read(salt)
	aead, err := profileBackupAEAD(pass, salt)
	if err != nil {
		t.Fatal(err)
	}
	nonce := make([]byte, aead.NonceSize())
	rand.Read(nonce)
	sealed := aead.Seal(nil, nonce, raw, []byte("GameShelf Family Profiles v1"))
	out, err := json.Marshal(protectedProfiles{
		Version: 1,
		Salt:    base64.StdEncoding.EncodeToString(salt),
		Nonce:   base64.StdEncoding.EncodeToString(nonce),
		Data:    base64.StdEncoding.EncodeToString(sealed),
	})
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func TestLegacyGroupMigrationEquivalence(t *testing.T) {
	setupFreshServer(t)
	buildLegacy := func() *profileDatabase {
		db := defaultProfileDB()
		db.GroupDefaultsVersion = 1
		db.SelectionVersion = 1
		db.Roles["elevated"] = familyRole{ID: "elevated", Name: "Elevated", Rules: defaultProfileDB().Roles["adult"].Rules}
		// Distinct roles to verify mode, hidden, and first-winning Level/order.
		rFirst := familyRole{ID: "r-first", Name: "First", Template: "child", Rules: defaultProfileDB().Roles["child"].Rules}
		rFirst.Rules["theme"] = accessRule{Mode: "pin", Hidden: true, Level: "basic"}
		rFirst.Rules["downloads"] = accessRule{Mode: "allow", Hidden: true, Level: "advanced"}
		rFirst.Rules["wipe"] = accessRule{Mode: "guardian", Hidden: true, Level: "basic"}
		rSecond := familyRole{ID: "r-second", Name: "Second", Template: "child", Rules: defaultProfileDB().Roles["child"].Rules}
		rSecond.Rules["theme"] = accessRule{Mode: "pin", Hidden: false, Level: "advanced"}
		rSecond.Rules["downloads"] = accessRule{Mode: "allow", Hidden: false, Level: "basic"}
		rSecond.Rules["wipe"] = accessRule{Mode: "guardian", Hidden: false, Level: "advanced"}
		// Pre-existing role that collides in BOTH ID and Name with custom group "club".
		rCollide := familyRole{ID: "r-group-club", Name: "Club", Template: "child", Rules: defaultProfileDB().Roles["child"].Rules}
		db.Roles[rFirst.ID] = rFirst
		db.Roles[rSecond.ID] = rSecond
		db.Roles[rCollide.ID] = rCollide

		db.Groups = map[string]familyGroup{
			"g-guardians": {ID: "g-guardians", Name: "Guardians", Roles: []string{"administrator"}},
			"g-adults":    {ID: "g-adults", Name: "Adults", Roles: []string{"adult"}, LibraryPolicy: "all"},
			"g-children":  {ID: "g-children", Name: "Children", Roles: []string{"child"}, LibraryPolicy: "selected", Libraries: []string{"lib-a", "lib-b"}},
			// Partial custom group colliding with existing role ID/name.
			"club": {
				ID:            "club",
				Name:          "Club",
				Color:         "#44aa99",
				Roles:         []string{"r-first", "child"},
				LibraryPolicy: "selected",
				Libraries:     []string{"lib-b", "lib-c"},
				Rules: map[string]accessRule{
					"downloads": {Mode: "disable", Hidden: true},
					"wipe":      {Mode: "allow", Hidden: true, Level: "basic"},
				},
			},
			// Unused custom group whose rules must be preserved as a reusable role.
			"g-unused-custom": {
				ID:    "g-unused-custom",
				Name:  "Night Owls",
				Color: "#7755cc",
				Roles: []string{"child"},
				Rules: map[string]accessRule{
					"playlistAdd": {Mode: "pin", Hidden: false, Level: "advanced"},
				},
			},
			// Non-custom multi-role group with legacy elevated role and order sensitivity.
			"g-multi": {
				ID:            "g-multi",
				Name:          "Multi",
				Roles:         []string{"r-second", "elevated", "r-first"},
				LibraryPolicy: "selected",
				Libraries:     []string{"lib-c"},
			},
			// Group with no library grants.
			"g-nogrants": {
				ID:    "g-nogrants",
				Name:  "No Grants",
				Roles: []string{"child"},
			},
			"g-omitted-wipe": {
				ID: "g-omitted-wipe", Name: "Omitted Wipe", Roles: []string{"r-first"},
				Rules: map[string]accessRule{"theme": {Mode: "pin"}},
			},
		}

		noPIN := false
		yesPIN := true
		// 1. Direct + custom group + non-custom group + multi-role + selected library cap.
		db.Profiles["p-combo"] = familyProfile{
			ID: "p-combo", Nickname: "Combo", PINRequired: &noPIN, UnprotectedAdmin: true,
			Roles: []string{"r-first"}, Groups: []string{"club", "g-multi"}, AllowMultipleRoles: true,
			InheritLibraries: true, AllLibraries: false, Libraries: []string{"lib-b", "lib-c", "lib-z"},
			AllGames: false, Games: []string{"game-1"},
		}
		// 2. Single non-custom multi-role group (AllowMultipleRoles initially false, must expand & stay valid).
		db.Profiles["p-expand"] = familyProfile{
			ID: "p-expand", Nickname: "Expand", PINRequired: &noPIN, UnprotectedAdmin: true,
			Groups: []string{"g-multi"}, AllowMultipleRoles: false,
			InheritLibraries: true, AllLibraries: true, AllGames: true,
		}
		// 3. Direct elevated + AllowMultipleRoles=true preserved even if only one role remains.
		db.Profiles["p-elevated"] = familyProfile{
			ID: "p-elevated", Nickname: "Elevated", PINRequired: &noPIN, UnprotectedAdmin: true,
			Roles: []string{"elevated"}, AllowMultipleRoles: true,
			InheritLibraries: false, AllLibraries: false, Libraries: []string{"lib-z"}, AllGames: true,
		}
		// 4. InheritLibraries=true with no-grant group must remain NO libraries.
		db.Profiles["p-nogrant"] = familyProfile{
			ID: "p-nogrant", Nickname: "NoGrant", PINRequired: &noPIN,
			Groups:           []string{"g-nogrants"},
			InheritLibraries: true, AllLibraries: true, AllGames: true,
		}
		// 5. InheritLibraries=true with "all" + "selected" retains future libraries when AllLibraries=true.
		db.Profiles["p-all"] = familyProfile{
			ID: "p-all", Nickname: "AllLibs", PINRequired: &noPIN, UnprotectedAdmin: true,
			Groups: []string{"g-adults", "g-children"}, AllowMultipleRoles: true,
			InheritLibraries: true, AllLibraries: true, AllGames: true,
		}
		// 6. Guardian-linked profile with legitimate library/game restrictions MUST NOT be forced to AllLibraries/AllGames.
		db.Profiles["p-guardian"] = familyProfile{
			ID: "p-guardian", Nickname: "Guardian Restricted", UsesGuardianPIN: true, GuardianID: "guardian-1", PINRequired: &yesPIN,
			Roles: []string{"administrator"}, Groups: []string{"g-guardians"},
			InheritLibraries: true, AllLibraries: false, Libraries: []string{"lib-a"},
			AllGames: false, Games: []string{"game-g"},
		}
		db.Profiles["p-omitted-wipe"] = familyProfile{
			ID: "p-omitted-wipe", Nickname: "Omitted Wipe", PINRequired: &noPIN,
			Groups: []string{"g-omitted-wipe"}, AllLibraries: true, AllGames: true,
		}
		return db
	}

	pre := buildLegacy()
	preRules := map[string]map[string]accessRule{}
	allLibs := []string{"lib-a", "lib-b", "lib-c", "lib-z", "future"}
	preLibs := map[string]map[string]bool{}
	for id, p := range pre.Profiles {
		preRules[id] = legacyEffectiveRulesOracle(pre, p)
		preLibs[id] = map[string]bool{}
		for _, lib := range allLibs {
			preLibs[id][lib] = legacyAllowsLibraryOracle(pre, p, lib)
		}
	}

	verifyMigrated := func(t *testing.T, label string, migrated *profileDatabase) {
		t.Helper()
		if len(migrated.Groups) != 0 || migrated.GroupDefaultsVersion != groupMigrationVersion {
			t.Fatalf("%s: legacy groups not cleared or marker missing: groups=%v version=%d", label, migrated.Groups, migrated.GroupDefaultsVersion)
		}
		if _, ok := migrated.Roles["elevated"]; ok {
			t.Fatalf("%s: legacy elevated role survived", label)
		}
		// Collision-safe custom group role for "club" must not overwrite existing r-group-club.
		if migrated.Roles["r-group-club"].Name != "Club" {
			t.Fatalf("%s: existing colliding role was overwritten", label)
		}
		clubMigrated, ok := migrated.Roles["r-group-club-2"]
		if !ok || clubMigrated.Name != "Club (Group)" || clubMigrated.Color != "#44aa99" {
			t.Fatalf("%s: deterministic collision-safe role missing: %+v", label, migrated.Roles)
		}
		if clubMigrated.Rules["downloads"].Mode != "disable" || !clubMigrated.Rules["downloads"].Hidden || clubMigrated.Rules["settings"].Mode != "disable" || clubMigrated.Rules["wipe"] != (accessRule{Mode: "guardian", Hidden: true, Level: "basic"}) {
			t.Fatalf("%s: partial custom group overlay lost: %+v", label, clubMigrated.Rules)
		}
		// Unused custom group preserved as reusable role.
		unused, ok := migrated.Roles["r-group-g-unused-custom"]
		if !ok || unused.Name != "Night Owls" || unused.Color != "#7755cc" || unused.Rules["playlistAdd"] != (accessRule{Mode: "pin", Hidden: false, Level: "advanced"}) || unused.Rules["settings"].Mode != "disable" {
			t.Fatalf("%s: unused custom group role not preserved: %+v", label, unused)
		}
		// Exact pre/post effective permission & library equivalence for EVERY profile.
		for id, wantRules := range preRules {
			p := migrated.Profiles[id]
			if len(p.Groups) != 0 || p.InheritLibraries {
				t.Fatalf("%s: profile %s retained legacy group fields: %+v", label, id, p)
			}
			gotRules := mergedProfileRules(migrated, p)
			for action, want := range wantRules {
				if gotRules[action] != want {
					t.Fatalf("%s: profile %s action %s mismatch: got %+v want %+v (roles=%v)", label, id, action, gotRules[action], want, p.Roles)
				}
			}
			for _, lib := range allLibs {
				got := p.AllLibraries || containsProfileID(p.Libraries, lib)
				if got != preLibs[id][lib] {
					t.Fatalf("%s: profile %s library %s mismatch: got %t want %t (profile=%+v)", label, id, lib, got, preLibs[id][lib], p)
				}
			}
		}
		// Verify specific structural invariants.
		if !reflect.DeepEqual(migrated.Profiles["p-expand"].Roles, []string{"r-second", "adult", "r-first"}) || !migrated.Profiles["p-expand"].AllowMultipleRoles {
			t.Fatalf("%s: non-custom group expansion lost order or multi-role flag: %+v", label, migrated.Profiles["p-expand"])
		}
		if !reflect.DeepEqual(migrated.Profiles["p-elevated"].Roles, []string{"adult"}) || !migrated.Profiles["p-elevated"].AllowMultipleRoles {
			t.Fatalf("%s: direct elevated or AllowMultipleRoles flag lost: %+v", label, migrated.Profiles["p-elevated"])
		}
		if migrated.Profiles["p-nogrant"].AllLibraries || len(migrated.Profiles["p-nogrant"].Libraries) != 0 {
			t.Fatalf("%s: no-grant inheritance gained libraries: %+v", label, migrated.Profiles["p-nogrant"])
		}
		g := migrated.Profiles["p-guardian"]
		if g.AllLibraries || !reflect.DeepEqual(g.Libraries, []string{"lib-a"}) || g.AllGames || !reflect.DeepEqual(g.Games, []string{"game-g"}) {
			t.Fatalf("%s: Guardian migration forced AllLibraries/AllGames: %+v", label, g)
		}
		// Serialized JSON omits legacy fields.
		encoded, err := json.Marshal(migrated)
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(encoded), `"groups"`) || strings.Contains(string(encoded), `"inheritLibraries"`) {
			t.Fatalf("%s: migrated JSON retained legacy fields: %s", label, string(encoded))
		}
	}

	// 1. Disk load (in-memory on read without mutating disk file).
	rawLegacy, err := json.Marshal(buildLegacy())
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(profilePath(), rawLegacy, 0600); err != nil {
		t.Fatal(err)
	}
	profileCache = nil
	profileMu.Lock()
	diskMigrated, err := readProfileDBLocked()
	profileMu.Unlock()
	if err != nil {
		t.Fatal("disk migration failed:", err)
	}
	verifyMigrated(t, "disk", diskMigrated)
	onDiskAfterRead, _ := os.ReadFile(profilePath())
	if string(onDiskAfterRead) != string(rawLegacy) {
		t.Fatal("in-memory-on-read migration unexpectedly rewrote disk file")
	}

	// 2. Plain v2 backup import.
	plainBackup := sealLegacyBackupForTest(t, buildLegacy(), "")
	plainMigrated, err := decodeProfilesBackup(plainBackup, "")
	if err != nil {
		t.Fatal("plain backup migration failed:", err)
	}
	verifyMigrated(t, "plain-backup", plainMigrated)

	// 3. Encrypted v1 backup import.
	pass := "LegacyPass1!"
	encBackup := sealLegacyBackupForTest(t, buildLegacy(), pass)
	encMigrated, err := decodeProfilesBackup(encBackup, base64.StdEncoding.EncodeToString([]byte(pass)))
	if err != nil {
		t.Fatal("encrypted backup migration failed:", err)
	}
	verifyMigrated(t, "encrypted-backup", encMigrated)

	// 4. Repeated load/import idempotency.
	if !reflect.DeepEqual(diskMigrated, plainMigrated) || !reflect.DeepEqual(plainMigrated, encMigrated) {
		t.Fatal("disk, plain, and encrypted migrations diverged")
	}
	reloadedBytes, _ := json.Marshal(plainMigrated)
	var reloaded profileDatabase
	if err := json.Unmarshal(reloadedBytes, &reloaded); err != nil {
		t.Fatal(err)
	}
	if err := prepareProfileDB(&reloaded); err != nil {
		t.Fatal("repeated load failed:", err)
	}
	var roleIDsBefore, roleIDsAfter []string
	for id := range plainMigrated.Roles {
		roleIDsBefore = append(roleIDsBefore, id)
	}
	for id := range reloaded.Roles {
		roleIDsAfter = append(roleIDsAfter, id)
	}
	sort.Strings(roleIDsBefore)
	sort.Strings(roleIDsAfter)
	if !reflect.DeepEqual(roleIDsBefore, roleIDsAfter) || !reflect.DeepEqual(plainMigrated.Profiles, reloaded.Profiles) {
		t.Fatalf("repeated migration was not idempotent: before=%v after=%v", roleIDsBefore, roleIDsAfter)
	}
}

func TestLegacyGroupMigrationRejectsInvalidSchema(t *testing.T) {
	setupFreshServer(t)
	base := func() *profileDatabase {
		db := defaultProfileDB()
		db.GroupDefaultsVersion = 1
		db.SelectionVersion = 1
		db.Groups = map[string]familyGroup{
			"g-guardians": {ID: "g-guardians", Name: "Guardians", Roles: []string{"administrator"}},
			"g-ok":        {ID: "g-ok", Name: "OK", Roles: []string{"child"}},
		}
		noPIN := false
		db.Profiles["p-1"] = familyProfile{ID: "p-1", Nickname: "Kid", Groups: []string{"g-ok"}, PINRequired: &noPIN, AllLibraries: true, AllGames: true}
		return db
	}
	cases := []struct {
		name   string
		mutate func(*profileDatabase)
	}{
		{"unknown action in group rules", func(db *profileDatabase) {
			g := db.Groups["g-ok"]
			g.Rules = map[string]accessRule{"bogusAction": {Mode: "allow"}}
			db.Groups["g-ok"] = g
		}},
		{"invalid mode in group rules", func(db *profileDatabase) {
			g := db.Groups["g-ok"]
			g.Rules = map[string]accessRule{"downloads": {Mode: "bogus"}}
			db.Groups["g-ok"] = g
		}},
		{"invalid level in group rules", func(db *profileDatabase) {
			g := db.Groups["g-ok"]
			g.Rules = map[string]accessRule{"theme": {Mode: "allow", Level: "secret"}}
			db.Groups["g-ok"] = g
		}},
		{"guardian group custom rules", func(db *profileDatabase) {
			g := db.Groups["g-guardians"]
			g.Rules = map[string]accessRule{"downloads": {Mode: "disable"}}
			db.Groups["g-guardians"] = g
		}},
		{"guardian group library policy", func(db *profileDatabase) {
			g := db.Groups["g-guardians"]
			g.LibraryPolicy = "selected"
			db.Groups["g-guardians"] = g
		}},
		{"invalid library policy", func(db *profileDatabase) {
			g := db.Groups["g-ok"]
			g.LibraryPolicy = "typo"
			db.Groups["g-ok"] = g
		}},
		{"invalid library entry", func(db *profileDatabase) {
			g := db.Groups["g-ok"]
			g.LibraryPolicy = "selected"
			g.Libraries = []string{"bad\nlib"}
			db.Groups["g-ok"] = g
		}},
		{"dangling group reference on profile", func(db *profileDatabase) {
			p := db.Profiles["p-1"]
			p.Groups = []string{"g-missing"}
			db.Profiles["p-1"] = p
		}},
		{"empty group roles", func(db *profileDatabase) {
			g := db.Groups["g-ok"]
			g.Roles = nil
			db.Groups["g-ok"] = g
		}},
		{"unknown group role", func(db *profileDatabase) {
			g := db.Groups["g-ok"]
			g.Roles = []string{"r-missing"}
			db.Groups["g-ok"] = g
		}},
		{"invalid group color", func(db *profileDatabase) {
			g := db.Groups["g-ok"]
			g.Color = "red"
			db.Groups["g-ok"] = g
		}},
		{"multi-selection without allowMultipleRoles", func(db *profileDatabase) {
			p := db.Profiles["p-1"]
			p.Roles = []string{"child"}
			p.Groups = []string{"g-ok"}
			p.AllowMultipleRoles = false
			db.Profiles["p-1"] = p
		}},
	}
	pass := "InvalidCheck1!"
	keyHeader := base64.StdEncoding.EncodeToString([]byte(pass))
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			db := base()
			tc.mutate(db)
			if err := prepareProfileDB(cloneProfileDB(db)); err == nil {
				t.Fatalf("prepareProfileDB accepted invalid legacy DB (%s)", tc.name)
			}
			plain := sealLegacyBackupForTest(t, cloneProfileDB(db), "")
			if _, err := decodeProfilesBackup(plain, ""); err == nil {
				t.Fatalf("plain backup accepted invalid legacy DB (%s)", tc.name)
			}
			enc := sealLegacyBackupForTest(t, cloneProfileDB(db), pass)
			if _, err := decodeProfilesBackup(enc, keyHeader); err == nil {
				t.Fatalf("encrypted backup accepted invalid legacy DB (%s)", tc.name)
			}
			raw, _ := json.Marshal(db)
			if err := os.WriteFile(profilePath(), raw, 0600); err != nil {
				t.Fatal(err)
			}
			profileCache = nil
			profileMu.Lock()
			_, err := readProfileDBLocked()
			profileMu.Unlock()
			if err == nil {
				t.Fatalf("disk read accepted invalid legacy DB (%s)", tc.name)
			}
		})
	}
}

func TestManagementWritesRejectMembershipGroups(t *testing.T) {
	setupFreshServer(t)
	c := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, c)
	for _, tc := range []struct {
		name string
		body map[string]any
	}{
		{"operation group", map[string]any{"operation": "group"}},
		{"operation resetGroup", map[string]any{"operation": "resetGroup"}},
		{"operation deleteGroup", map[string]any{"operation": "deleteGroup"}},
		{"top-level group field", map[string]any{"operation": "profile", "group": map[string]any{"id": "g-1"}}},
		{"top-level members field", map[string]any{"operation": "profile", "members": []string{"p-1"}}},
		{"profile groups non-empty", map[string]any{"operation": "profile", "profile": map[string]any{"nickname": "Kid", "roles": []string{"child"}, "groups": []string{"g-children"}}}},
		{"profile groups empty", map[string]any{"operation": "profile", "profile": map[string]any{"nickname": "Kid", "roles": []string{"child"}, "groups": []string{}}}},
		{"profile inheritLibraries true", map[string]any{"operation": "profile", "profile": map[string]any{"nickname": "Kid", "roles": []string{"child"}, "inheritLibraries": true}}},
		{"profile inheritLibraries false", map[string]any{"operation": "profile", "profile": map[string]any{"nickname": "Kid", "roles": []string{"child"}, "inheritLibraries": false}}},
	} {
		if w := familyCall(t, handleProfiles, "POST", "/api/profiles", tc.body, c); w.Code != 400 {
			t.Fatalf("%s: expected 400, got %d (%s)", tc.name, w.Code, w.Body.String())
		}
	}
	// Verify GET /api/profiles?manage=1 preserves action categories (`groups`) without membership `profileGroups`/`groupDefaults`.
	w := familyCall(t, handleProfiles, "GET", "/api/profiles?manage=1", nil, c)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var payload map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if _, has := payload["profileGroups"]; has {
		t.Fatal("manage payload still exposes profileGroups")
	}
	if _, has := payload["groupDefaults"]; has {
		t.Fatal("manage payload still exposes groupDefaults")
	}
	actionCategories, ok := payload["groups"].(map[string]any)
	if !ok || actionCategories["theme"] != "Appearance" {
		t.Fatalf("action categories missing from manage payload: %#v", payload["groups"])
	}
}

func TestAdministrativePINWaiverIsExplicitAndCannotChangeWipe(t *testing.T) {
	setupFreshServer(t)
	required := false
	p := familyProfile{Nickname: "Open Adult", Roles: []string{"adult"}, PINRequired: &required, AllLibraries: true, AllGames: true, UnprotectedAdmin: true}
	body := map[string]any{"operation": "profile", "profile": p}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", body, nil); w.Code != 400 {
		t.Fatal("waiver accepted without acknowledgment", w.Code)
	}
	body["acknowledgeAdmin"] = true
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", body, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	role := db.Roles["adult"]
	profileMu.Unlock()
	role.Rules["wipe"] = accessRule{Mode: "allow"}
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "role", "role": role}, nil); w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	wipe := db.Roles["adult"].Rules["wipe"].Mode
	profileMu.Unlock()
	if wipe != "guardian" {
		t.Fatal("Wipe lost Guardian requirement")
	}
}

func TestRemoveGuardianPreservesOtherIdentityAndLastRemovalNeedsConsent(t *testing.T) {
	setupFreshServer(t)
	c := familyCreate(t, nil)
	familyUnlock(t, "7392", []string{"admin"}, c)
	record, _ := readPINRecord()
	if err := setGuardianCredential(record, "guardian-2", "8642"); err != nil {
		t.Fatal(err)
	}
	record.GuardianName = "Pat"
	record.Secondary.Name = "Sam"
	if err := saveJSONFile(pinPath(), record, 0600); err != nil {
		t.Fatal(err)
	}
	if err := autoGuardianProfile("guardian-1"); err != nil {
		t.Fatal(err)
	}
	backup, err := encodeProfilesBackup("")
	if err != nil {
		t.Fatal(err)
	}
	imported, err := decodeProfilesBackup(backup, "")
	if err != nil || imported.GuardianNames["guardian-1"] != "Pat" || imported.GuardianNames["guardian-2"] != "Sam" {
		t.Fatal("Guardian nicknames missing from backup", err)
	}
	w := familyCall(t, handleAccess, "DELETE", "/api/access?guardianID=guardian-1&role=adult", nil, c)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	record, _ = readPINRecord()
	if record == nil || record.Salt != "" || record.Hash != "" {
		t.Fatal("retired Guardian verifier was retained")
	}
	if matchGuardianPIN(record, "7392", "") != "" || matchGuardianPIN(record, "8642", "") != "guardian-2" {
		t.Fatal("removed Guardian still authenticates or other identity changed")
	}
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	for _, p := range db.Profiles {
		if p.UsesGuardianPIN || !containsProfileID(p.Roles, "adult") || profileRequiresPIN(p) {
			t.Fatal("profile not migrated", p)
		}
	}
	profileMu.Unlock()
	w = familyUnlock(t, "8642", []string{"admin"}, nil)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	c = cookieNamed(t, w, "gameshelf-family")
	if w := familyCall(t, handleAccess, "DELETE", "/api/access?guardianID=guardian-2&role=adult", nil, c); w.Code != 409 {
		t.Fatal("last Guardian removed without consent", w.Code)
	}
	w = familyCall(t, handleAccess, "DELETE", "/api/access?guardianID=guardian-2&role=adult&disableProfiles=1", nil, c)
	if w.Code != 200 {
		t.Fatal(w.Code, w.Body.String())
	}
	var result map[string]bool
	json.Unmarshal(w.Body.Bytes(), &result)
	if !result["profilesDisabled"] {
		t.Fatal("missing disabled result")
	}
	if record, _ := readPINRecord(); record != nil {
		t.Fatal("last Guardian retained")
	}
	profileMu.Lock()
	db, _ = readProfileDBLocked()
	disabled := !db.Enabled
	count := len(db.Profiles)
	profileMu.Unlock()
	if !disabled || count != 1 {
		t.Fatal("saved profiles lost or remain enabled")
	}
}
