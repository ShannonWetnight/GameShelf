---
name: verify-gameshelf
description: Verify GameShelf changes with existing Go, Node/browser, Python and documented fixture checks, including isolated permission-migration persistence checks.
---

# Verify GameShelf

Read repository AGENTS.md, `tests/README.md`, and `scripts/verify-lane.sh` before selecting checks. For UI behavior, also read `docs/ui-polish-guide.md`. Existing commands and harnesses are authoritative; extend existing suites when needed rather than introducing another framework. Follow `.github/RELEASING.md` for release readiness. This skill does not authorize publication.

## Launch and doctor

Use the repository's existing isolated harness first. Backend tests create disposable state through `setupFreshServer(t)`; the opt-in `TestFamilyProfilesLiveBrowser` uses an owned `httptest` server, real gates, Node and Chrome and tears it down. Run it with `GAMESHELF_LIVE_PROFILES=1 go test -count=1 -run '^TestFamilyProfilesLiveBrowser$' -v ./cmd/gameshelf` using shell-appropriate environment syntax. Check Go, Node, Chrome and any required Docker availability first; report missing tools rather than claiming a skipped test passed.

For container/protocol coverage use the existing verify lanes and disposable fixtures documented in `tests/README.md` and `scripts/verify-lane.sh`. Inspect their mounts and resolved data paths before launch. Never start the stock `docker-compose.yml` for migration verification: it mounts `gameshelf-data`, the live data volume. Use unique scratch directories/volumes, ports and container names; synthetic library files and fixture remote servers only. Check copied settings for absolute paths, credentials and remote destinations before starting. Never mount, migrate, reset, or save into live application data. If isolation cannot be proved, stop that check and report it blocked.

Doctor means confirming the owned process/container, build SHA, bound port, scratch data directory and usable authenticated test profile, not merely an HTTP response. Keep evidence outside scratch state so teardown preserves it.

## Existing checks

Choose checks by changed behavior, recording exact commands, SHA, environment, exit codes, failures and skips:

- Application and embedded assets: `go vet ./...` and `go test -count=1 ./...`.
- Connector: run `go vet ./...` and `go test -count=1 ./...` separately in `connectors/rclone`.
- Frontend/browser: `node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs`; choose affected existing suites for focused iterations.
- Harness/layout/promotion: `python -m unittest discover -s tests -p 'test_*.py' -v`.
- Live profile path: use the launch command above; `tests/profiles-live.cjs` drives the actual server from the Go harness.
- Containers/network/SMB/scan: select applicable existing lanes, prerequisites and commands from the current verify runner and release documentation. Unit success alone does not establish remote-storage correctness.

## Legacy groups to direct permissions

Read `cmd/gameshelf/profile_groups_test.go` and `cmd/gameshelf/profile_libraries_test.go`. Start with:

`go test -count=1 -run 'Test(LegacyGroupMigrationEquivalence|LegacyGroupMigrationRejectsInvalidSchema|LegacyGroupLibraryMigrationAndIndividualLimits|ProfileLibrariesGateEndpointsAndRevokeSessions|ProfileLibrariesLegacyMigrationBackupValidationAndRecovery)$' -v ./cmd/gameshelf`

These tests cover migration equivalence, library limits, endpoint gating, invalid schema and backup/recovery. They do not alone prove a full process restart or real download bytes.

For the migration acceptance check use only a disposable copy of a synthetic legacy fixture. Derive legacy schema and expected permissions from the existing test builders and independent legacy oracle. Establish a matrix of profiles, allowed/denied libraries and games, browse results and direct-download outcomes, including local and fixture-backed remote storage where applicable.

1. Before migration, record baseline browse visibility and allowed/denied download access against a compatible legacy build using one disposable copy. Keep an untouched fixture copy for the candidate. Record source revision and expected policy from the oracle; if no compatible build is available, report runtime baseline unverified, separately from oracle coverage.
2. Load the candidate with the second copy. Exercise real browse (`/api/games`) and direct `/download/<id>` paths as each test profile, including attempts to request hidden IDs directly. Assert denied responses expose no content and allowed downloads contain the expected fixture bytes. Exercise relevant file/cart/playlist paths covered by the existing endpoint suite. Distinguish actual handler/connector checks from stubbed-gate tests.
3. Save through the actual profile/settings user path with fixture Guardian credentials. Read back persisted data and repeat the same matrix. Loading may migrate only in memory; evidence of load alone does not prove save persistence.
4. Stop the owned candidate process and start a fresh one against the same disposable data. Reauthenticate as needed and repeat the matrix. Verify permissions and assignments persist without widening access; record session revocation behavior separately from fresh-login access.

Record each phase separately: baseline, candidate load, after save, after process restart. Missing fixtures, remote protocols or restart evidence remain explicit gaps. Reuse existing test helpers and suites if automation must be added; installation of this skill does not itself implement or execute this migration acceptance check.

## Evidence and cleanup

Report automated results separately from manual checks. Automated evidence includes commands, test names, assertions, HTTP statuses, response content/hashes, persisted-state readbacks and logs. Manual evidence includes operator, screen/theme/state, Narrator behavior and actual 200% zoom. Mark checks passed, failed, skipped or not run; never turn missing evidence into a pass.

Save artifacts to an explicitly named run directory under ignored `reports/` or OS temp, with secrets redacted. Keep evidence after cleanup. Stop only owned processes/containers and remove only verified scratch paths/volumes. Summarize coverage and remaining gaps without claiming release readiness from a partial run.
