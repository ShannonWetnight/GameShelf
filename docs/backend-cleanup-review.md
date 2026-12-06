# Backend Codebase Cleanup Implementation & Verification Record

Date: 2026-12-06
Branch: `edge` (uncommitted working tree atop prior test-relocation and promotion cleanup; no commit, push, merge, or deploy performed)
Reference audit: [docs/codebase-review.md](codebase-review.md)
Scope: Root production Go modules (`*.go`), `Dockerfile` build wiring, and backend Go tests (`tests/go/**`). Frontend (`web/**`), JS tests (`tests/*.test.cjs`), and the six queued profile issues were intentionally untouched.

---

## Finding Disposition Summary

| ID | Status | Scope & Rationale |
| --- | --- | --- |
| **CW-03** | **Addressed** | Collapsed 8 telescoping backup wrappers into one `backupOptions` struct + `prepareLibraryBackup(opts)` / `writeLibraryBackup(dst, opts)`. Deleted uncalled `writeLibraryState`, test-only `readLibraryState` (callers now use `readLibraryMetadata()`), and single-line pass-through `embedSubFS` (callers now use `fs.Sub(webFS, "web")`). |
| **CW-04** | **Addressed** | Removed dead `guardianProfilePicker` and its unreachable branch in `profiles.go`. Moved test-only `autoGuardianProfile` out of production `profile_guardian.go` into `tests/go/profile_guardian_test.go` so it never promotes to `main`. Removed stale direct self-check of `autoGuardianProfile` from `tests/go/guardian_v2_test.go` (`TestInitialGuardianCreationIssuesMenuLeaseWithoutAutoProfile` retains the real HTTP lease/no-auto-profile assertions). |
| **CW-05** | **Addressed** | Added shared persistence module `storage.go` with `writeTempFile`, `atomicWriteFile`, and `saveJSONFile`. Unified `writeLibraryMetadata`, `saveServerSettings`, `writeNetworkSnapshot`, and all former `savePrivateJSON` callers (`access.go`, `guardian_removal.go`, `health.go`, `profiles.go`, `profile_self.go`) behind `0600` mode, `Sync` + `Close` + `Rename`, and temp-file error cleanup. `restore.go` retains its multi-file staging/backup/rollback seam (`applyRestoreFiles` / `rollbackRestore`) while delegating temp-file staging in `stageRestoreFile` to `writeTempFile`. |
| **CW-06** | **Partial (demonstrably safe subset addressed; dynamic action classification intentionally separate)** | **Addressed:** Eliminated redundant `r.Body` buffering in `accessGate` -> `accessRequestActions(r, body)` across `/api/server-settings`, `/api/favorite/`, `/api/metadata-reset/`, and `/api/settings-events` (`accessGate` buffers, validates single JSON document, caps at 512 KiB, and re-wraps once). Added `routes.go` (`appRoutes`, `registerAppRoutes`, `lookupRoute`) co-locating mux registration, `jsonBody` gating, `settingsOp` classification, and `identity.go` `memberRoute` eligibility with a fail-closed owner-only default. **Deferred/Retained separate:** Dynamic per-request action derivation in `accessRequestActions` (which diffs `serverSettings`, inspects query parameters, and inspects request JSON fields) plus `setupGate` and `profileGate` remain separate to preserve every existing authorization, setup, and profile-filtering invariant without redesigning permissions. |
| **CW-10** | **Addressed** | Collapsed overwritten `adult`/`child`/`administrator` rule assignments in `defaultProfileDB()` into a single `switch` + shared `wipe` rule preserving identical resulting role maps. Replaced JSON marshal/unmarshal `cloneProfileDB` (which ignored errors) with a typed deep-copy implementation using `maps.Clone`, `slices.Clone`, and explicit `*bool` cloning (`PINRequired`), eliminating marshal error paths and reducing overhead under `profileMu`. |
| **CW-11** | **Partial (owned-state locality and subsystem reset seams addressed; global 5-lock hierarchy intentionally preserved)** | **Addressed:** Consolidated the 9 application-owned state filenames/dirnames into shared constants and `ownedStateNames` in `storage.go`, used by `wipeOwnedState` and path helpers across `main.go`, `access.go`, `profiles.go`, `network.go`, `health.go`, and `restore.go`. Replaced direct cross-module cache mutation in `performGameOver` with explicit per-module reset seams (`resetProfileStateLocked`, `resetAccessRuntimeState`, `resetLibraryRuntimeLocked`, `resetNetworkRuntimeState`, `resetManualRefreshState`, `resetHealthState`, `applicationLogs.Clear`). **Deferred/Preserved:** `performGameOver` intentionally keeps its explicit 5-lock acquisition order (`accessConfigMu` -> `setupMu` -> `libraryRuntimeMu` -> `refreshMu` -> `profileMu`) visible at the Wipe coordinator rather than hiding outer locks inside helpers or refactoring package-main globals into a full dependency-injected server container. |
| **CW-13** | **Deferred (separate formatting-only pass)** | New files (`storage.go`, `routes.go`) and 21 of 24 changed Go files have zero non-CRLF `gofmt` diff lines. `main.go` (1,271 pre-existing lines), `tests/go/main_test.go` (508 lines), and `tests/go/restore_test.go` (146 lines) carry pre-existing unformatted lines outside our edits; bulk-reformatting them here was avoided so this logic diff stays reviewable. Run a dedicated, zero-logic-change `gofmt` + JS/HTML formatting PR separately. |
| **CW-01, CW-02, CW-07, CW-08, CW-09, CW-12** | **Out of scope** | Frontend/UI items owned separately (`web/**` and `tests/*.test.cjs`). |

---

## Changed Files

### Production Go & Build Wiring
- `storage.go` (new): Shared owned-state path constants (`ownedStateNames`), `writeTempFile`, `atomicWriteFile`, `saveJSONFile`.
- `routes.go` (new): Declarative `appRoutes` table, `registerAppRoutes`, `lookupRoute` driving mux registration, `accessGate` JSON-body / settings-op flags, and `memberRoute` mTLS member eligibility.
- `Dockerfile`: Added `storage.go` and `routes.go` to the explicit `COPY` list in the `build` stage so selective source builds and promotion preflight succeed.
- `main.go`: `backupOptions` interface (`prepareLibraryBackup`, `writeLibraryBackup`), removed dead/test-only wrappers (`prepareLibraryBackupSelection*`, `writeLibraryBackupSelection*`, `readLibraryState`, `writeLibraryState`, `embedSubFS`), wired `registerAppRoutes`, `saveJSONFile`, `boundedLog.Clear()`, `resetLibraryRuntimeLocked`, and shared state filename constants.
- `access.go`: Removed duplicated `savePrivateJSON` (using `saveJSONFile`), passed buffered `body` into `accessRequestActions(r, body)`, routed `jsonBody`/`settingsOperation` through `lookupRoute`, added `resetAccessRuntimeState`.
- `identity.go`: Delegated API/download/cover member eligibility in `memberRoute` to `lookupRoute` while preserving `/` and regular `webFS` static-file handling and fail-closed defaults.
- `profile_guardian.go`: Removed dead `guardianProfilePicker` and test-only `autoGuardianProfile`.
- `profiles.go`: Removed dead `guardianProfilePicker` branch, simplified `defaultProfileDB()` role table, replaced JSON-roundtrip `cloneProfileDB` with typed deep copy, added `resetProfileStateLocked`, used `saveJSONFile` and `familyProfilesFilename`.
- `guardian_removal.go`, `profile_self.go`: Switched `savePrivateJSON` calls to `saveJSONFile(..., 0600)`.
- `network.go`: Switched `writeNetworkSnapshot` to `atomicWriteFile(..., 0600)`, shared state filename constants, added `resetNetworkRuntimeState`.
- `restore.go`: Reused `writeTempFile` inside `stageRestoreFile` while retaining multi-file rollback (`applyRestoreFiles` / `rollbackRestore`), shared state filename constants.
- `health.go`: Used `saveJSONFile(..., 0600)` and `libraryHealthFilename`, added `resetHealthState`.
- `refresh_limit.go`: Added `resetManualRefreshState`.
- `wipe.go`: Used `ownedStateNames` and explicit subsystem reset seams while preserving the original 5-lock acquisition order in `performGameOver`.

### Backend Go Tests (`tests/go/**`)
- Updated backup/metadata/storage/subFS test call sites to the deepened interfaces in `tests/go/main_test.go`, `tests/go/network_test.go`, `tests/go/setup_test.go`, `tests/go/access_test.go`, `tests/go/health_test.go`, `tests/go/profiles_browser_test.go`, `tests/go/guardian_security_test.go`, `tests/go/profile_groups_test.go`, `tests/go/profile_manager_test.go`.
- Relocated test-only `autoGuardianProfile` helper to `tests/go/profile_guardian_test.go` and removed the redundant direct helper assertion from `tests/go/guardian_v2_test.go`.
- Extended `tests/go/access_test.go` (`TestFamilyRejectsAmbiguousJSONBeforeAuthorization`) to cover oversized `413` JSON bodies and single-pass body integrity/authorization enforcement through `accessGate`.
- Extended `tests/go/identity_test.go` (`TestCertificateAccess`) to exercise the co-located `appRoutes` member matrix (`/api/profiles/self`, `/api/profiles/self/open`, `/api/access`, `/api/access/unlock`, `/api/server-settings`).
- Extended `tests/go/wipe_test.go` (`TestGameOverClearsOwnedDataAndSessionsButPreservesOriginals`) to verify library, network source, health, and manual-refresh runtime resets alongside files and sessions.
- Added `TestAtomicFileWriteCleansTempFilesAndPreservesDataOnError` in `tests/go/restore_test.go` (`0600` mode, trailing newline, existing-file preservation on marshal error, temp-file cleanup on rename error).
- Added `TestCloneProfileDBDeepCopiesNestedState` in `tests/go/profiles_test.go` (default role rules + nested map/slice/`*bool` deep-copy isolation + `nil` handling).

---

## Verification Commands & Exact Outcomes

1. **Full overlay `go vet` and `go test` in fixture Docker builder (`gameshelf:containment-test-builder`, Linux/amd64, Go 1.27.3, fixture rclone with `serve`):**
   ```sh
   docker run --rm --mount "type=bind,src=C:\Users\ShannonWetnight\Documents\GameShelf,dst=/src,readonly" --workdir /src --entrypoint sh gameshelf:containment-test-builder -ec 'sh scripts/go-test.sh vet ./...; sh scripts/go-test.sh test -count=1 -v ./...'
   ```
   - Outcome: **Passed** (`ok gameshelf 72.875s`, exit 0).
   - Counts: **189 PASS, 4 SKIP, 0 FAIL** (`go vet` reported 0 issues).
   - Skips in default-root container: 3 non-root permission tests (`TestLibraryBackupRejectsReadOnlyStateStorage`, `TestRefreshGamesChildReadFailurePreservesWholeIndex`, `TestReadableSavedIDsWithUnwritableStorage`) + 1 opt-in live-browser test (`TestFamilyProfilesLiveBrowser`, requires `GAMESHELF_LIVE_PROFILES=1`).

2. **Non-root filesystem permission & atomic-write tests (`--user 10002:10003`, matching `scripts/verify-lane.sh`):**
   ```sh
   docker run --rm --user 10002:10003 --env HOME=/tmp --env GOCACHE=/tmp/gocache --env GOMODCACHE=/tmp/gomodcache --mount "type=bind,src=C:\Users\ShannonWetnight\Documents\GameShelf,dst=/src,readonly" --workdir /src --entrypoint sh gameshelf:containment-test-builder scripts/go-test.sh test -count=1 -v -run '^(TestLibraryBackupRejectsReadOnlyStateStorage|TestRefreshGamesChildReadFailurePreservesWholeIndex|TestReadableSavedIDsWithUnwritableStorage|TestAtomicFileWriteCleansTempFilesAndPreservesDataOnError)$' ./...
   ```
   - Outcome: **Passed** (`ok gameshelf 0.032s`, exit 0; **4/4 PASS, 0 SKIP, 0 FAIL**). Combined with run #1, **192/193** top-level root Go tests executed and passed; only opt-in `TestFamilyProfilesLiveBrowser` was skipped.

3. **Production `Dockerfile` selective `COPY` build verification:**
   ```sh
   docker build --target build --tag gameshelf:backend-cleanup-check .
   ```
   - Outcome: **Passed** (exit 0; confirmed explicit `COPY ... storage.go routes.go ./` and `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o gameshelf .` succeeded; temporary tag removed afterward).

4. **Connector module verification (`connectors/rclone`):**
   ```sh
   docker run --rm --mount "type=bind,src=C:\Users\ShannonWetnight\Documents\GameShelf,dst=/src,readonly" --workdir /src/connectors/rclone --entrypoint sh gameshelf:containment-test-builder -ec 'go vet ./...; go test -count=1 -v ./...'
   ```
   - Outcome: **Passed** (`ok gameshelf-network-connector 0.019s`, **3/3 PASS, 0 FAIL**).

5. **Selective promotion & Docker `COPY` input preflight (`tests/test_promotion.py`):**
   ```sh
   python -m unittest discover -s tests -p test_promotion.py -v
   ```
   - Outcome: **Passed** (`Ran 12 tests in 0.234s`, **11 PASS, 1 SKIP** for `test_real_candidate_contains_all_production_sources_and_retains_main_tooling` which requires a local `main` release-guard checkout).

6. **`gofmt` hygiene check on all 25 changed Go files (normalized for Windows `core.autocrlf=true`):**
   - **22/25 files** (`storage.go`, `routes.go`, `access.go`, `guardian_removal.go`, `health.go`, `identity.go`, `network.go`, `profile_guardian.go`, `profile_self.go`, `profiles.go`, `refresh_limit.go`, `restore.go`, `wipe.go`, and 9 modified test files) have **0** non-CRLF `gofmt` differences.
   - **3 files** (`main.go`, `tests/go/main_test.go`, `tests/go/restore_test.go`) have only pre-existing unformatted lines outside our edits (deferred to CW-13).

---

## Remaining Gaps & Recommended Follow-Ups

- **Not run in this backend pass:** Full container smoke (`scripts/docker-smoke.py`), network/SMB integration harnesses (`scripts/network-smoke.py`, `scripts/network-containment.py`, `scripts/smb-write-smoke.py`), opt-in live Chrome Go test (`GAMESHELF_LIVE_PROFILES=1 TestFamilyProfilesLiveBrowser`), frontend browser pool (`tests/*.test.cjs`, owned by frontend pass), Trivy scan, and full `main`-checkout promotion check (`PUBLIC_RELEASE_SCRIPT=...`). Run the normal Edge verification workflow before release/promotion.
- **CW-13 (Formatting-only PR):** Once active backend/frontend cleanup branches land, run a dedicated zero-logic-change formatting pass (`gofmt -w *.go tests/go/*.go` + JS/HTML formatting) so git blame stays clean.
- **CW-11 (Longer-term architecture, optional):** Only if future work refactors package-main globals into an explicit server struct should the 5-lock hierarchy in `performGameOver` be revisited; avoid superficial wrappers that conceal lock acquisition order.
- **CW-06 (Optional future tightening):** Keeping `accessRequestActions` separate from `appRoutes` is currently the safest seam because its rules depend on request payloads and query flags; revisit only if route-level action schemas become purely declarative.
