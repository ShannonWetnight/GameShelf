# Repository Hygiene SOP

Standing contract for repository layout, test organization, test consolidation, and path changes on `edge`. Enforcement lives in `RepositoryLayoutTests` ([tests/test_promotion.py](../tests/test_promotion.py)) and `TestAssetsEmbedAllStaticFilesAndNeverExposeGoSources` ([web/embed_test.go](../web/embed_test.go)).

## 1. Ownership map and root exceptions

Place every new file inside its owning directory. Only the approved root files below may sit at the repository root.

### Directory ownership

| Directory | Owns | Promoted to `main` |
| --- | --- | --- |
| `cmd/gameshelf/` | Application `package main` sources (`*.go`) and co-located backend unit tests (`*_test.go`) | Non-test `*.go` only |
| `web/` | Static frontend assets (`index.html`, `*.css`, `*.js`, `*.png`, `profile-avatars/*.webp`), exact `web/embed.go`, and `web/embed_test.go` | Static assets + `web/embed.go` only |
| `connectors/rclone/` | Scoped rclone connector module (`go.mod`, `go.sum`, `main.go`, `cat.go`, `notices/`), plus Edge-only `cat_test.go` and `servers.go` | Production connector files only (`cat_test.go` and `servers.go` stay on `edge`) |
| `native/` | Production userspace NFS helper (`network-nfs.c`) | `native/network-nfs.c` only |
| `images/` | Public README artwork (`*.png`, `*.gif`) and Edge-only provenance notes (`SETUP-ART.md`) | Approved image assets only |
| `docs/` | Standing guides, design specs, roadmap (`docs/ROADMAP.md`), SOPs, and dated historical reviews | Excluded (`edge` only) |
| `scripts/` | Verification, smoke, containment, staging, packaging, and Edge release helpers | Excluded (`edge` only) |
| `tests/` | Node/browser suites (`*.test.cjs`), live browser helpers (`*-live.cjs`), Python harness tests (`test_*.py`), and disposable container fixtures | Excluded (`edge` only) |
| `.github/` | Workflows, composite verify action, Edge release notes, `.github/RELEASING.md`, and selective promotion planner | Owned separately by `main` |

### Root file allowlist

Keep the repository root restricted to these files:

- **Promoted runtime and public files:** `Dockerfile`, `docker-compose.yml`, `go.mod`, `go.sum` when dependencies require it, `LICENSE`, `README.md`.
- **Branch-owned root configs (excluded from promotion):** `.gitignore`, `.dockerignore`, `AGENTS.md`.

Rules for layout boundaries:

- Place Go application sources and tests in `cmd/gameshelf/`, `web/`, or `connectors/rclone/`; keep the repository root free of `*.go` files.
- Keep `web/embed.go` and `web/embed_test.go` as the only Go files under `web/`. List explicit static asset globs in `web/embed.go` so Go source files are never embedded.
- Keep `.dockerignore` scoped so it never hides `tests/` or `connectors/rclone/servers.go` from root-context fixture builds (such as `tests/connector-builder.Dockerfile`).

## 2. Shared-seam test policy

- Co-locate Go tests beside their package (`cmd/gameshelf/*_test.go`, `web/embed_test.go`, `connectors/rclone/cat_test.go`). Run native `go vet ./...` and `go test ./...` at the root for the application and web packages, then separately inside the nested `connectors/rclone` module for its suite.
- Keep JS/browser regressions, Python harness tests, and container fixtures under `tests/`.
- Extend existing suites (`tests/test_promotion.py`, `tests/test_verify_runner.py`, `tests/frontend.test.cjs`, and domain-specific `tests/*.test.cjs`) and reuse shared helpers (`tests/browser-fixture.cjs`, `tests/browser-pool.cjs`, `tests/live-browser.cjs`) rather than adding tiny standalone test files or duplicate fixture scaffolding.
- Keep tests independent of working directory: read embedded assets through `webFS` (`testWebFS`) and resolve repo-relative scripts upward from the module root (`resolveRepoFile`).

## 3. Exact survivor evidence before duplicate deletion

Before deleting or folding any existing test, record **exact survivor evidence** in the PR/review notes covering every removed check:

1. **Removed test:** exact file path and test name.
2. **Surviving test(s):** exact file path(s) and test name(s).
3. **Assertion mapping:** every behavioral check, edge case, error status, theme/scale/viewport matrix, and security invariant from the removed test mapped one-to-one to a concrete assertion in the survivor (moving any unique assertion into the survivor first).

Preservation bar:

- Retain unique security, permission, containment, persistence, symlink, rate-limit, release-integrity, and viewport-geometry checks.
- Treat `320px` and `390px` viewports as distinct layout checks even when they share a CSS breakpoint.
- **Done criterion:** every removed assertion maps to an explicit surviving assertion with zero unmapped behaviors dropped.

## 4. Path-change checklist

Whenever production code, static assets, Go packages, tests, fixtures, or active docs move, are added, or are retired, update and verify every applicable item before handoff:

- [ ] `Dockerfile` (`COPY` inputs, `go build` target) and `.dockerignore` (verify both production builds and `tests/connector-builder.Dockerfile` succeed without hidden inputs).
- [ ] `web/embed.go` patterns and `web/embed_test.go` (whenever asset extensions or subdirectories change under `web/`).
- [ ] `.github/scripts/promote.py` (`is_application_path`, `REQUIRED`, `is_retired_main_path` / `RETIRED_MAIN_FILES`) and coordination with `main`'s `.github/scripts/release.py` guard before merging Edge changes that depend on new allowed paths.
- [ ] `scripts/stage-verification.py` (harness test injection for current and legacy candidate layouts; never overwrite promoted files or silently drop tests when candidate layout differs).
- [ ] `scripts/verify-lane.sh` and `scripts/scan.sh` (package discovery, non-zero Go test count guards, live-profile test compilation target, connector detection).
- [ ] `tests/test_promotion.py` (`RepositoryLayoutTests`, `ProductionContractTests`, `ProjectedTreeTests`), `tests/test_public_tree.py`, and `tests/test_verify_runner.py`.
- [ ] Active documentation and relative links (`AGENTS.md`, `docs/README.md`, `docs/ROADMAP.md`, `docs/ui-polish-guide.md`, `tests/README.md`, `.github/RELEASING.md`); leave dated historical review records intact except for fixing broken relative links or noting date context.
- [ ] Local verification: `go vet ./...`, `go test ./...`, `connectors/rclone` `go vet`/`go test`, Python harness (`python3 -m unittest discover -s tests -p 'test_*.py' -v`), applicable Node/browser suites, and Docker image builds.
