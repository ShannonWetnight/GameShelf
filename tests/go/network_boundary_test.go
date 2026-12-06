package main

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestUnconfirmedNetworkBoundaryNeverStartsConnector(t *testing.T) {
	_, calls := operationFixture(t)
	for _, protocol := range []string{"smb", "nfs", "sftp", "webdav", "ftp", "ftps"} {
		t.Run(protocol, func(t *testing.T) {
			source := operationSource(protocol)
			source.ServerBoundaryConfirmed = false
			for _, operation := range []string{"list", "cat"} {
				cmd, cleanup, err := remoteCommand(context.Background(), source, operation, "Game/file.bin", true, 0, 7)
				cleanup()
				if cmd != nil || err == nil || !strings.Contains(err.Error(), "Network access paused") {
					t.Fatalf("%s was not paused: %v", operation, err)
				}
			}
			if _, err := listRemote(context.Background(), source, true); err == nil || !strings.Contains(err.Error(), "Library Sources") {
				t.Fatalf("scan/health did not preserve recovery guidance: %v", err)
			}
			var output bytes.Buffer
			if err := copyRemote(context.Background(), &output, source, "Game/file.bin", 0, 7); err == nil || output.Len() != 0 {
				t.Fatalf("download was not paused before output: %v", err)
			}
			// SFTP must fail before ssh-keyscan as well as before authenticated IO.
			source.HostKey = ""
			data, err := json.Marshal(source)
			if err != nil {
				t.Fatal(err)
			}
			response := httptest.NewRecorder()
			handleNetworkTest(response, httptest.NewRequest("POST", "/api/network-test", bytes.NewReader(data)))
			if response.Code != 400 || !strings.Contains(response.Body.String(), "Network access paused") {
				t.Fatalf("connection test was not paused: %d %s", response.Code, response.Body.String())
			}
		})
	}
	if _, err := os.Stat(calls); !os.IsNotExist(err) {
		t.Fatalf("unconfirmed source launched a connector: %v", err)
	}
	if len(metadataSlots) != 0 || len(transferSlots) != 0 || len(connectionTestSlots) != 0 {
		t.Fatal("paused source consumed a slot")
	}
}

func TestRemoteReadRejectsEmptyPathAndInvalidRangeBeforeProcesses(t *testing.T) {
	_, calls := operationFixture(t)
	for _, protocol := range []string{"smb", "nfs", "sftp", "webdav", "ftp", "ftps"} {
		for _, input := range []struct {
			path          string
			offset, count int64
		}{
			{"", 0, -1}, {"../outside", 0, 7}, {"Game/file.bin", -1, 7}, {"Game/file.bin", 0, -2},
		} {
			cmd, cleanup, err := remoteCommand(context.Background(), operationSource(protocol), "cat", input.path, false, input.offset, input.count)
			cleanup()
			if cmd != nil || err == nil {
				t.Fatalf("%s accepted invalid read: %+v", protocol, input)
			}
		}
	}
	if _, err := os.Stat(calls); !os.IsNotExist(err) {
		t.Fatalf("invalid read launched a connector: %v", err)
	}
}

func TestUnconfirmedBoundaryHealthExplainsRecoveryWithoutProbe(t *testing.T) {
	setupFreshServer(t)
	rootDir, rootDirs = "", nil
	oldSources, oldProbe := snapshotSources(), healthNetworkList
	t.Cleanup(func() { setActiveSources(oldSources); healthNetworkList = oldProbe })
	source := operationSource("smb")
	source.ID = newSourceID()
	source.ServerBoundaryConfirmed = false
	setActiveSources([]networkSource{source})
	healthNetworkList = func(context.Context, networkSource) ([]remoteItem, error) {
		t.Fatal("unconfirmed health check contacted the server")
		return nil, nil
	}
	resetHealthCache()
	runHealthCheck()
	status := healthSnapshot()
	if len(status.Sources) != 1 || status.Sources[0].State != "critical" || !strings.Contains(status.Sources[0].Message, "Library Sources") {
		t.Fatalf("missing boundary recovery guidance: %+v", status.Sources)
	}
}

func TestRestoreCannotImportNetworkBoundaryConfirmation(t *testing.T) {
	_, data := setupFreshServer(t)
	source := operationSource("smb")
	source.ID = newSourceID()
	source.Password = ""
	settings := serverSettings{DataDir: data, RefreshInterval: "0", Sources: []networkSource{source}}
	contents, err := json.Marshal(settings)
	if err != nil {
		t.Fatal(err)
	}
	backup := restoreZIP(t, map[string][]byte{"server-settings.json": contents})
	sum := sha256.Sum256(backup)
	request := httptest.NewRequest("POST", "/api/library-restore?apply=1&settings=1", bytes.NewReader(backup))
	request.Header.Set("X-Preview-SHA256", hex.EncodeToString(sum[:]))
	response := httptest.NewRecorder()
	handleLibraryRestore(response, request)
	if response.Code != 200 {
		t.Fatalf("restore: %d %s", response.Code, response.Body.String())
	}
	settingsMu.RLock()
	saved := configuredSettings.Sources[0]
	settingsMu.RUnlock()
	if saved.ServerBoundaryConfirmed {
		t.Fatal("restored a confirmation for another server's policy")
	}
	if err := requireNetworkBoundary(snapshotSources()[0]); err == nil {
		t.Fatal("restored source became active without review")
	}
}

func TestChangedSourceCannotReuseAnEarlierCatalogForReads(t *testing.T) {
	_, calls := operationFixture(t)
	oldSources := snapshotSources()
	t.Cleanup(func() { setActiveSources(oldSources) })
	source := operationSource("smb")
	source.ID = newSourceID()
	entry := &gameEntry{NetworkID: source.ID, NetworkIdentity: networkIdentity(source), DirName: "Game",
		Game: Game{ID: "game", Name: "Game"}, RemoteFiles: []remoteItem{{Path: "file.bin", Size: 7}, {Path: "cover.png", Size: 7}}}
	setActiveSources([]networkSource{source})
	if _, err := remoteSourceForEntry(entry); err != nil {
		t.Fatal(err)
	}
	// Mimic a source edit after a handler has copied its catalog entry. Both
	// endpoints are confirmed, so only binding to the indexed identity can block it.
	source.URL = "smb://replacement/games"
	setActiveSources([]networkSource{source})
	response := httptest.NewRecorder()
	serveRemoteFile(response, httptest.NewRequest("GET", "/api/game-file/game?path=file.bin", nil), entry, "file.bin")
	if response.Code != 503 || !strings.Contains(response.Body.String(), "location changed") {
		t.Fatalf("stale file read: %d %s", response.Code, response.Body.String())
	}
	if file, err := remoteCoverFile(context.Background(), entry, "cover.png"); err == nil {
		file.Close()
		t.Fatal("stale artwork used replacement source")
	}
	var output bytes.Buffer
	archive := zip.NewWriter(&output)
	if err := addRemoteGameToZIP(context.Background(), archive, entry, ""); err == nil || output.Len() != 0 {
		t.Fatal("stale ZIP/Playlist used replacement source")
	}
	if _, err := os.Stat(calls); !os.IsNotExist(err) {
		t.Fatalf("stale catalog launched connector: %v", err)
	}
}

func TestNetworkReadIdentityIncludesServerNamespaceAndNotPasswordRotation(t *testing.T) {
	source := operationSource("sftp")
	before := networkIdentity(source)
	for _, change := range []func(*networkSource){
		func(s *networkSource) { s.Username = "other-user" },
		func(s *networkSource) { s.Domain = "other-domain" },
		func(s *networkSource) { s.HostKey = "ssh-ed25519 AQAB" },
	} {
		replacement := source
		change(&replacement)
		if networkIdentity(replacement) == before {
			t.Fatal("server namespace change kept the indexed read identity")
		}
	}
	source.Password = "rotated-fixture-password"
	if networkIdentity(source) != before {
		t.Fatal("password rotation discarded the catalog")
	}
	source = operationSource("nfs")
	before = networkIdentity(source)
	source.UID++
	if networkIdentity(source) == before {
		t.Fatal("NFS identity change reused earlier namespace")
	}
}

func TestLegacyCatalogUpgradeRetainsOnlyOfflineEntries(t *testing.T) {
	source, online := snapshotFixture(t)
	snapshotRefresh(t)
	snapshot, err := readNetworkSnapshot()
	if err != nil {
		t.Fatal(err)
	}
	cached := snapshot.Sources[source.ID]
	cached.Identity = legacyNetworkIdentity(source)
	snapshot.Sources[source.ID] = cached
	contents, err := json.Marshal(snapshot)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dataDir, "network-index.json"), contents, 0600); err != nil {
		t.Fatal(err)
	}
	*online = false
	source.ServerBoundaryConfirmed = false
	setActiveSources([]networkSource{source})
	snapshotRestart()
	snapshotRefresh(t)
	entry := snapshotOnlyGame(t)
	if !entry.Game.Unavailable || entry.NetworkIdentity != networkIdentity(source) {
		t.Fatal("legacy catalog did not migrate as offline data")
	}
	response := httptest.NewRecorder()
	if !rejectUnavailableNetwork(response, httptest.NewRequest("GET", "/download/"+entry.Game.ID, nil), entry) || response.Code != 503 {
		t.Fatal("legacy offline catalog authorized a download")
	}
}

func TestNetworkCoverCacheDoesNotCrossAccountNamespaces(t *testing.T) {
	setupFreshServer(t)
	operationFixture(t)
	oldSources := snapshotSources()
	t.Cleanup(func() { setActiveSources(oldSources) })
	source := operationSource("smb")
	source.ID = newSourceID()
	entry := &gameEntry{NetworkID: source.ID, NetworkIdentity: networkIdentity(source), DirName: "Game",
		RemoteFiles: []remoteItem{{Path: "cover.png", Size: 7}}}
	setActiveSources([]networkSource{source})
	file, err := remoteCoverFile(context.Background(), entry, "cover.png")
	if err != nil {
		t.Fatal(err)
	}
	file.Close()
	// Same source ID, folder, size, and modtime; the account selects a new
	// server-side namespace. Its offline cover must not use the prior account's art.
	source.Username = "another-library-user"
	setActiveSources([]networkSource{source})
	entry.NetworkIdentity = networkIdentity(source)
	entry.Game.Unavailable = true
	if file, err := remoteCoverFile(context.Background(), entry, "cover.png"); err == nil {
		file.Close()
		t.Fatal("cached artwork crossed account namespaces")
	}
}
