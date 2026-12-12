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
	"time"
)

func TestNetworkOperationsWorkWithoutBoundaryConfirmation(t *testing.T) {
	operationFixture(t)
	for _, protocol := range []string{"smb", "nfs", "sftp", "webdav", "ftp", "ftps"} {
		t.Run(protocol, func(t *testing.T) {
			source := operationSource(protocol)
			source.ServerBoundaryConfirmed = false
			for _, operation := range []string{"list", "cat"} {
				cmd, cleanup, err := remoteCommand(context.Background(), source, operation, "Game/file.bin", true, 0, 7)
				cleanup()
				if cmd == nil || err != nil {
					t.Fatalf("%s failed without boundary confirmation: %v", operation, err)
				}
			}
			if items, err := listRemote(context.Background(), source, true); err != nil || len(items) == 0 {
				t.Fatalf("listRemote failed without boundary confirmation: %v", err)
			}
			var output bytes.Buffer
			if err := copyRemote(context.Background(), &output, source, "Game/file.bin", 0, 7); err != nil || output.Len() == 0 {
				t.Fatalf("copyRemote failed without boundary confirmation: %v", err)
			}
			for _, confirmed := range []bool{false, true} {
				source.ServerBoundaryConfirmed = confirmed
				data, err := json.Marshal(source)
				if err != nil {
					t.Fatal(err)
				}
				response := httptest.NewRecorder()
				handleNetworkTest(response, httptest.NewRequest("POST", "/api/network-test", bytes.NewReader(data)))
				if response.Code != 200 {
					t.Fatalf("connection test (confirmed=%v) failed: %d %s", confirmed, response.Code, response.Body.String())
				}
			}
		})
	}
	if len(metadataSlots) != 0 || len(transferSlots) != 0 || len(connectionTestSlots) != 0 {
		t.Fatal("completed network operations leaked a slot")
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

func TestHealthCheckRunsWithoutBoundaryConfirmation(t *testing.T) {
	setupFreshServer(t)
	rootDir, rootDirs = "", nil
	oldSources, oldProbe := snapshotSources(), healthNetworkList
	t.Cleanup(func() { setActiveSources(oldSources); healthNetworkList = oldProbe })
	source := operationSource("smb")
	source.ID = newSourceID()
	source.ServerBoundaryConfirmed = false
	setActiveSources([]networkSource{source})
	probed := false
	healthNetworkList = func(context.Context, networkSource) ([]remoteItem, error) {
		probed = true
		return []remoteItem{{Path: "Game", IsDir: true}}, nil
	}
	resetHealthCache()
	runHealthCheck()
	status := healthSnapshot()
	if !probed || len(status.Sources) != 1 || status.Sources[0].State != "healthy" || status.Sources[0].Games != 1 {
		t.Fatalf("health check did not run cleanly without boundary confirmation: probed=%v status=%+v", probed, status.Sources)
	}
}

func TestRestoreAcceptsLegacyBoundaryConfirmationFieldWithoutGating(t *testing.T) {
	_, data := setupFreshServer(t)
	operationFixture(t)
	oldSources := snapshotSources()
	t.Cleanup(func() { setActiveSources(oldSources) })
	source := operationSource("smb")
	source.ID = newSourceID()
	source.Password = ""
	source.ServerBoundaryConfirmed = true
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
	deadline := time.Now().Add(5 * time.Second)
	for {
		scanProgressMu.Lock()
		busy := scanBusy
		scanProgressMu.Unlock()
		if !busy {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("restore scan did not finish")
		}
		time.Sleep(time.Millisecond)
	}
	libraryRuntimeMu.Lock()
	libraryRuntimeMu.Unlock()
	if response.Code != 200 {
		t.Fatalf("restore: %d %s", response.Code, response.Body.String())
	}
	if items, err := listRemote(context.Background(), snapshotSources()[0], true); err != nil || len(items) == 0 {
		t.Fatalf("restored source failed without boundary confirmation: %v", err)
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
