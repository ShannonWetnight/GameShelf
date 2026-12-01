# Edge UI polish review: details, artwork, and Playlist

2026-12-01. Follow the [standing guide](ui-polish-guide.md).

## Scope and outcome

Baseline: `a651d42`; final changes are recorded by the commit containing this
report. This pass refines existing shared components without changing themes,
permissions, remote connectors, or the application data boundary.

Delivered:

- Shared dialogs restore focus to their invoking control, including nested file
  and artwork dialogs. Details recover the replacement card control after a
  cover/title save rebuilds that card. Reopened dialogs ignore stale close events.
- Reopening details reads the current Playlist state into its accessible action
  name. The existing selected appearance and tooltip retain the same meaning.
- Keyboard focus on the hidden file input outlines its visible Upload control
  using the shared accent token.
- Narrow/coarse-pointer file-download links are visible 44px targets. Detail
  icon links receive the same minimum target size.
- The cover-editor header contains its close control at 320px, rather than
  placing it beyond the dialog edge.
- Narrow/coarse-pointer layouts hide scrollbars and remove the page gutter;
  long content remains vertically scrollable. Desktop retains its scrollbar
  and stable gutter. This is a shared layout rule across all themes and panels.

## Environment and fixtures

- Windows, Node 26.13.1, headless Chrome 158.0.8127.37.
- Real Docker application with embedded production assets, loopback-only port,
  unprivileged image user, read-only filesystem and read-only library bind mount.
  Application state lives in a disposable container volume. No API mocks in the
  live journey; focused regressions separately use the frontend fixture.
- Three synthetic games: Aurora Circuit with portrait/landscape PNGs and nested
  files; a long title with artwork; an empty entry without artwork. No installers
  or external providers. The fixture generator refuses to overwrite its output.
- Live geometry: 320, 390, 768, and 1280 CSS px; heights 844/900; UI scale 100%,
  motion off. Final mobile shell also uses touch-device emulation. Ordinary
  desktop and narrow-layout regressions run independently.
- Shared shelf, local source online, setup already bypassed by configured root;
  optional onboarding dismissed. This pass does not certify member/Guardian,
  denied, remote-offline, or restored-source states.

## Checks

| Check | Status | Evidence / limit |
| --- | --- | --- |
| Shared ownership and theme independence | Passed | Modal owner in app.js; shared layout/styles; no per-palette patches |
| All explicit palettes | Passed | 14 palettes × 4 widths × 5 live surfaces: details, files, editor, populated and empty Playlist |
| Representative renders | Passed | Classic, Light, Neon at 390/1280; artwork and real layout inspected |
| System / Randomize selection | Not applicable | Selection behavior unchanged; existing browser suite retained |
| Narrow/intermediate/desktop geometry | Passed | Live matrix rejects horizontal overflow and off-viewport dialog bounds |
| Mobile width / scrollbar policy | Passed | Full-width root, no horizontal overflow, scrollbar-width none; desktop auto/stable; vertical scrolling preserved |
| Keyboard and focus | Passed within scope | Live Enter activation, Tab, Escape, nested return; regressions cover replaced cards and invoking controls |
| Accessible state and upload focus | Passed | Playlist action name and visible Upload outline; native input remains focusable |
| Touch targets | Passed within scope | File links 44px at 320/390 across palettes; shared icon links receive 44px minimum |
| Artwork selection / draft cancellation | Passed | Choose alternate folder image, mirror/rotate, cancel without changing saved source |
| Upload / save / persistence | Passed | Real image bytes through upload handler, transforms, save; API reports uploaded cover; details update |
| Downloads | Passed | Real single-file content verified; completed Playlist ZIP has ZIP signature |
| Playlist confirmations | Passed | Cancel removal, confirm removal, clear, disabled empty checkout, re-add and download |
| Empty files / long content | Passed within scope | Empty file status; long-title fixture included in Playlist |
| Read-only game library | Passed | Bind mount read-only; source file hashes and names unchanged after journey |
| Loading, failed save/read, offline, denied | Open | Existing fixture tests remain; extend live cases in later state-focused pass |
| 200% zoom / UI-scale extremes / short viewport / keyboard | Open | Full live acceptance still required |
| Reduced motion / rapid interactions | Open | Live journey uses motion off; existing regression suite covers animation behavior, not every live combination |
| Actual state contrast | Open | Palette/render checks do not certify contrast over artwork or every disabled/error state |
| Physical screen reader / mobile device | Open | No physical device or screen-reader certification |
| Large-library performance | Open | Three-game fixture is functional coverage, not a stress test |

## Verification and reproduction

| Verification | Result |
| --- | --- |
| Complete browser suite | 242 passed |
| Final file-layout/frontend regression rerun | 90 passed after reserving the full 44px action column |
| Focused new regressions | 8 passed, including all-palette mobile layout checks |
| Real-server journey against rebuilt image | Passed; five surfaces across 14 palettes and four widths, artwork save and real downloads |
| Source-library names and SHA-256 hashes | Unchanged after final journey |
| JavaScript syntax / local documentation links / whitespace | Passed |
| Fixture cleanup | Owned container and its application-data volume removed; ignored evidence retained |

Run the focused regressions and complete browser suite:

```powershell
node --test tests/library-flow-polish.test.cjs
node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs
node --check web/app.js
node --check tests/library-flows-live.cjs
```

To repeat the real-server journey, create a new fixture once, build the candidate,
and run it with disposable application data. Choose an unused local port:

```powershell
python tests/create-library-ui-fixture.py
docker build --tag gameshelf:ui-live .
$fixture = (Resolve-Path reports/library-ui-fixture).Path
docker run --detach --name gameshelf-ui-polish-live --read-only --cap-drop=ALL --security-opt no-new-privileges:true --publish 127.0.0.1:51326:8080 --env GAMESHELF_ROOT=/library --mount "type=bind,src=$fixture,dst=/library,readonly" gameshelf:ui-live
$env:GAMESHELF_UI_SCREENSHOTS = 'reports/ui-library-confirmation'
node tests/library-flows-live.cjs http://127.0.0.1:51326
docker rm --force --volumes gameshelf-ui-polish-live
```

The runner edits saved artwork and Playlist state. It requires loopback and the
three named fixture entries as a guard against accidental use on a real shelf.
Use only the disposable server; names are not authentication. Recreate the
container and its disposable volume before another run. Retain the fixture files
or choose a fresh checkout if the generator says its output already exists.
Screenshots and test output remain ignored under reports/.

Initial inspection grouped the focus, accessible-name, upload-focus, and target
defects; regressions failed before their fixes. Live geometry then caught the
320px close-button overflow. The mobile scrollbar change follows direct user
feedback. Confirmation checks the corrected shared rules against the same flows.

The shared preview could not resize its desktop and timed out on subsequent
automation. It was closed; isolated headless Chrome continued against the same
real server. Headless synthesized touch scrolling did not move the document even
in an isolated page with no modal; programmatic scrolling and layout checks pass.
Physical touch scrolling remains an explicit acceptance check. No scroll-blocking
overflow rule was introduced to hide the mobile scrollbar.

## Handoff

The broad UI polish roadmap item remains open. Next: live Library Manager/Health,
history, logs, export/restore, and destructive confirmations; then profiles/PINs,
photos and tour; finally accessibility, zoom/motion/contrast, and performance
acceptance. The [roadmap](../ROADMAP.md) records that order.

This change targets Edge. Main promotion, stable release, public demo publication,
and online-provider features are outside this pass. A source push does not itself
certify a published container image or passing remote CI.
