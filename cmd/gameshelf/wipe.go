package main

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
)

// Read the current setting again under accessConfigMu at entry and confirmation.
// A retained Guardian credential alone does not protect a shared shelf.
func wipeRequiresPIN() bool {
	profileMu.Lock()
	defer profileMu.Unlock()
	db, err := readProfileDBLocked()
	return err != nil || db.Enabled
}

// Destructive confirmations use a new, single-use PIN permit. Remembered
// grants and open-menu leases never satisfy this check.
func checkFreshPIN(w http.ResponseWriter, r *http.Request, actions []string) bool {
	_, configured, err := currentAccessPolicy()
	if err != nil {
		writeAccessError(w, 503, "access_unavailable", nil, "Guardian PIN is unavailable.")
		return false
	}
	if !configured {
		writeAccessError(w, 428, "pin_setup_required", actions, "Create a Guardian PIN before continuing.")
		return false
	}
	if usePINPermit(w, r, actions) {
		return true
	}
	writeAccessError(w, 423, "pin_required", actions, "Enter your Guardian PIN for this action.")
	return false
}

func approvedGuardianID(r *http.Request) string {
	approved, ok := r.Context().Value(pinRequestKey{}).(pinApproval)
	if !ok || approved.Session == nil {
		return ""
	}
	accessMu.Lock()
	id := approved.Session.GuardianID
	accessMu.Unlock()
	if id == "guardian-1" || id == "guardian-2" {
		return id
	}
	return ""
}

// Stage only known application-owned paths beneath the original data home.
// A rename failure is rolled back before anything is deleted. OpenRoot keeps
// symlinks from turning a Wipe into deletion of games or unrelated host files.
func wipeOwnedState(defaults serverSettings) error {
	home, err := os.OpenRoot(settingsHome)
	if err != nil {
		return err
	}
	defer home.Close()
	key, err := randomKey()
	if err != nil {
		return err
	}
	stage := ".gameshelf-wipe-" + key
	if err = home.Mkdir(stage, 0700); err != nil {
		return err
	}
	type movedPath struct{ from, to string }
	var moved []movedPath
	rollback := func() {
		for i := len(moved) - 1; i >= 0; i-- {
			home.Rename(moved[i].to, moved[i].from)
		}
		home.RemoveAll(stage)
	}
	settingsMu.RLock()
	pending := configuredSettings.DataDir
	settingsMu.RUnlock()
	seen := map[string]bool{}
	for _, directory := range []string{settingsHome, dataDir, pending} {
		if directory == "" {
			continue
		}
		relative, e := filepath.Rel(settingsHome, directory)
		if e != nil || (!filepath.IsLocal(relative) && relative != ".") {
			rollback()
			return errors.New("saved data must remain inside the GameShelf data home")
		}
		for _, name := range ownedStateNames {
			source := filepath.Join(relative, name)
			if seen[source] {
				continue
			}
			seen[source] = true
			if _, e = home.Lstat(source); os.IsNotExist(e) {
				continue
			} else if e != nil {
				rollback()
				return e
			}
			destination := filepath.Join(stage, strconv.Itoa(len(moved)))
			if e = home.Rename(source, destination); e != nil {
				rollback()
				return e
			}
			moved = append(moved, movedPath{source, destination})
		}
	}
	if err = saveServerSettings(defaults); err != nil {
		rollback()
		return err
	}
	if err = home.RemoveAll(stage); err != nil {
		return errors.New("settings cleared, but old application data could not be completely removed; check data storage permissions")
	}
	return nil
}

func performGameOver(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" {
		http.Error(w, "method not allowed", 405)
		return
	}
	accessConfigMu.Lock()
	defer accessConfigMu.Unlock()
	if !checkAccess(w, r, resetAccessActions()) {
		return
	}
	if wipeRequiresPIN() && !hasWipeLease(r) && !checkFreshPIN(w, r, resetAccessActions()) {
		return
	}
	var confirmation struct {
		Confirm           string
		AcknowledgeBackup bool
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&confirmation) != nil || decoder.Decode(new(any)) != io.EOF || confirmation.Confirm != "Game Over" || !confirmation.AcknowledgeBackup {
		http.Error(w, "Confirm the backup reminder and Wipe before continuing.", 400)
		return
	}
	setupMu.Lock()
	defer setupMu.Unlock()
	libraryRuntimeMu.Lock()
	defer libraryRuntimeMu.Unlock()
	refreshMu.Lock()
	defer refreshMu.Unlock()
	profileMu.Lock()
	defer profileMu.Unlock()
	defaults := defaultServerSettings()
	defaults.DataDir = settingsHome
	defaults.SetupStatus = "pending"
	defaults.SetupCompleted = false
	defaults.Access = nil
	stampCurrentVersion(&defaults)
	if err := wipeOwnedState(defaults); err != nil {
		http.Error(w, err.Error(), 503)
		return
	}
	resetProfileStateLocked()
	resetAccessRuntimeState()
	resetLibraryRuntimeLocked(settingsHome)
	resetNetworkRuntimeState()
	resetManualRefreshState(settingsHome)
	resetHealthState()
	applicationLogs.Clear()
	setupRequired.Store(true)
	notifyRefreshSchedule()
	notifyHealthSchedule()
	for _, name := range []string{"gameshelf-family", "gameshelf-profile", "gameshelf-once", "gameshelf-profile-edit"} {
		path := "/"
		if name == "gameshelf-profile-edit" {
			path = "/api/profiles"
		}
		http.SetCookie(w, &http.Cookie{Name: name, Value: "", Path: path, MaxAge: -1, HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: r.TLS != nil})
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]bool{"wiped": true, "setupRequired": true})
}
