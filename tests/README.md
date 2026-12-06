# GameShelf Verification & Test Harness (`edge` only)

Everything under `tests/` and `scripts/` lives exclusively on `edge` and is excluded from selective `edge -> main` promotions (`.github/scripts/promote.py` and `main`'s `.github/scripts/release.py`).

## Directory Layout

- `tests/go/*_test.go` â€” All 31 backend Go `package main` test files (moved out of the repository root) plus a marker `tests/go/go.mod`.
- `connectors/rclone/cat_test.go` â€” Go unit tests for the rclone connector module (excluded from `main` promotion).
- `tests/*.test.cjs` â€” Node `node:test` suites (VM unit tests in `frontend.test.cjs` and headless Chrome suites sharing `browser-fixture.cjs`, `browser-pool.cjs`, and `live-browser.cjs`).
- `tests/*-live.cjs` â€” Live browser integration scripts driven by `profiles_browser_test.go`, `scripts/smb-write-smoke.py`, and manual UI review scripts.
- `tests/test_*.py` & `tests/test-publish-edge.sh` â€” Release integrity, selective promotion, verification overlay, verify-runner, streaming ZIP containment, and SMB inventory oracle tests.
- `tests/network-fixture/`, `tests/smb-write-fixture/`, `tests/connector-builder.Dockerfile`, `tests/network-nfs-open.c` â€” Disposable container test fixtures used by `scripts/network-smoke.py`, `scripts/network-containment.py`, and `scripts/smb-write-smoke.py`.

## Why Go Tests Use `scripts/go-test.sh` (`-overlay`)

All 31 backend Go test files declare `package main` and directly test unexported symbols across the root `*.go` production files (from 2 to 45 unexported symbols per file). In Go:

- A `package main` directory cannot be imported by another package, and `*_test.go` files in a separate directory cannot compile against unexported `package main` identifiers.
- Moving `*_test.go` files into `tests/go/` without a boundary marker causes `go vet ./...` / `go test ./...` at the repository root to fail compiling `tests/go/`.

To keep the repository root free of `*_test.go` files **without** restructuring production packages or copying source files:

1. `tests/go/go.mod` acts as a module boundary so bare `go build ./...` and `go vet ./...` at the repository root skip `tests/go/`.
2. `scripts/go-test.sh` (POSIX `sh`, compatible with Alpine `gameshelf:builder` and read-only mounts) generates a temporary Go `-overlay` mapping each `tests/go/*_test.go` onto `<repo>/*_test.go` and runs `go vet` / `go test` against the root package natively.
3. CI (`scripts/verify-lane.sh` and `.github/workflows/edge.yml` via `scripts/stage-verification.py`) runs `sh scripts/go-test.sh vet ./...`, `sh scripts/go-test.sh test -v ./...`, and `sh scripts/go-test.sh test -c -o reports/gameshelf-tests .` for both `edge` and `stable` (`main`) verification candidates.

> Note: Running bare `go test ./...` at the repository root will report `[no test files]` for the root package because root no longer holds `*_test.go`. Use `sh scripts/go-test.sh test ./...` instead.

## Running Tests

```bash
# Backend Go tests (via native Go -overlay)
sh scripts/go-test.sh vet ./...
sh scripts/go-test.sh test -v ./...

# Connector Go tests
(cd connectors/rclone && go vet ./... && go test -v ./...)

# Frontend & browser suites (reusing one headless Chrome instance)
node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs

# Harness, promotion, release, and containment Python tests
# Set PUBLIC_RELEASE_SCRIPT=/path/to/main/.github/scripts/release.py to also run main-checkout guard tests.
python3 -m unittest discover -s tests -p 'test_*.py' -v

# Edge publication script test (POSIX/Linux)
bash tests/test-publish-edge.sh

# Local selective promotion dry-run against a main checkout
python3 scripts/check-promotion.py --main /path/to/main-checkout --output /tmp/gameshelf-candidate
docker build --tag gameshelf:promotion-check /tmp/gameshelf-candidate
```

## Initial repository-cleanup audit & count evidence

This table records the initial repository cleanup, before the subsequent codebase-review implementation. Current implementation checks are recorded in [the backend review](../docs/backend-cleanup-review.md), [the frontend review](../docs/frontend-cleanup-review.md), and [the combined status](../docs/codebase-review.md#implementation-status-2026-12-06).

Baseline measurements were taken on `edge` at commit `76f2227` prior to cleanup. Unique security, permission, persistence, release integrity, network containment, symlink confinement, rate-limiting, and collision-ID tests were **not** removed.

| Suite | Baseline | After Cleanup | Delta | Root Test Files |
|---|---:|---:|---:|---:|
| Go (`tests/go/` + `connectors/rclone/`) | 195 (192 + 3) | 194 (191 + 3) | -1 | 31 -> 0 |
| Node (`tests/*.test.cjs`) | 265 | 226 | -39 | 0 -> 0 |
| Python (`tests/test_*.py`) | 50 | 51 | +1 | 0 -> 0 |
| **Total automated tests** | **510** | **471** | **-39** | **31 -> 0** |

Reported counts measure named test entries, not unique behavioral scenarios. Most reductions group parameterized cases under fewer entries; those cases still execute.

### Proven Redundant / Consolidated Checks

1. **Go (`tests/go/cart_logging_test.go`, -1 test):**
   - Removed `TestLogRetentionAndAlwaysAvailableView`: its two checks (`boundedLog` age/size pruning and `handleLogs` returning HTTP 200 with a marker) were strictly subsumed by `TestDefaultLogRetentionHasNoAgeLimitButRemainsSizeBounded` (`tests/go/setup_test.go`) and `TestLogsRemainAvailableWithoutVerboseLogging` (`tests/go/logs_test.go`, which also asserts both `verboseLogging=false`/`true` and `Cache-Control: no-store`).
2. **Node (`tests/profile-polish.test.cjs`, -3 tests):**
   - Removed `'Family Profiles toggle persists immediately and keeps its hub open'`: strict subset of `'fresh setup configures profiles and creates a Guardian PIN without stacked Controls or another unlock'` (`tests/profile-polish.test.cjs`) and `'family hub enables profiles through required PIN creation and exposes focused submenus'` (`tests/settings-regressions.test.cjs`).
   - Removed `'Guardian checkbox help uses one centered icon and empty label padding cannot toggle a checkbox'` after moving its unique blank-padding click assertion into `'shared help icons and profile option rows have consistent geometry'` (both opened `#family-pin-dialog` to verify the same two rows, icons, and cursors).
   - Removed `'joined dropdowns retain their parent outline in network and profile editors across themes'`: `web/*.css` has no `#network-protocol`-specific dropdown rules (all custom dropdowns share `.gs-select-menu`), already covered across all 14 themes by `'setup centers its form and joined dropdowns keep their master outline across themes'` and inside dialogs across scales `[0.75, 1.25, 1.5]` by `tests/family-health.test.cjs`.
3. **Node (`tests/family-experience.test.cjs` & `tests/management-polish.test.cjs`, -2 tests):**
   - Removed `'Library Health stays compact and its header refresh uses the notification banner'` after carrying its compact-padding, check-started banner, and empty-inline-status checks into `'health uses leading status explanations and a header refresh icon, and Sources sizes to content'` (`tests/management-polish.test.cjs`), which already drives `#health-dialog` and `#health-check` in live Chrome.
   - Removed `'Guardian creation is compact, opt-in profile creation starts unchecked and two PIN slots are available'` after carrying its unchecked-auto, height `< 400`, and two-slot checks into `'first Guardian creation explains the PIN and offers a second without another approval'` (`tests/profile-polish.test.cjs`).
4. **Node (`tests/family-health.test.cjs`, -4 test entries):**
   - Consolidated the network credential guidance matrix from 6 named tests into 2 named tests (setup + Library Sources), each retaining widths `[320, 390, 1280]`, all 3 UI scales, and all 6 protocols.
   - Both 320px and 390px remain covered in library-flow checks. Sharing a CSS breakpoint does not guarantee identical wrapping or geometry.
5. **Node (`tests/shared-ui-polish.test.cjs`, -1 test; `tests/settings-regressions.test.cjs`, -1 test):**
   - Moved `[320, 1280]` and `[390, 1280]` viewport loops inside single `test(...)` blocks (matching `guardian-security.test.cjs` and `management-polish.test.cjs`) while retaining all mobile + desktop Ã— 14-theme assertions.
6. **Node (`tests/frontend.test.cjs`, -28 tests):**
   - Removed `'export groups GameShelf data separately from cover images'`: mock-DOM child-count mirror already verified in real Chrome by `tests/profile-polish.test.cjs` (`GameShelf data` / `Cover image archive` legends) and functionally by the backup export query test in `frontend.test.cjs`.
   - Removed `'dice spotlight keeps the chosen view control unchanged'`: mock-only `htmlWrites` counter check; preserved its real behavioral check (`view-toggle.dataset.viewMode === 'list'` during spotlight) inside `'spotlight resets through Return to all games or Escape and restores list view'`.
   - Consolidated 7 parameterized `for (...) test(...)` loops (33 inflated loop-clone tests, including 10 separate tests for the single `localStorage` theme setter) into 7 loop-inside-`test()` cases while executing every original failure mode, HTTP status, restore flag, cover session path, and all 10 themes.
7. **Python (`tests/test_promotion.py`, +1 test):**
   - Added `test_verification_overlay_copies_edge_harness_without_touching_promoted_files` to guard `scripts/stage-verification.py` (which replaced the incomplete manual `cp` overlay in `.github/workflows/edge.yml`).

## Promotion findings addressed

- `README.md` and `LICENSE` now sync alongside approved application files and Docker Compose; main's release workflows/helpers remain owned by main.
- Promotion retires main's legacy `ROADMAP.md`. The public README has no dependency on Edge documentation.
- Stable verification now stages the complete Edge test/script harness instead of a partial hand-maintained file list. The overlay rejects promoted public/application paths.
- The unreferenced legacy `scripts/publish.sh` was removed; current Edge and main publication paths remain separate.

## Cleanup validation (2026-12-06, uncommitted Edge work)

- Backend: overlay `go vet ./...` and `go test -count=1 ./...` passed in the fixture connector builder. The opt-in live-browser test requires its separate integration invocation.
- Browser: the full browser-pool run passed all 226 named tests, with no failures or skips; 320px and 390px coverage is retained.
- Harness: 51 Python tests passed on Linux with main's release guard and publisher available, with no skips.
- Promotion: a candidate based on main `94eb960a25cf232ff0b269bb4d128931d22752c0` passed the public-tree guard. Its 117 files exclude development docs, tests, scripts, reports, roadmap, and agent instructions. README matches Edge; main release controls are retained.
- Workflow: actionlint passed for the changed Edge workflow; whitespace and documentation-link checks passed.
- Full container/network/SMB/Trivy verification and GitHub Actions remain required before release readiness. No push, publication, or stable promotion was performed by this cleanup.
