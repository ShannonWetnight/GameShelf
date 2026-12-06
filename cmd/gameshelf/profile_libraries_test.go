package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
)

func TestLegacyGroupLibraryMigrationAndIndividualLimits(t *testing.T) {
	db := defaultProfileDB()
	db.Groups = map[string]familyGroup{
		"one":   {ID: "one", Name: "One", Roles: []string{"child"}, LibraryPolicy: "selected", Libraries: []string{"a", "b", "a"}},
		"two":   {ID: "two", Name: "Two", Roles: []string{"child"}, LibraryPolicy: "selected", Libraries: []string{"b", "c"}},
		"all":   {ID: "all", Name: "All", Roles: []string{"child"}, LibraryPolicy: "all"},
		"unset": {ID: "unset", Name: "Unset", Roles: []string{"child"}, Libraries: []string{"secret"}},
		"empty": {ID: "empty", Name: "Empty", Roles: []string{"child"}, LibraryPolicy: "selected"},
	}
	for _, tc := range []struct {
		name string
		p    familyProfile
		want []string
	}{
		{"legacy all", familyProfile{AllLibraries: true, Groups: []string{"one"}}, []string{"a", "b", "c", "secret", "future"}},
		{"legacy selected", familyProfile{Libraries: []string{"secret"}, Groups: []string{"all"}}, []string{"secret"}},
		{"union", familyProfile{InheritLibraries: true, AllLibraries: true, Groups: []string{"one", "two"}}, []string{"a", "b", "c"}},
		{"individual cap", familyProfile{InheritLibraries: true, Libraries: []string{"b", "secret"}, Groups: []string{"one", "two"}}, []string{"b"}},
		{"deny all cap", familyProfile{InheritLibraries: true, Groups: []string{"all"}}, nil},
		{"all still capped", familyProfile{InheritLibraries: true, Libraries: []string{"a"}, Groups: []string{"all"}}, []string{"a"}},
		{"future", familyProfile{InheritLibraries: true, AllLibraries: true, Groups: []string{"all", "one"}}, []string{"a", "b", "c", "secret", "future"}},
		{"unassigned", familyProfile{InheritLibraries: true, AllLibraries: true, Groups: []string{"missing", "unset", "empty"}}, nil},
		{"no membership", familyProfile{InheritLibraries: true, AllLibraries: true}, nil},
		{"Guardian all", familyProfile{UsesGuardianPIN: true, InheritLibraries: true, AllLibraries: true, Groups: []string{"one"}}, []string{"a", "b", "c", "secret", "future"}},
		{"Guardian restricted kept", familyProfile{UsesGuardianPIN: true, InheritLibraries: true, AllLibraries: false, Libraries: []string{"secret"}, Groups: []string{"one"}}, []string{"secret"}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			tc.p.AllGames = true
			p := resolveLegacyGroupLibraries(db, tc.p)
			if p.InheritLibraries {
				t.Fatalf("InheritLibraries not cleared: %+v", p)
			}
			r := httptest.NewRequest("GET", "/api/games", nil)
			r = r.WithContext(context.WithValue(r.Context(), profileContextKey{}, &profileContext{Profile: p}))
			for _, library := range []string{"a", "b", "c", "secret", "future"} {
				entry := &gameEntry{NetworkID: library, Game: Game{ID: "game"}}
				if profileAllows(r, entry) != containsProfileID(tc.want, library) {
					t.Fatalf("unexpected access to %s: %+v", library, p)
				}
			}
		})
	}
	p := resolveLegacyGroupLibraries(db, familyProfile{InheritLibraries: true, AllLibraries: true, Groups: []string{"one"}, Games: []string{"permitted"}})
	r := httptest.NewRequest("GET", "/", nil)
	r = r.WithContext(context.WithValue(r.Context(), profileContextKey{}, &profileContext{Profile: p}))
	if profileAllows(r, &gameEntry{NetworkID: "a", Game: Game{ID: "blocked"}}) || profileAllows(r, &gameEntry{NetworkID: "secret", Game: Game{ID: "permitted"}}) {
		t.Fatal("group migration bypassed game or library limit")
	}
	if !profileAllows(r, &gameEntry{NetworkID: "a", Game: Game{ID: "permitted"}}) {
		t.Fatal("permitted game denied")
	}
}

func TestProfileLibrariesGateEndpointsAndRevokeSessions(t *testing.T) {
	root, _ := setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	rootDir, rootDirs = root, []string{root}
	writeGame(t, "Allowed")
	writeGame(t, "Hidden")
	if err := refreshGames(); err != nil {
		t.Fatal(err)
	}
	// The hidden game belongs to another (network) library.
	gamesMu.Lock()
	gamesMap["hidden"].NetworkID = "private-library"
	gamesMu.Unlock()
	p := createProfileForTest(t, "Scoped", []string{"child"})
	updateLibraries := func(libraries []string) {
		t.Helper()
		profileMu.Lock()
		db, _ := readProfileDBLocked()
		current := db.Profiles[p.ID]
		profileMu.Unlock()
		current.AllLibraries = false
		current.Libraries = libraries
		w := familyCall(t, handleProfiles, "POST", "/api/profiles", map[string]any{"operation": "profile", "profile": current}, nil)
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
	}
	updateLibraries([]string{localLibraryID(root)})
	enableProfilesForTest(t)
	cookie := profileLoginTest(t, p.ID, nil)
	gate := profileGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) }))
	for _, path := range []string{"/covers/hidden", "/download/hidden", "/api/game-files/hidden", "/api/game-file/hidden", "/api/favorite/hidden", "/download-cart?game=allowed&game=hidden", "/download-playlist?game=hidden"} {
		if w := profileTestCall(t, gate, "GET", path, nil, []*http.Cookie{cookie}, nil); w.Code != 404 {
			t.Fatalf("%s: %d", path, w.Code)
		}
	}
	if w := profileTestCall(t, gate, "GET", "/download/allowed", nil, []*http.Cookie{cookie}, nil); w.Code != 204 {
		t.Fatal(w.Code)
	}
	w := profileTestCall(t, profileGate(http.HandlerFunc(handleGames)), "GET", "/api/games", nil, []*http.Cookie{cookie}, nil)
	if w.Code != 200 || strings.Contains(w.Body.String(), "hidden") || !strings.Contains(w.Body.String(), "allowed") {
		t.Fatal(w.Code, w.Body.String())
	}
	private := profileGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		value := profileSafeSettings(r, serverSettings{RootDir: "secret", DataDir: "secret"})
		if value.RootDir != "" || value.DataDir != "" || policyMode(combinedAccessPolicy(r, nil), "health") != "disable" {
			t.Fatal("library restrictions leaked configuration")
		}
		w.WriteHeader(204)
	}))
	profileTestCall(t, private, "GET", "/api/server-settings", nil, []*http.Cookie{cookie}, nil)
	personal := profileGate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := saveProfilePreferences(r, map[string]string{"theme": "midnight"}); err != nil {
			t.Fatal(err)
		}
		saveProfileFavorite(w, r, "allowed", true)
	}))
	profileTestCall(t, personal, "PUT", "/api/favorite/allowed", nil, []*http.Cookie{cookie}, nil)
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	saved := db.Profiles[p.ID]
	profileMu.Unlock()
	if saved.AllLibraries || !reflect.DeepEqual(saved.Libraries, []string{localLibraryID(root)}) || !saved.Favorites["allowed"] {
		t.Fatal("personal changes overwrote the saved library limits", saved)
	}
	// Editing library grants invalidates the old cookie; a fresh login uses new access.
	updateLibraries([]string{"private-library"})
	if w := profileTestCall(t, gate, "GET", "/download/allowed", nil, []*http.Cookie{cookie}, nil); w.Code != 401 {
		t.Fatal("library edit retained session", w.Code)
	}
	cookie = profileLoginTest(t, p.ID, nil)
	if w := profileTestCall(t, gate, "GET", "/download/allowed", nil, []*http.Cookie{cookie}, nil); w.Code != 404 {
		t.Fatal("old library grant survived", w.Code)
	}
	if w := profileTestCall(t, gate, "GET", "/download/hidden", nil, []*http.Cookie{cookie}, nil); w.Code != 204 {
		t.Fatal("new library grant missing", w.Code)
	}
	updateLibraries(nil)
	if w := profileTestCall(t, gate, "GET", "/download/hidden", nil, []*http.Cookie{cookie}, nil); w.Code != 401 {
		t.Fatal("library removal retained session", w.Code)
	}
	cookie = profileLoginTest(t, p.ID, nil)
	if w := profileTestCall(t, gate, "GET", "/download/hidden", nil, []*http.Cookie{cookie}, nil); w.Code != 404 {
		t.Fatal("removed library access remained active", w.Code)
	}
}

func TestProfileLibrariesLegacyMigrationBackupValidationAndRecovery(t *testing.T) {
	setupFreshServer(t)
	profileAttempts = map[string]pinBudget{}
	p := createProfileForTest(t, "Backup", []string{"child"})
	profileMu.Lock()
	db, _ := readProfileDBLocked()
	legacy := cloneProfileDB(db)
	profileMu.Unlock()
	legacy.GroupDefaultsVersion = 1
	legacy.Groups = map[string]familyGroup{
		"g-shared": {ID: "g-shared", Name: "Shared", Roles: []string{"child"}, LibraryPolicy: "selected", Libraries: []string{"a", "offline-library"}},
	}
	p.Groups = []string{"g-shared"}
	p.Roles = nil
	p.InheritLibraries = true
	p.AllLibraries = false
	p.Libraries = []string{"a", "b"}
	legacy.Profiles[p.ID] = p

	for _, pass := range []string{"", "Recovery1!"} {
		keyHeader := ""
		if pass != "" {
			keyHeader = base64.StdEncoding.EncodeToString([]byte(pass))
		}
		backup := sealLegacyBackupForTest(t, cloneProfileDB(legacy), pass)
		restored, err := decodeProfilesBackup(backup, keyHeader)
		if err != nil {
			t.Fatal(err)
		}
		if len(restored.Groups) != 0 || restored.Profiles[p.ID].InheritLibraries || restored.Profiles[p.ID].AllLibraries || !reflect.DeepEqual(restored.Profiles[p.ID].Libraries, []string{"a"}) || !reflect.DeepEqual(restored.Profiles[p.ID].Roles, []string{"child"}) {
			t.Fatalf("legacy backup did not migrate library intersection cleanly: %+v", restored.Profiles[p.ID])
		}
		// Apply through the archive restore handler, not just the decoder.
		archive := restoreZIP(t, map[string][]byte{"family-profiles.enc.json": backup})
		w := httptest.NewRecorder()
		r := httptest.NewRequest("POST", "/api/library-restore", bytes.NewReader(archive))
		r.Header.Set("X-GameShelf-Backup-Key", keyHeader)
		handleLibraryRestore(w, r)
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		var summary struct{ SHA256 string }
		json.Unmarshal(w.Body.Bytes(), &summary)
		r = httptest.NewRequest("POST", "/api/library-restore?apply=1&profiles=1", bytes.NewReader(archive))
		profileSessions["old-session"] = profileSession{Home: settingsHome, Profile: p.ID}
		r.Header.Set("X-Preview-SHA256", summary.SHA256)
		r.Header.Set("X-GameShelf-Backup-Key", keyHeader)
		w = httptest.NewRecorder()
		handleLibraryRestore(w, r)
		if w.Code != 200 {
			t.Fatal(w.Code, w.Body.String())
		}
		if len(profileSessions) != 0 {
			t.Fatal("restore retained stale profile sessions")
		}
		profileMu.Lock()
		recovered, err := readProfileDBLocked()
		actual := cloneProfileDB(recovered)
		profileMu.Unlock()
		if err != nil || len(actual.Groups) != 0 || actual.Profiles[p.ID].InheritLibraries || !reflect.DeepEqual(actual.Profiles[p.ID].Libraries, []string{"a"}) {
			t.Fatal("archive recovery lost migrated assignments", err, actual.Profiles[p.ID])
		}
	}
	direct := defaultProfileDB()
	p.InheritLibraries = false
	p.Groups = nil
	p.Roles = []string{"child"}
	direct.Profiles[p.ID] = p
	data, _ := json.Marshal(direct)
	if err := os.WriteFile(profilePath(), data, 0600); err != nil {
		t.Fatal(err)
	}
	profileCache = nil
	profileMu.Lock()
	migrated, err := readProfileDBLocked()
	profileMu.Unlock()
	if err != nil || !reflect.DeepEqual(migrated.Profiles[p.ID], p) {
		t.Fatal("direct library limits changed", err)
	}
	for _, bad := range []familyGroup{
		{ID: "g-bad", Name: "Bad", Roles: []string{"child"}, LibraryPolicy: "typo"},
		{ID: "g-bad", Name: "Bad", Roles: []string{"child"}, LibraryPolicy: "selected", Libraries: []string{"bad\nID"}},
		{ID: "g-guardians", Name: "Guardians", Roles: []string{"administrator"}, LibraryPolicy: "selected"},
	} {
		invalid := cloneProfileDB(direct)
		invalid.Groups = map[string]familyGroup{bad.ID: bad}
		if validateProfileDB(invalid) == nil {
			t.Fatal("invalid assignment accepted by validateProfileDB", bad)
		}
		if prepareProfileDB(cloneProfileDB(invalid)) == nil {
			t.Fatal("invalid assignment accepted by prepareProfileDB", bad)
		}
		data, _ := json.Marshal(protectedProfiles{Version: 2, Plain: invalid})
		if _, err := decodeProfilesBackup(data, ""); err == nil {
			t.Fatal("invalid backup accepted")
		}
	}
}
