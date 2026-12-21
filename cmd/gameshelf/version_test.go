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

func TestVersionJumpComparison(t *testing.T) {
	cases := []struct {
		prev, curr string
		want       bool
	}{
		{"v2.1.3", "v2.2.0", true},
		{"v2.1", "v2.2.0", true},
		{"v2.0", "v2.2.0", true},
		{"v1.0", "v2.2.0", true},
		{"v2.2.0", "v2.2.1", true},
		{"v2.2.0", "v2.10.0", true},
		{"v2.9.9", "v3.0.0", true},
		{"legacy", "v2.2.0", true},
		{"legacy", "edge-20261220-100.1-abcdef123456", true},
		{"edge-20261219-99.1-abcdef123456", "edge-20261220-100.1-fedcba654321", true},
		{"edge-20261220-100.1-abcdef123456", "edge-20261220-100.2-abcdef123456", true},
		{"edge-20261220-100.1-abcdef123456", "v2.2.0", true},
		{"v2.1.3", "edge-20261220-100.1-abcdef123456", true},
		// Equal, rollback, empty, or non-release versions must never trigger.
		{"v2.2.0", "v2.2.0", false},
		{"v2.2.0", "v2.1.3", false},
		{"v2.10.0", "v2.2.0", false},
		{"edge-20261220-100.2-abcdef123456", "edge-20261220-100.1-abcdef123456", false},
		{"", "v2.2.0", false},
		{"v2.1.3", "Development", false},
		{"v2.1.3", "test", false},
		{"v2.1.3", "v02.2.0", false},
	}
	for _, tc := range cases {
		if got := isVersionJumpForward(tc.prev, tc.curr); got != tc.want {
			t.Errorf("isVersionJumpForward(%q, %q) = %v, want %v", tc.prev, tc.curr, got, tc.want)
		}
	}
}

func TestReleaseNotesDecodingAndVersionUpgradeLifecycle(t *testing.T) {
	prevVer, prevChan, prevNotes := buildVersion, buildChannel, buildReleaseNotesB64
	t.Cleanup(func() {
		buildVersion, buildChannel, buildReleaseNotesB64 = prevVer, prevChan, prevNotes
	})

	notes := "## Changes\n\n- Keep `/data` on persistent storage.\n\n## Added\n\n- Family Profiles.\n"
	buildVersion = "v2.2.0"
	buildChannel = "stable"
	buildReleaseNotesB64 = base64.StdEncoding.EncodeToString([]byte(notes))

	// 1. Fresh install (empty /data, needs setup) must NOT report upgraded.
	root, home := setupFreshServer(t)
	t.Setenv("GAMESHELF_DATA_DIR", home)
	t.Setenv("GAMESHELF_ROOT", "")
	initializeServerSettings()
	w := httptest.NewRecorder()
	handleVersion(w, httptest.NewRequest(http.MethodGet, "/api/version", nil))
	if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("fresh /api/version: status=%d cache=%q", w.Code, w.Header().Get("Cache-Control"))
	}
	var resp versionResponse
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if resp.Version != "v2.2.0" || resp.Channel != "stable" || resp.Upgraded || resp.PreviousVersion != "" {
		t.Fatalf("fresh install unexpectedly marked upgraded: %#v", resp)
	}
	if resp.ReleaseNotes != strings.TrimSpace(notes) {
		t.Fatalf("release notes mismatch: got %q want %q", resp.ReleaseNotes, strings.TrimSpace(notes))
	}

	// 2. Legacy pre-v2.2.0 install (existing server-settings.json without lastVersion) upgrades to v2.2.0.
	legacySettings := serverSettings{
		RootDir:         root,
		RootDirs:        []string{root},
		DataDir:         home,
		RefreshInterval: "168h",
		SetupCompleted:  true,
		SetupStatus:     "complete",
	}
	if err := saveJSONFile(filepath.Join(home, serverSettingsFilename), legacySettings, 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("GAMESHELF_ROOT", root)
	initializeServerSettings()
	w = httptest.NewRecorder()
	handleVersion(w, httptest.NewRequest(http.MethodGet, "/api/version", nil))
	resp = versionResponse{}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if !resp.Upgraded || resp.PreviousVersion != "legacy" {
		t.Fatalf("legacy upgrade not detected: %#v", resp)
	}

	// 3. Restart on the same version preserves upgraded state for browsers that have not opened yet.
	initializeServerSettings()
	w = httptest.NewRecorder()
	handleVersion(w, httptest.NewRequest(http.MethodGet, "/api/version", nil))
	resp = versionResponse{}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if !resp.Upgraded || resp.PreviousVersion != "legacy" {
		t.Fatalf("restart on same version lost upgraded state: %#v", resp)
	}

	// 4. Subsequent forward jump v2.2.0 -> v2.3.0 records exact previous version.
	buildVersion = "v2.3.0"
	initializeServerSettings()
	w = httptest.NewRecorder()
	handleVersion(w, httptest.NewRequest(http.MethodGet, "/api/version", nil))
	resp = versionResponse{}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if !resp.Upgraded || resp.PreviousVersion != "v2.2.0" {
		t.Fatalf("forward jump v2.2.0->v2.3.0 not detected: %#v", resp)
	}

	// 5. Rollback v2.3.0 -> v2.2.0 must NOT report upgraded and must retain v2.3.0 high-water mark.
	buildVersion = "v2.2.0"
	initializeServerSettings()
	w = httptest.NewRecorder()
	handleVersion(w, httptest.NewRequest(http.MethodGet, "/api/version", nil))
	resp = versionResponse{}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if resp.Upgraded || resp.PreviousVersion != "" {
		t.Fatalf("rollback unexpectedly reported upgraded: %#v", resp)
	}
	if configuredSettings.lastVersion != "v2.3.0" {
		t.Fatalf("rollback lowered lastVersion to %q", configuredSettings.lastVersion)
	}

	// 6. Legacy install with only library-state.json (no server-settings.json) and mounted library.
	legacyHome := t.TempDir()
	if err := os.WriteFile(filepath.Join(legacyHome, libraryStateFilename), []byte(`{"version":1,"firstSeen":{}}`), 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("GAMESHELF_DATA_DIR", legacyHome)
	t.Setenv("GAMESHELF_ROOT", root)
	buildVersion = "v2.2.0"
	initializeServerSettings()
	w = httptest.NewRecorder()
	handleVersion(w, httptest.NewRequest(http.MethodGet, "/api/version", nil))
	resp = versionResponse{}
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	if !resp.Upgraded || resp.PreviousVersion != "legacy" {
		t.Fatalf("legacy library-state upgrade not detected: %#v", resp)
	}

	// 7. PUT /api/server-settings must reject private version fields and preserve stored state.
	putBody := strings.NewReader(`{"lastVersion":"v1.0.0"}`)
	w = httptest.NewRecorder()
	handleServerSettings(w, httptest.NewRequest(http.MethodPut, "/api/server-settings", putBody))
	if w.Code != http.StatusBadRequest {
		t.Fatalf("PUT /api/server-settings accepted private lastVersion: %d", w.Code)
	}
	if configuredSettings.lastVersion != "v2.2.0" || configuredSettings.upgradedTo != "v2.2.0" {
		t.Fatalf("private version state mutated: %+v", configuredSettings)
	}

	// 8. Invalid base64 fails safely to empty release notes.
	buildReleaseNotesB64 = "!!!not-valid-base64!!!"
	if got := releaseNotesText(); got != "" {
		t.Fatalf("invalid base64 decoded to %q", got)
	}
}
