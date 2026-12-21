package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"maps"
	"net/http"
)

// Keep the local baseline in the same atomic write as setup completion. Never
// accept it from a settings request or include it in a portable backup.
type storedSettings struct {
	serverSettings
	Onboarding   json.RawMessage `json:"onboardingDefaults,omitempty"`
	LastVersion  string          `json:"lastVersion,omitempty"`
	UpgradedFrom string          `json:"upgradedFrom,omitempty"`
	UpgradedTo   string          `json:"upgradedTo,omitempty"`
}

type onboardingDefaults struct {
	RefreshInterval string            `json:"refreshInterval"`
	Verbose         bool              `json:"verbose"`
	LogOptions      *logOptions       `json:"logOptions"`
	Health          *healthOptions    `json:"health"`
	Preferences     map[string]string `json:"preferences"`
}

func (s serverSettings) forStorage() storedSettings {
	return storedSettings{s, s.onboarding, s.lastVersion, s.upgradedFrom, s.upgradedTo}
}

func (s serverSettings) resettableSettings() onboardingDefaults {
	return onboardingDefaults{s.RefreshInterval, s.Verbose, normalizeLogOptions(s.LogOptions), normalizeHealthOptions(s.Health), maps.Clone(s.Preferences)}
}

func (s *serverSettings) captureOnboarding() {
	if len(s.onboarding) == 0 {
		s.onboarding, _ = json.Marshal(s.resettableSettings())
	}
}

func handleRevertSettings(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet && r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	setupMu.Lock()
	defer setupMu.Unlock()
	settingsMu.RLock()
	current := configuredSettings
	settingsMu.RUnlock()
	var target onboardingDefaults
	if setupRequired.Load() || json.Unmarshal(current.onboarding, &target) != nil ||
		target.LogOptions == nil || target.Health == nil || !validRefreshInterval(target.RefreshInterval) ||
		validateHealthOptions(target.Health) != nil || validatePreferences(target.Preferences) != nil {
		http.Error(w, "No saved first-time setup defaults are available. You can still adjust settings individually.", http.StatusConflict)
		return
	}
	before := current.resettableSettings()
	contents, _ := json.Marshal([]onboardingDefaults{before, target})
	revision := fmt.Sprintf(`"%x"`, sha256.Sum256(contents))
	if r.Method == http.MethodGet {
		w.Header().Set("ETag", revision)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(target)
		return
	}
	if r.Header.Get("If-Match") != revision {
		http.Error(w, "Settings changed. Close this dialog and review the defaults again.", http.StatusPreconditionFailed)
		return
	}
	next := current
	next.RefreshInterval, next.Verbose = target.RefreshInterval, target.Verbose
	next.LogOptions, next.Health, next.Preferences = target.LogOptions, target.Health, target.Preferences
	// The sources are already sealed. Do not reprocess credentials or rescan.
	if err := persistServerSettings(next); err != nil {
		http.Error(w, "Could not save settings. Check storage permissions and library availability, then try again.", http.StatusServiceUnavailable)
		return
	}
	notifyRefreshSchedule()
	notifyHealthSchedule()
	logServerSettingsChanges(current, next)
	w.WriteHeader(http.StatusNoContent)
}
