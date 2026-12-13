package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"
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

func TestSingleRoleAssignmentsBackupRoundTripAndStarterRoles(t *testing.T) {
	setupFreshServer(t)
	if w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "profile", "profile": familyProfile{Nickname: "Multi", Roles: []string{"adult", "child"}, AllLibraries: true, AllGames: true}, "pin": "2468", "confirmPIN": "2468"}, nil); w.Code != 400 || !strings.Contains(w.Body.String(), "exactly one role") {
		t.Fatal("expected single-role validation", w.Code, w.Body.String())
	}
	p := createProfileForTest(t, "SingleRole", []string{"adult"})
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	p = db.Profiles[p.ID]
	rules := mergedProfileRules(db, p)
	profileMu.Unlock()
	if !reflect.DeepEqual(p.Roles, []string{"adult"}) || len(p.Groups) != 0 || rules["settings"].Mode != "allow" || rules["wipe"].Mode != "guardian" {
		t.Fatal("role grants missing", p, rules)
	}
	backupKey := base64.StdEncoding.EncodeToString([]byte("TestBackup7!"))
	data, err := encodeProfilesBackup(backupKey)
	if err != nil {
		t.Fatal(err)
	}
	restored, err := decodeProfilesBackup(data, backupKey)
	if err != nil || !reflect.DeepEqual(restored.Profiles[p.ID].Roles, []string{"adult"}) {
		t.Fatal("profile lost in backup", err)
	}
	decoded, err := json.Marshal(restored)
	if err != nil || strings.Contains(string(decoded), `"groups"`) || strings.Contains(string(decoded), `"inheritLibraries"`) {
		t.Fatal("restored backup retained legacy group fields", err)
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
			Roles: []string{"r-first", "adult"}, Groups: []string{"club", "g-multi"},
			InheritLibraries: true, AllLibraries: false, Libraries: []string{"lib-b", "lib-c", "lib-z"},
			AllGames: false, Games: []string{"game-1"},
		}
		// 2. Single non-custom multi-role group.
		db.Profiles["p-expand"] = familyProfile{
			ID: "p-expand", Nickname: "Expand", PINRequired: &noPIN, UnprotectedAdmin: true,
			Groups:           []string{"g-multi"},
			InheritLibraries: true, AllLibraries: true, AllGames: true,
		}
		// 3. Direct elevated normalizes to adult.
		db.Profiles["p-elevated"] = familyProfile{
			ID: "p-elevated", Nickname: "Elevated", PINRequired: &noPIN, UnprotectedAdmin: true,
			Roles:            []string{"elevated"},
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
			Groups:           []string{"g-adults", "g-children"},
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
		first := p
		switch id {
		case "p-combo":
			first.Roles = first.Roles[:1]
			first.Groups = nil
		case "p-expand":
			first.Roles = []string{"r-second"}
			first.Groups = nil
		case "p-all":
			first.Groups = first.Groups[:1]
		}
		preRules[id] = legacyEffectiveRulesOracle(pre, first)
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
		// First-role permissions and unchanged library access for EVERY profile.
		for id, wantRules := range preRules {
			p := migrated.Profiles[id]
			if len(p.Roles) != 1 || len(p.Groups) != 0 || p.InheritLibraries {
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
		if !reflect.DeepEqual(migrated.Profiles["p-expand"].Roles, []string{"r-second"}) {
			t.Fatalf("%s: non-custom group expansion lost first role: %+v", label, migrated.Profiles["p-expand"])
		}
		if !reflect.DeepEqual(migrated.Profiles["p-elevated"].Roles, []string{"adult"}) {
			t.Fatalf("%s: direct elevated normalization failed: %+v", label, migrated.Profiles["p-elevated"])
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
	rawLegacy = []byte(strings.Replace(string(rawLegacy), `"nickname":"Combo"`, `"nickname":"Combo","allowMultipleRoles":true`, 1))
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
		{"unknown additional group", func(db *profileDatabase) {
			p := db.Profiles["p-1"]
			p.Roles = []string{"child"}
			p.Groups = []string{"g-ok", "missing"}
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
	backupKey := base64.StdEncoding.EncodeToString([]byte("TestBackup7!"))
	backup, err := encodeProfilesBackup(backupKey)
	if err != nil {
		t.Fatal(err)
	}
	imported, err := decodeProfilesBackup(backup, backupKey)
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

type migrationAcceptanceFixture struct {
	Root, Data string
	RemoteID   string
	Remote     bool
	Rules      map[string]map[string]accessRule
}

func TestLegacyGroupsToDirectRolesAcceptance(t *testing.T) {
	root, data := setupFreshServer(t)
	allowed, hidden := filepath.Join(root, "AllowedShelf"), filepath.Join(root, "HiddenShelf")
	writeFixture := func(directory, name string) {
		t.Helper()
		path := filepath.Join(directory, name)
		if err := os.MkdirAll(path, 0700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(path, "game.bin"), []byte(name+" fixture bytes"), 0600); err != nil {
			t.Fatal(err)
		}
	}
	writeFixture(allowed, "Allowed")
	writeFixture(allowed, "Excluded")
	writeFixture(hidden, "Hidden")
	settings := serverSettings{RootDir: allowed, RootDirs: []string{allowed, hidden}, DataDir: data, RefreshInterval: "0", SetupCompleted: true, SetupStatus: "complete"}
	remoteID := newSourceID()
	remote := false
	if binary, err := exec.LookPath(rcloneBinary); err == nil {
		remoteRoot := t.TempDir()
		writeFixture(remoteRoot, "Remote")
		listener, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		address := listener.Addr().String()
		listener.Close()
		ctx, cancel := context.WithCancel(t.Context())
		server := exec.CommandContext(ctx, binary, "serve", "webdav", remoteRoot, "--addr", address, "--user", "reader", "--pass", "fixture-password", "--read-only", "--log-level", "ERROR")
		var logs bytes.Buffer
		server.Stderr = &logs
		if err := server.Start(); err != nil {
			cancel()
			t.Fatal(err)
		}
		t.Cleanup(func() { cancel(); server.Wait() })
		ready := false
		for attempt := 0; attempt < 100; attempt++ {
			if conn, err := net.DialTimeout("tcp", address, 50*time.Millisecond); err == nil {
				conn.Close()
				ready = true
				break
			}
			time.Sleep(20 * time.Millisecond)
		}
		if !ready {
			t.Fatal("WebDAV fixture did not start")
		}
		settings.Sources = []networkSource{{ID: remoteID, Name: "Fixture remote", Protocol: "webdav", URL: "http://" + address, Username: "reader", Password: "fixture-password", ServerBoundaryConfirmed: true}}
		remote = true
	} else {
		t.Run("remote-fixture", func(t *testing.T) { t.Skip("rclone unavailable; local matrix still runs") })
	}
	mountedLibraryRoots = []string{root}
	if err := saveServerSettings(settings); err != nil {
		t.Fatal(err)
	}
	familyCreate(t, nil)
	db := defaultProfileDB()
	db.Enabled, db.GroupDefaultsVersion, db.SelectionVersion = true, 1, 1
	db.Groups = map[string]familyGroup{
		"g-local":       {ID: "g-local", Name: "Local", Roles: []string{"child"}, LibraryPolicy: "selected", Libraries: []string{localLibraryID(allowed)}},
		"g-remote":      {ID: "g-remote", Name: "Remote", Roles: []string{"child"}, LibraryPolicy: "selected", Libraries: []string{remoteID}},
		"g-denied":      {ID: "g-denied", Name: "Denied", Roles: []string{"child"}, LibraryPolicy: "selected", Libraries: []string{"unassigned"}},
		"g-no-download": {ID: "g-no-download", Name: "Browse only", Roles: []string{"child"}, Rules: map[string]accessRule{"downloads": {Mode: "disable"}}, LibraryPolicy: "selected", Libraries: []string{localLibraryID(allowed)}},
	}
	noPIN := false
	fixture := migrationAcceptanceFixture{Root: root, Data: data, RemoteID: remoteID, Remote: remote, Rules: map[string]map[string]accessRule{}}
	for _, id := range []string{"local", "remote", "denied", "no-download"} {
		p := familyProfile{ID: id, Nickname: id, Groups: []string{"g-" + id}, PINRequired: &noPIN, InheritLibraries: true, AllLibraries: true, AllGames: true}
		db.Profiles[id] = p
		fixture.Rules[id] = legacyEffectiveRulesOracle(db, p)
	}
	db.Profiles["game"] = familyProfile{ID: "game", Nickname: "Game limited", Groups: []string{"g-local"}, PINRequired: &noPIN, InheritLibraries: true, AllLibraries: true, Games: []string{"allowed"}}
	fixture.Rules["game"] = legacyEffectiveRulesOracle(db, db.Profiles["game"])
	legacy, err := json.Marshal(db)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(profilePath(), legacy, 0600); err != nil {
		t.Fatal(err)
	}
	fixturePath := filepath.Join(t.TempDir(), "fixture.json")
	if err = saveJSONFile(fixturePath, fixture, 0600); err != nil {
		t.Fatal(err)
	}
	binary, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	for _, phase := range []string{"load-and-save", "restart"} {
		cmd := exec.CommandContext(t.Context(), binary, "-test.run=^TestLegacyGroupsMigrationProcess$", "-test.v")
		cmd.Env = append(os.Environ(), "GAMESHELF_MIGRATION_FIXTURE="+fixturePath, "GAMESHELF_MIGRATION_PHASE="+phase)
		output, err := cmd.CombinedOutput()
		t.Logf("%s:\n%s", phase, output)
		if err != nil {
			t.Fatalf("migration subprocess %s: %v", phase, err)
		}
	}
	t.Log("Compatible legacy runtime baseline not run; expected rules use the independent legacy oracle.")
}

func TestLegacyGroupsMigrationProcess(t *testing.T) {
	path := os.Getenv("GAMESHELF_MIGRATION_FIXTURE")
	if path == "" {
		t.Skip("subprocess helper for TestLegacyGroupsToDirectRolesAcceptance")
	}
	var fixture migrationAcceptanceFixture
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(raw, &fixture); err != nil {
		t.Fatal(err)
	}
	t.Setenv("GAMESHELF_ROOT", fixture.Root)
	t.Setenv("GAMESHELF_DATA_DIR", fixture.Data)
	t.Setenv("GAMESHELF_REFRESH_INTERVAL", "0")
	settings := initializeServerSettings()
	rootDir, rootDirs, dataDir = settings.RootDir, libraryRoots(settings), settings.DataDir
	mountedLibraryRoots = []string{fixture.Root}
	setActiveSources(settings.Sources)
	setupRequired.Store(false)
	if err = refreshGames(); err != nil {
		t.Fatal(err)
	}
	before, err := os.ReadFile(profilePath())
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	registerAppRoutes(mux)
	gate := setupGate(profileGate(accessGate(mux)))
	call := func(method, path string, body any, cookies ...*http.Cookie) *httptest.ResponseRecorder {
		t.Helper()
		return profileTestCall(t, gate, method, path, body, cookies, nil)
	}
	ids := map[string]string{}
	for id, entry := range gamesMap {
		ids[entry.Game.Name] = id
	}
	wantGames := 3
	if fixture.Remote {
		wantGames++
	}
	if len(ids) != wantGames {
		t.Fatalf("indexed fixture games: %v", ids)
	}
	verifyDB := func(persisted bool) {
		t.Helper()
		profileMu.Lock()
		db, err := readProfileDBLocked()
		profileMu.Unlock()
		if err != nil {
			t.Fatal(err)
		}
		if len(db.Groups) != 0 || db.GroupDefaultsVersion != groupMigrationVersion {
			t.Fatal("legacy groups were not migrated")
		}
		for id, want := range fixture.Rules {
			p := db.Profiles[id]
			if len(p.Groups) != 0 || p.InheritLibraries || p.AllLibraries || p.AllGames != (id != "game") {
				t.Fatalf("%s assignment widened or retained legacy state: %+v", id, p)
			}
			expectedLibrary := "unassigned"
			if id == "local" || id == "no-download" || id == "game" {
				expectedLibrary = localLibraryID(filepath.Join(fixture.Root, "AllowedShelf"))
			}
			if id == "remote" {
				expectedLibrary = fixture.RemoteID
			}
			if !reflect.DeepEqual(p.Libraries, []string{expectedLibrary}) {
				t.Fatalf("%s libraries: %v", id, p.Libraries)
			}
			if id == "game" && !reflect.DeepEqual(p.Games, []string{"allowed"}) {
				t.Fatalf("individual game limits changed: %v", p.Games)
			}
			if got := mergedProfileRules(db, p); !reflect.DeepEqual(got, want) {
				t.Fatalf("%s migrated rules differ from legacy oracle", id)
			}
			if persisted && id == "local" && p.Nickname != "Local Updated" {
				t.Fatal("saved nickname did not survive")
			}
		}
		if persisted {
			disk, err := os.ReadFile(profilePath())
			if err != nil {
				t.Fatal(err)
			}
			if bytes.Contains(disk, []byte(`"groups"`)) || bytes.Contains(disk, []byte(`"inheritLibraries"`)) {
				t.Fatal("legacy fields persisted")
			}
		}
	}
	verifyZIP := func(body []byte, name string) {
		t.Helper()
		archive, err := zip.NewReader(bytes.NewReader(body), int64(len(body)))
		if err != nil {
			t.Fatal(err)
		}
		if len(archive.File) != 1 || !strings.HasSuffix(archive.File[0].Name, "game.bin") {
			t.Fatalf("unexpected archive entries: %v", archive.File)
		}
		reader, err := archive.File[0].Open()
		if err != nil {
			t.Fatal(err)
		}
		payload, err := io.ReadAll(reader)
		reader.Close()
		if err != nil || !bytes.Equal(payload, []byte(name+" fixture bytes")) {
			t.Fatalf("%s download payload mismatch: %v", name, err)
		}
	}
	matrix := func(phase string) *http.Cookie {
		t.Helper()
		var first *http.Cookie
		for _, profileID := range []string{"local", "remote", "denied", "no-download", "game"} {
			login := call("POST", "/api/profiles/login", map[string]string{"id": profileID, "pin": ""})
			if login.Code != 200 {
				t.Fatalf("%s/%s login: %d %s", phase, profileID, login.Code, login.Body.String())
			}
			cookie := cookieNamed(t, login, "gameshelf-profile")
			if first == nil {
				first = cookie
			}
			browse := call("GET", "/api/games", nil, cookie)
			if browse.Code != 200 {
				t.Fatalf("%s/%s browse: %d", phase, profileID, browse.Code)
			}
			var games []Game
			if err := json.Unmarshal(browse.Body.Bytes(), &games); err != nil {
				t.Fatal(err)
			}
			visible := map[string]bool{}
			for _, game := range games {
				visible[game.Name] = true
			}
			for name, id := range ids {
				allowedLibrary := ((name == "Allowed" || name == "Excluded") && (profileID == "local" || profileID == "no-download")) || (name == "Remote" && profileID == "remote") || (name == "Allowed" && profileID == "game")
				if visible[name] != allowedLibrary {
					t.Fatalf("%s/%s visibility for %s: %v", phase, profileID, name, visible)
				}
				status := 404
				if allowedLibrary {
					status = 200
					if profileID == "no-download" {
						status = 403
					}
				}
				for _, route := range []string{"/download/" + id, "/api/game-file/" + id + "?path=game.bin", "/download-cart?game=" + id, "/download-playlist?game=" + id} {
					response := call("GET", route, nil, cookie)
					if response.Code != status {
						t.Fatalf("%s/%s %s: got %d want %d (%s)", phase, profileID, route, response.Code, status, response.Body.String())
					}
					if status == 200 {
						if strings.HasPrefix(route, "/api/game-file/") {
							if !bytes.Equal(response.Body.Bytes(), []byte(name+" fixture bytes")) {
								t.Fatal("individual file bytes mismatch")
							}
						} else {
							verifyZIP(response.Body.Bytes(), name)
						}
					} else if bytes.Contains(response.Body.Bytes(), []byte("fixture bytes")) {
						t.Fatal("denied response exposed file content")
					}
				}
			}
		}
		t.Logf("%s: browse/file/ZIP/cart/Playlist matrix passed (remote=%v)", phase, fixture.Remote)
		return first
	}
	phase := os.Getenv("GAMESHELF_MIGRATION_PHASE")
	if phase == "restart" {
		verifyDB(true)
		matrix("after process restart")
		return
	}
	if phase != "load-and-save" {
		t.Fatalf("unknown fixture phase: %s", phase)
	}
	verifyDB(false)
	oldCookie := matrix("candidate load")
	disk, err := os.ReadFile(profilePath())
	if err != nil || !bytes.Equal(before, disk) {
		t.Fatal("loading/logging in rewrote legacy data before save")
	}
	unlock := call("POST", "/api/access/unlock", map[string]any{"pin": "7392", "actions": []string{"admin"}, "remember": true})
	if unlock.Code != 200 {
		t.Fatalf("Guardian unlock: %d %s", unlock.Code, unlock.Body.String())
	}
	guardian := cookieNamed(t, unlock, "gameshelf-family")
	profileMu.Lock()
	db, err := readProfileDBLocked()
	profileMu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	p := db.Profiles["local"]
	saved := call("POST", "/api/profiles", map[string]any{"operation": "profile", "profile": map[string]any{"id": p.ID, "nickname": "Local Updated", "roles": p.Roles, "allLibraries": p.AllLibraries, "libraries": p.Libraries, "allGames": p.AllGames, "games": p.Games, "pinRequired": false}}, guardian)
	if saved.Code != 200 {
		t.Fatalf("authenticated profile save: %d %s", saved.Code, saved.Body.String())
	}
	if response := call("GET", "/api/games", nil, oldCookie); response.Code != 401 {
		t.Fatalf("pre-save session survived: %d", response.Code)
	}
	verifyDB(true)
	matrix("after authenticated save")
}
