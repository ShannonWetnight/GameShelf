package main

import (
	"net/http"
	"strings"
)

type settingsOpPolicy uint8

const (
	settingsOpNever settingsOpPolicy = iota
	settingsOpAlways
	settingsOpPutOnly
	settingsOpWhenActions
)

type memberAccessPolicy uint8

const (
	memberOwnerOnly memberAccessPolicy = iota
	memberReadOnly
	memberPostOnly
	memberSelfProfile
	memberReadNoQuery
	memberGames
)

type routeSpec struct {
	pattern    string
	handler    http.HandlerFunc
	jsonBody   bool
	settingsOp settingsOpPolicy
	member     memberAccessPolicy
}

func (s routeSpec) isSettingsOp(r *http.Request, actionCount int) bool {
	switch s.settingsOp {
	case settingsOpAlways:
		return true
	case settingsOpPutOnly:
		return r.Method == http.MethodPut
	case settingsOpWhenActions:
		return actionCount > 0
	default:
		return false
	}
}

func (s routeSpec) memberAllowed(r *http.Request) bool {
	read := r.Method == http.MethodGet || r.Method == http.MethodHead
	switch s.member {
	case memberReadOnly:
		return read
	case memberPostOnly:
		return r.Method == http.MethodPost
	case memberSelfProfile:
		return read || r.Method == http.MethodPut
	case memberReadNoQuery:
		return read && r.URL.RawQuery == ""
	case memberGames:
		return read && !r.URL.Query().Has("forceRefresh")
	default:
		return false
	}
}

// Single declarative route table for mux registration, JSON-body gating,
// settings-operation classification, and mTLS member eligibility. Unlisted or
// default-member routes remain owner-only.
var appRoutes = []routeSpec{
	{pattern: "/api/profiles", handler: handleProfiles, member: memberReadNoQuery},
	{pattern: "/api/profiles/login", handler: handleProfileLogin, member: memberPostOnly},
	{pattern: "/api/profiles/logout", handler: handleProfileLogout, member: memberPostOnly},
	{pattern: "/api/profiles/catalog", handler: handleProfileCatalog},
	{pattern: "/api/profiles/self", handler: handleProfileSelf, member: memberSelfProfile},
	{pattern: "/api/profiles/self/open", handler: handleProfileSelf, member: memberPostOnly},
	{pattern: "/api/access", handler: handleAccess, jsonBody: true, member: memberReadNoQuery},
	{pattern: "/api/access/leave", handler: handleAccessLeave, jsonBody: true},
	{pattern: "/api/access/unlock", handler: handleAccessUnlock, jsonBody: true, member: memberPostOnly},
	{pattern: "/api/access/enter", handler: handleAccessEnter, jsonBody: true},
	{pattern: "/api/health", handler: handleHealth, settingsOp: settingsOpAlways},
	{pattern: "/api/health/check", handler: handleHealth, settingsOp: settingsOpAlways},
	{pattern: "/api/games", handler: handleGames, member: memberGames},
	{pattern: "/api/stats", handler: handleStats, member: memberReadOnly},
	{pattern: "/api/game-files/", handler: handleGameFiles, member: memberReadOnly},
	{pattern: "/api/game-file/", handler: handleGameFileDownload, member: memberReadOnly},
	{pattern: "/api/version", handler: handleVersion, member: memberReadOnly},
	{pattern: "/api/library-backup", handler: handleLibraryBackup, settingsOp: settingsOpAlways},
	{pattern: "/api/library-restore", handler: handleLibraryRestore, settingsOp: settingsOpAlways},
	{pattern: "/api/covers/", handler: handleCoverUpload},
	{pattern: "/api/cover-source/", handler: handleCoverSource},
	{pattern: "/api/game-title/", handler: handleGameTitle},
	{pattern: "/api/favorite/", handler: handleFavorite, jsonBody: true},
	{pattern: "/api/cover-fit/", handler: handleCoverFit},
	{pattern: "/api/settings-events", handler: handleSettingsEvent, jsonBody: true, settingsOp: settingsOpWhenActions},
	{pattern: "/api/setup/restart", handler: handleSetupRestart, settingsOp: settingsOpAlways},
	{pattern: "/api/metadata-reset/", handler: handleMetadataReset, jsonBody: true},
	{pattern: "/api/setup", handler: handleSetup, member: memberReadOnly},
	{pattern: "/api/network-test", handler: handleNetworkTest, settingsOp: settingsOpAlways},
	{pattern: "/api/source-status", handler: handleSourceStatus},
	{pattern: "/api/libraries", handler: handleLibraryView, member: memberReadOnly},
	{pattern: "/api/library-folders", handler: handleLibraryFolders, settingsOp: settingsOpAlways},
	{pattern: "/api/server-settings", handler: handleServerSettings, jsonBody: true, settingsOp: settingsOpPutOnly},
	{pattern: "/api/server-settings/reset", handler: handleResetServerSettings, settingsOp: settingsOpAlways},
	{pattern: "/api/server-settings/revert", handler: handleRevertSettings, settingsOp: settingsOpAlways},
	{pattern: "/api/logs", handler: handleLogs, settingsOp: settingsOpAlways},
	{pattern: "/download/", handler: handleDownload, member: memberReadOnly},
	{pattern: "/download-cart", handler: handleDownloadCart, member: memberReadOnly},
	{pattern: "/download-playlist", handler: handleDownloadCart, member: memberReadOnly},
	{pattern: "/covers/", handler: handleCover, member: memberReadOnly},
}

var (
	exactAppRoutes  map[string]routeSpec
	prefixAppRoutes []routeSpec
)

func init() {
	exactAppRoutes = make(map[string]routeSpec, len(appRoutes))
	for _, spec := range appRoutes {
		if strings.HasSuffix(spec.pattern, "/") {
			prefixAppRoutes = append(prefixAppRoutes, spec)
		} else {
			exactAppRoutes[spec.pattern] = spec
		}
	}
}

func registerAppRoutes(mux *http.ServeMux) {
	for _, spec := range appRoutes {
		mux.HandleFunc(spec.pattern, spec.handler)
	}
}

func lookupRoute(path string) (routeSpec, bool) {
	if spec, ok := exactAppRoutes[path]; ok {
		return spec, true
	}
	for _, spec := range prefixAppRoutes {
		if strings.HasPrefix(path, spec.pattern) {
			return spec, true
		}
	}
	return routeSpec{}, false
}
