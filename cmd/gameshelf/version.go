package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"unicode/utf8"
)

var buildReleaseNotesB64 = ""

type versionResponse struct {
	Version         string `json:"version"`
	Channel         string `json:"channel"`
	ReleaseNotes    string `json:"releaseNotes,omitempty"`
	Upgraded        bool   `json:"upgraded,omitempty"`
	PreviousVersion string `json:"previousVersion,omitempty"`
}

func releaseNotesText() string {
	encoded := strings.TrimSpace(buildReleaseNotesB64)
	if encoded == "" {
		return ""
	}
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil || !utf8.Valid(raw) {
		return ""
	}
	text := strings.ReplaceAll(string(raw), "\r\n", "\n")
	text = strings.ReplaceAll(text, "\r", "\n")
	return strings.TrimSpace(text)
}

func parseVersionPart(part string) (int, bool) {
	if part == "" || (len(part) > 1 && part[0] == '0') {
		return 0, false
	}
	for i := 0; i < len(part); i++ {
		if part[i] < '0' || part[i] > '9' {
			return 0, false
		}
	}
	n, err := strconv.Atoi(part)
	return n, err == nil && n >= 0
}

func parseStableVersion(version string) ([3]int, bool) {
	var parsed [3]int
	v := strings.TrimSpace(version)
	if !strings.HasPrefix(v, "v") {
		return parsed, false
	}
	parts := strings.Split(v[1:], ".")
	if len(parts) < 2 || len(parts) > 3 {
		return parsed, false
	}
	for i, part := range parts {
		n, ok := parseVersionPart(part)
		if !ok {
			return parsed, false
		}
		parsed[i] = n
	}
	return parsed, true
}

func parseEdgeVersion(version string) ([3]int, bool) {
	var parsed [3]int
	v := strings.TrimSpace(version)
	if !strings.HasPrefix(v, "edge-") {
		return parsed, false
	}
	parts := strings.Split(v[len("edge-"):], "-")
	if len(parts) != 3 || len(parts[0]) != 8 || parts[2] == "" {
		return parsed, false
	}
	for i := 0; i < len(parts[0]); i++ {
		if parts[0][i] < '0' || parts[0][i] > '9' {
			return parsed, false
		}
	}
	for i := 0; i < len(parts[2]); i++ {
		c := parts[2][i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return parsed, false
		}
	}
	runParts := strings.Split(parts[1], ".")
	if len(runParts) != 2 {
		return parsed, false
	}
	date, err := strconv.Atoi(parts[0])
	if err != nil {
		return parsed, false
	}
	runID, ok1 := parseVersionPart(runParts[0])
	attempt, ok2 := parseVersionPart(runParts[1])
	if !ok1 || !ok2 {
		return parsed, false
	}
	parsed = [3]int{date, runID, attempt}
	return parsed, true
}

func isReleaseVersion(version string) bool {
	if _, ok := parseStableVersion(version); ok {
		return true
	}
	_, ok := parseEdgeVersion(version)
	return ok
}

func compareTuples(a, b [3]int) int {
	for i := 0; i < 3; i++ {
		if a[i] < b[i] {
			return -1
		}
		if a[i] > b[i] {
			return 1
		}
	}
	return 0
}

func isVersionJumpForward(previous, current string) bool {
	prev := strings.TrimSpace(previous)
	curr := strings.TrimSpace(current)
	if !isReleaseVersion(curr) || prev == "" || prev == curr {
		return false
	}
	if prev == "legacy" {
		return true
	}
	if pStable, pOK := parseStableVersion(prev); pOK {
		if cStable, cOK := parseStableVersion(curr); cOK {
			return compareTuples(cStable, pStable) > 0
		}
		_, cEdge := parseEdgeVersion(curr)
		return cEdge
	}
	if pEdge, pOK := parseEdgeVersion(prev); pOK {
		if cEdge, cOK := parseEdgeVersion(curr); cOK {
			return compareTuples(cEdge, pEdge) > 0
		}
		_, cStable := parseStableVersion(curr)
		return cStable
	}
	return false
}

func hasPriorDataFiles(dir string) bool {
	if strings.TrimSpace(dir) == "" {
		return false
	}
	for _, name := range ownedStateNames {
		if name == serverSettingsFilename {
			continue
		}
		if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
			return true
		}
	}
	return false
}

func reconcileReleaseVersion(value *serverSettings, hadPriorState bool) bool {
	curr := strings.TrimSpace(buildVersion)
	if !isReleaseVersion(curr) {
		return false
	}
	if value.lastVersion == "" {
		if hadPriorState {
			value.upgradedFrom = "legacy"
			value.upgradedTo = curr
			value.lastVersion = curr
			return true
		}
		value.lastVersion = curr
		value.upgradedFrom = ""
		value.upgradedTo = ""
		return false
	}
	if isVersionJumpForward(value.lastVersion, curr) {
		value.upgradedFrom = value.lastVersion
		value.upgradedTo = curr
		value.lastVersion = curr
		return true
	}
	return false
}

func stampCurrentVersion(value *serverSettings) {
	curr := strings.TrimSpace(buildVersion)
	if isReleaseVersion(curr) {
		value.lastVersion = curr
	} else {
		value.lastVersion = ""
	}
	value.upgradedFrom = ""
	value.upgradedTo = ""
}

func handleVersion(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	settingsMu.RLock()
	upgradedFrom := configuredSettings.upgradedFrom
	upgradedTo := configuredSettings.upgradedTo
	settingsMu.RUnlock()

	curr := strings.TrimSpace(buildVersion)
	upgraded := isReleaseVersion(curr) && upgradedTo == curr && !setupRequired.Load()
	payload := versionResponse{
		Version:      buildVersion,
		Channel:      buildChannel,
		ReleaseNotes: releaseNotesText(),
		Upgraded:     upgraded,
	}
	if upgraded && upgradedFrom != "" {
		payload.PreviousVersion = upgradedFrom
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if err := json.NewEncoder(w).Encode(payload); err != nil {
		logEvent("errors", "encode version: %v", err)
	}
}
