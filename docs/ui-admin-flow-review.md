# Edge UI polish review: administration and backups

2026-12-01. Follow the [standing guide](ui-polish-guide.md).

## Scope and outcome

Baseline: `d9a6ac6071b1cd3b78a734ca16e7688a8ea0faba`, fetched from `origin/edge`.
Implemented from `edge`; final changes are recorded by the commit containing
this review and proposed for `edge` through a pull request.

The next ordered roadmap slice was Library Manager, Sources, Health/history,
monitoring, application logs, export/restore, and destructive confirmations.
The implementation plan was to inspect the live paths, reproduce state defects,
fix them at their existing owners, and confirm behavior with disposable data.

Delivered:

- Health history clears previous text and disables Copy/Download while loading.
  A failed request from a dismissed history dialog cannot overwrite a newer result.
- Application-log reloads clear their backing snapshot as well as visible text.
  Changing filters after a failed reload cannot resurrect old logs or exports.
- Health recovery clears the error. Failed reads label retained status as possibly
  out of date; a first failure no longer leaves an indefinite reading message.
- Restore accepts a blank passphrase for archives exported without one. Invalid
  entered passphrases retain client validation; encrypted archives still require
  their passphrase at the server. No encryption or authorization rules changed.
- Hidden file inputs retain screen-reader-only dimensions inside shared form
  fields. The restore picker receives a themed keyboard-focus outline. Removed
  obsolete native-file-button rules superseded by the existing custom picker.

The administration slice is complete within the coverage below. The broader UI
polish roadmap stays open for profiles/PINs/photos/tour and release acceptance.

## Environment and fixtures

- Windows, Node 26.13.1, headless Chrome 158; keyboard and pointer dispatch.
- Rebuilt Docker application with embedded production assets, unprivileged user,
  read-only root filesystem and read-only `/library` mount. Loopback-only port
  51327; disposable application-data volume. No API mocks in the live journey.
- Existing synthetic three-game library: nested files, long title, portrait and
  landscape images, and an empty entry. Profile round trip adds one disposable
  Child profile. Neither the user's library nor saved application data was used.
- 320, 390, 768, 1280 CSS px; heights 844/900; browser zoom 100%, app scale 100%,
  motion off. Shared shelf; policies temporarily deny Health, Logs, Export and
  Restore, then are reset. Fixture regressions separately simulate request timing.

## Checks

| Check | Status | Evidence or reason |
| --- | --- | --- |
| Shared-owner fix and clean cascade | Passed | Existing app/health owners; shared form-field rule; obsolete picker CSS removed |
| All affected explicit palettes | Passed | 14 palettes x 4 widths x 13 live surfaces; hidden-input/focus regression also checks all palettes at 320px |
| Representative light/dark/expressive renders | Passed | Classic, Light, Neon desktop/narrow captures; inspected Health, Manager, history, Export, Restore and confirmations |
| System and Randomize | Not applicable | Selection behavior unchanged; existing browser regressions passed |
| Narrow/intermediate/desktop | Passed | Horizontal overflow and off-viewport horizontal bounds rejected across the live matrix |
| Zoom, app scale, short viewport/on-screen keyboard | Open | Broader release acceptance; this journey uses the dimensions above |
| Default/selected/busy/disabled/error/success | Passed within scope | History loading/empty/late-error fixtures; live invalid ZIP, acknowledgement gate, monitoring validation, offline failure/recovery and successful downloads/restore |
| Hover/focus/keyboard | Passed within scope | Pointer activation; actual Tab within Health; nested focus return; focused hidden native input outlines the picker in all palettes |
| Enter/Space/arrows/type-ahead/Shift+Tab | Open for full live traversal | Shared-control regressions passed; this pass does not certify every administrative keyboard path |
| Names/help/validation | Passed within changed scope | Existing labels/status regions retained; recovery wording and passphrase validation exercised |
| Touch targets/bounded click regions | Passed existing shared regressions | No target sizes or checkbox activation regions changed |
| Full state contrast | Open | No new colors; outline uses accent; exhaustive real-state contrast remains release acceptance |
| Motion/reduced-motion/interruption | Open for full live acceptance | No motion added; live journey motion off; existing browser regressions passed |
| Empty/loading/offline/long content | Passed within scope | Empty history and stale-request regressions; long-title backup selection; real browser offline/reconnect; catalog retained |
| Cancellation/drafts/persistence/recovery | Passed within scope | Source removal cancellation, monitoring cancellation after validation error, both Wipe confirmations cancelled, backup exported and selected metadata restored |
| Allowed/denied server paths | Passed | Real 403 for Health, Logs, Export and Restore under disabled policies; normal permitted journey succeeds |
| Artwork/assets | Passed within scope | Real embedded assets and library artwork; no artwork behavior changed |
| Performance and cleanup | Not applicable / Open | No performance claim; temporary browser profiles and owned container/data volume cleaned up; large-library profiling remains open |
| Physical screen reader/browser/device | Open | Headless checks do not substitute for physical acceptance |

Browser offline here means loss of access to the app server. Protocol-specific
remote-source outages and offline catalogs retain their existing integration
coverage; this local-only journey does not claim new live protocol verification.
Wipe was cancelled at both confirmations; its actual erasure rules remain covered
by server tests. No live final Wipe was issued.

## Theme coverage

Authoritative IDs are the selector/resolver in `web/index.html` and `web/app.js`:
Classic, Light, Dark, Retro, Neon, Cartridge, Cosmos, Ion, Rose, Midnight, Lattice,
Rain, Storm, Autumn. The runner changes palettes while dialogs remain open.

Surfaces: Manager, Sources, source-removal confirmation, Refresh Interval, Health,
history, monitoring, application logs, Export, Restore arrival, Restore preview,
Wipe backup reminder, final Wipe confirmation. Representative captures are under
ignored `reports/ui-admin-confirmation/`. Full visual/state contrast and theme
selection behavior are not inferred from geometry probes.

## Verification log

| Command or path | Result | Artifact / reproduction |
| --- | --- | --- |
| `node --test tests/admin-flow-polish.test.cjs` | Passed, 5 tests | Reproduced original defects; final stale-cache recovery assertions also rerun |
| `node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs` | Passed, 247 tests | `reports/ui-admin-browser-tests.txt` |
| Docker build of `gameshelf:admin-ui-live` | Passed | `reports/ui-admin-build.txt` |
| `node tests/admin-flows-live.cjs http://127.0.0.1:51327` | Passed, 13-surface matrix and live administration path | `reports/ui-admin-live.txt` |
| Real unencrypted profile archive through restore UI | Passed, blank passphrase and profile persisted after reload | `reports/ui-admin-profile-restore.txt`; same journey included at end of live runner |
| Focused Go tests for Health, Logs, Backup, Restore, Wipe and access rules | Passed | `reports/ui-admin-go-tests.txt` |
| JS syntax and `git diff --check` | Passed | app.js, health.js, both new runners |
| Mechanical detector, one run | Reviewed | `reports/ui-admin-detector.json`: three pre-existing animation candidates outside changed behavior; no new animation introduced |

Initial live inspection caught hidden-input overflow at 320px. The bounded
confirmation followed the shared fix. One runner wait initially targeted the
history status label instead of its content; corrected as a harness defect.
The supplemental real profile restore verifies the optional-passphrase path
without replacing server responses.

To reproduce, use only the disposable fixture described in the
[library-flow review](ui-library-flow-review.md). The generator refuses to overwrite
its output; reuse that synthetic fixture or create it in a fresh checkout.

```powershell
python tests/create-library-ui-fixture.py # only when the fixture does not exist
$fixture = (Resolve-Path reports/library-ui-fixture).Path
docker build --tag gameshelf:admin-ui-live .
docker run --detach --name gameshelf-admin-ui-live --read-only --cap-drop=ALL --security-opt no-new-privileges:true --publish 127.0.0.1:51327:8080 --env GAMESHELF_ROOT=/library --mount "type=bind,src=$fixture,dst=/library,readonly" gameshelf:admin-ui-live
$env:GAMESHELF_UI_SCREENSHOTS = 'reports/ui-admin-confirmation'
node tests/admin-flows-live.cjs http://127.0.0.1:51327
docker rm --force --volumes gameshelf-admin-ui-live
```

The runner changes app metadata, access policy, and profiles. Its loopback and
catalog guards are safeguards against mistakes, not authentication. Use a fresh
disposable server for each run. No game files are written by the journey.

Server checks can run without host Go using the existing builder image:

```powershell
docker run --rm --mount "type=bind,src=$((Get-Location).Path),dst=/workspace,readonly" --workdir /workspace --env GOCACHE=/tmp/go-cache --entrypoint go gameshelf:builder test -run 'Test(Health|Logs|LibraryBackup|OptionalProfileBackup|FamilyPreventsReset|Wipe|Restore)' .
```

## Findings and handoff

| Severity | Finding | Resolution |
| --- | --- | --- |
| P1 | Unencrypted profile backup silently refused by restore UI | Blank and invalid key values distinguished; fixture and real archive round trip |
| P2 | Stale history text/export state and late failure | Clear before load, disable exports, guard failure with request version/open dialog |
| P2 | Log filters resurrect stale data after failed reload | Clear backing snapshot at request start |
| P2 | Health error survives recovery / loading summary misleads after failure | Clear successful error; identify unavailable or retained stale status |
| P2 | Hidden restore input exceeds narrow dialog | Shared clipped geometry and themed visible picker focus |

No known P0/P1 remains in this scoped pass. Guide and Edge release notes updated.
Next: profile picker, PIN flows, photos, and tour, then the separate release
acceptance checks listed in the roadmap. Main promotion, public demo, container
publication, and stable release are outside this pass. The implementation is submitted through a work-branch pull request targeting
`edge`. Remote CI and image publication must be checked separately; this report
records local verification only.
