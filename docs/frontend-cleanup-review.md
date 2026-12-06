# UI polish review: Frontend codebase-review cleanup (CW-01, CW-02, CW-07, CW-08, CW-09, CW-12, CW-13)

Follows the [standing guide](ui-polish-guide.md) and records the frontend cleanup pass authorized from `docs/codebase-review.md`.

## Scope and outcome

- **User task and observable improvement:**
  - **CW-01 (Addressed):** Fixed literal `?` close glyph on `#guardian-last-close` in `web/index.html` to `×`, matching every adjacent dialog close control.
  - **CW-02 (Addressed):** Fixed `#profile-remove-dialog` heading when resetting a default Group (`Adults`, `Children`, `Guardians`) in `web/profiles.js` so it displays `Reset Group?` (and updates `#profile-remove-close` `aria-label` to `Close Reset Group?`), keeping `Reset Role?` for role resets and `Remove Item?` for removals.
  - **CW-07 (Addressed):** Eliminated unthrottled document-wide `querySelectorAll('[data-guardian-tooltip]')` scans on every `pointermove` in `web/tooltips.js` using a live `Set` + synchronous `takeRecords()` flush + leading/trailing `requestAnimationFrame` coalescing; unified tooltip `migrate` into a single pass and skipped description sweeps when mutations have no removals; scoped `web/sections.js` and `web/motion.js` observers off the game grid (`#games-container`) and leaf tooltip-description spans; discarded self-inflicted mutations at the end of `refreshUI()` in `web/access.js`.
  - **CW-08 (Partial — frontend complete, Go-shared constants deferred):** Consolidated duplicated permission-table rendering (`policyRows` in `web/access.js` and `renderRoleRules` in `web/profiles.js`) and all three rule-reading loops (`savePolicy`, inline `role-editor-save`, `readRules`) behind `GameShelfAccess.renderRules` and `GameShelfAccess.readRules` in `web/access.js`. Backend-shared constant tables (`actionsFor('wipe')` list in `web/access.js`, 16 theme IDs across Go/`index.html`/`app.js`, and 51 avatar IDs across Go/`web/avatars.js`) remain explicit follow-ups requiring coordinated Go contract changes.
  - **CW-09 (Partial — fetch seam complete, global namespace deferred):** Replaced the two stacked `window.fetch` monkey-patches (`web/access.js` + `web/profiles.js`) with one explicit HTTP interception module (`web/http.js`, `window.GameShelfHTTP`), preserving native `Request`/init semantics, header merging without mutating caller `init`, cloned-`Request` retries on `423 pin_required`, `X-GameShelf-PIN`/`X-GameShelf-Menu` headers, `X-GameShelf-PIN-Consumed` single-use permit clearing, `403`/`428` notifications, and `401 profile_required` identity clearing/picker reopening. Broad `window.GameShelfShell` global namespace migration for `web/app.js` (~60 globals) was intentionally deferred to avoid aesthetic churn.
  - **CW-12 (Addressed):** Removed append-then-remove button churn in `web/profiles.js` `renderManagement()` by guarding Guardian profile and default-group action buttons directly. Did not bulk-strip CSS `!important` declarations (118 current occurrences remain for gradual reduction on future owner-layer edits).
  - **CW-13 (Partial — touched handlers formatted, broad repo formatting deferred):** Formatted all created/modified frontend modules and touched handlers (`web/http.js`, `web/tooltips.js`, `web/sections.js`, `web/motion.js`, and changed blocks in `web/access.js` and `web/profiles.js`) without adding a formatter dependency or creating noisy repo-wide formatting diffs.
- **Source baseline / final SHA, including uncommitted changes:** Base commit `76f2227` on `edge`, preserving prior uncommitted test relocation/cleanup and docs changes; this pass was committed as `4b6e199906989dd8c2141e5c4d5f2485e76bb1cf` on `cleanup/codebase-review`. Follow-up cross-review fixes are tracked in [the cross-review record](codebase-cross-review.md).
- **Affected surfaces and shared owners:**
  - `web/index.html` (`#guardian-last-close` glyph; `<script src="/http.js">` load before `access.js`)
  - `web/http.js` (new single HTTP interception seam `window.GameShelfHTTP`)
  - `web/access.js` (`GameShelfHTTP` `'access'` interceptor, shared `renderRules`/`readRules` permission-table owner, `accessObserver.takeRecords()`)
  - `web/profiles.js` (`GameShelfHTTP` `'profiles'` 401 interceptor, `renderRoleRules`/`readRules` delegation, `Reset Group?` dialog title, guarded management-list action buttons)
  - `web/tooltips.js` (live `guardianTargets` set, leading/trailing rAF coalescing, single-pass migration, removal-gated cleanup)
  - `web/sections.js` (dialog-scoped observer + leaf-node guard)
  - `web/motion.js` (per-dialog `open` observer + body direct-child guard)
  - `tests/browser-fixture.cjs` (loads `web/http.js` after stub fetch; supports `Request` inputs and `window.forceProfileNeeded` in mock transport)
  - `tests/http-seam.test.cjs` (new interface-level unit + integrated browser tests for `GameShelfHTTP`)
  - `tests/guardian-security.test.cjs` (regressions for CW-01, CW-02, CW-07, CW-08, CW-12)
- **Intentional behavior changes:**
  - `#guardian-last-close` now renders `×` instead of `?`.
  - Resetting a default Group now shows `Reset Group?` (and close button label `Close Reset Group?`) instead of `Reset Role?`.
  - Exhausted `423` retries (`!ctx.canRetry`) no longer reopen the PIN prompt infinitely.
  - Permission groups in `#family-rules` now render directly as `<fieldset class="gs-family-group"><legend>` (matching `#role-rules`/`#group-rules` and the post-`sections.js` DOM) without triggering runtime `section -> fieldset` DOM replacement.
- **Product/permission/data implications, if any:** None. No backend routes, permission semantics, storage formats, or queued `#122–#127` profile redesign behaviors were changed.
- **Overall result and remaining limits:** All frontend syntax checks and all 231 automated tests in the full browser-pool suite pass (`0` failures, `0` skips). Live-container/Docker Go integration tests (`profiles_browser_test.go`, `scripts/docker-smoke.py`, `scripts/verify-lane.sh`) and physical screen-reader checks remain pending combined coordinator/CI validation.

## Environment and fixtures

- **OS, Node, browser/version, screen reader if used:** Windows (PowerShell 5.1), Node `v26.13.1`, Headless Chrome `158.0.8127.108`; no physical screen reader used in this pass.
- **Backend:** Mocked frontend fixture (`tests/browser-fixture.cjs` + `tests/live-browser.cjs` + `tests/browser-pool.cjs`) plus direct Node unit tests against `web/http.js` (`createClient` with mock transport adapter). No live Docker/Go backend was built or executed in this pass.
- **Game/data fixture size and relevant content:** Standard deterministic mock catalog (`1–3` games for dialog/flow checks) plus a `250`-card synthetic library grid fixture for CW-07 mutation and pointer-move benchmarks (`reports/frontend-cleanup/inspect.cjs`).
- **Viewports, browser zoom, and app UI scale:** `320px`, `390px`, `768px`, and `1280px` in automated suites; `1280x1000` and `390x844` in visual capture batches; UI scales `0.75`, `1.0`, `1.25`, `1.5` covered by existing automated suites (`family-health.test.cjs`, `profiles.test.cjs`, `profile-polish.test.cjs`). Browser 200% zoom was not manually inspected in this pass.
- **Input methods and motion settings:** Programmatic pointer (`pointermove`, `pointerover`, `pointerout`, `pointerdown`, `click`) and keyboard (`focus`, `keydown` Escape/Enter/Space/Arrows) events; motion off (`0`) and normal (`1`/`1.1`) across automated suites.
- **Actor:** Shared shelf, unconfigured/configured Guardian, profile manager, Role editor, Group editor, and `401 profile_required` unauthenticated state.
- **Permission, source-availability, and setup states:** Unconfigured PIN, configured Guardian PIN (`423` -> unlock -> retry + single-use consumption + cancel `403`), disabled Guardian controls (`data-guardian-tooltip`), enabled/disabled Family Profiles, and `401 profile_required` recovery.

## Checks

| Check | Status | Evidence or reason |
| --- | --- | --- |
| Shared-owner fix and clean cascade | Passed | Permission rendering/reading unified in `web/access.js`; HTTP interception unified in `web/http.js`; tooltip/observer optimizations in `web/tooltips.js`, `web/sections.js`, `web/motion.js`; zero CSS overrides or `!important` additions. |
| All affected explicit palettes | Passed | All 14 explicit palettes verified programmatically in `tests/shared-ui-polish.test.cjs`, `tests/guardian-security.test.cjs`, and `tests/settings-regressions.test.cjs` (0px overflow, sticky headers, readable font sizes `>= 12px`). |
| Representative light/dark/expressive renders | Passed | Visually inspected before/after headless Chrome captures in Classic (dark), Light, and Cartridge (expressive) at `1280px` and `390px` under `reports/frontend-cleanup/{baseline,after}/`. |
| System and Randomize behavior, if affected | Not Applicable | Theme selection/resolution logic in `web/app.js` was untouched; existing suite coverage in `tests/family-health.test.cjs` still passed. |
| Narrow, intermediate, desktop, and relevant wide layouts | Passed | `320px`, `390px`, `768px`, `1280px` verified across `tests/guardian-security.test.cjs`, `tests/shared-ui-polish.test.cjs`, and visual captures (`0px` overflow on all 18 permission-table captures). |
| Zoom, app scaling, short viewport/on-screen keyboard | Open | App UI scales (`0.75–1.5`) passed in automated suites; manual 200% browser zoom and on-screen keyboard checks were not run (no CSS/layout dimensions were changed). |
| Default, hover, focus, selected, busy, disabled, error, success | Passed | Verified hover (`pointerover`/`pointermove`), keyboard focus (`focusin`/`Escape`), disabled Guardian tooltips, `423` unlock retry, cancel `403`, `403`/`428` error banners, and save feedback across `guardian-security.test.cjs`, `http-seam.test.cjs`, and `settings-regressions.test.cjs`. |
| Enter/Space, arrows/type-ahead, Escape, Tab/Shift+Tab | Passed | Existing keyboard dropdown/Escape/modal probes in `shared-ui-polish.test.cjs` and `settings-regressions.test.cjs` passed; tooltip `focusin` + `Escape` verified in `guardian-security.test.cjs`. Manual full Tab/Shift+Tab walkthrough not repeated since dialog focus order was unchanged. |
| Focus return, visible focused field, nested dialogs | Passed | Verified `#guardian-last-dialog` close returns to `#guardian-unlink-dialog` (`guardian-security.test.cjs`) and nested dialogs remain centered (`shelf-polish.test.cjs`, `shared-ui-polish.test.cjs`). |
| Accessible names, help, validation, dynamic-description cleanup | Passed | Verified `#profile-remove-close` updates to `Close Reset Group?`/`Close Reset Role?`, `aria-describedby` creation/update/removal/disconnect cleanup in `shared-ui-polish.test.cjs` and `guardian-security.test.cjs`, and help marks in `settings-regressions.test.cjs`. |
| Touch targets and deliberately bounded click regions | Passed | Verified 44px narrow targets (`shared-ui-polish.test.cjs`) and bounded checkbox label clicks (`profile-polish.test.cjs`). |
| Real foreground/background contrast in affected states | Passed | Inspected rendered PNGs in Classic, Light, and Cartridge; no color tokens or CSS rules changed. |
| Motion off, reduced motion, interrupted/rapid interactions | Passed | Verified `motion.js` resize/details animations and `selects.js` interrupted close across `family-health.test.cjs`, `profile-polish.test.cjs`, `settings-regressions.test.cjs`, and `shared-ui-polish.test.cjs`. |
| Empty/no matches, loading, offline, failed refresh, long content | Not Applicable | Catalog/empty/offline views in `web/app.js` were not modified; existing `frontend.test.cjs` and `library-flow-polish.test.cjs` checks passed. |
| Cancellation, draft retention, persistence, recovery | Passed | Verified PIN cancellation returns `403`, last-Guardian close retains `#guardian-unlink-dialog`, group custom rule drafts survive inheritance toggles, and `401 profile_required` recovers picker (`guardian-security.test.cjs`, `http-seam.test.cjs`). |
| Allowed and denied server paths, if affected | Open | Mocked `423`/`403`/`428`/`401` paths passed in `http-seam.test.cjs` and `settings-regressions.test.cjs`; real Go server integration (`tests/go/profiles_browser_test.go`, `scripts/verify-lane.sh`) pending combined validation with AGY2's backend changes. |
| Real artwork/assets, image loading, transforms, if affected | Not Applicable | Artwork rendering/editing was not modified; existing `card-layout.test.cjs` and `profile-polish.test.cjs` checks passed. |
| Performance and cleanup, if affected | Passed | Measured before/after on a 250-card grid + 300-event `pointermove` benchmark (see Verification log): `querySelectorAll('[data-guardian-tooltip]')` `300 -> 0`, active `getBoundingClientRect` `6000 -> 40` (-99.3%), `sections.js` grid-render queries `500 -> 0` (-100%), tooltip migration queries `502 -> 250` (-50.2%). |
| Physical screen-reader/browser check, if required | Open | Not performed in headless environment; accessible names and `aria-describedby` relationships were verified via DOM probes. |

## Theme coverage

- **Source of the supported palette list:** `#theme-select` options in `web/index.html` (`classic`, `light`, `dark`, `retro`, `neon`, `cartridge`, `cosmos`, `ion`, `rose`, `midnight`, `lattice`, `rain`, `storm`, `autumn`).
- **Palettes checked and affected states:** All 14 explicit palettes checked programmatically for Role/Group permission tables (`320px`, `768px`, `1280px`) and Family Controls / Logs dialogs (`390px`, `1280px`).
- **Captured representatives and why they cover the visual risks:**
  - `classic` (dark default): `#guardian-last-dialog` (`×` glyph), `#profile-remove-dialog` (`Reset Group?`), and Family/Role/Group permission tables at `1280px` and `390px`.
  - `light` (light surface/border contrast): Family/Role/Group permission tables at `1280px` and `390px`.
  - `cartridge` (expressive theme accents/borders): Family/Role/Group permission tables at `1280px` and `390px`.
- **Theme-switching or effect-specific checks:** `tests/guardian-security.test.cjs` previews all 14 themes sequentially while switching between Role and Group editors; `tests/family-experience.test.cjs` checks live theme preview restore on cancel.
- **Unchecked combinations and next action:** Visual PNG captures were taken on the 3 representative themes rather than all 14 palettes (no CSS/theme rules were changed).

## Verification log

| Command or manual path | Result | Artifact / reproduction |
| --- | --- | --- |
| `node tests/browser-pool.cjs -- node reports/frontend-cleanup/inspect.cjs baseline` | Passed (baseline defects & hot paths reproduced) | `reports/frontend-cleanup/baseline/metrics.json` and 8 PNGs (`closeText: "?"`, `title: "Reset Role?"`, `mutationSectionQsa: 500`, `mutationTooltipQsa: 502`, `pointerZero.qsaGuardianCalls: 300`, `pointerLocked.qsaGuardianCalls: 300`, `pointerLocked.gbcrCalls: 6000`) |
| `node tests/browser-pool.cjs -- node reports/frontend-cleanup/inspect.cjs after` | Passed (all defects fixed, 0px overflow across 18 permission captures) | `reports/frontend-cleanup/after/metrics.json` and 20 PNGs (`closeText: "×"`, `title: "Reset Group?"`, `mutationSectionQsa: 0`, `mutationTooltipQsa: 250`, `pointerZero.qsaGuardianCalls: 0`, `pointerLocked.qsaGuardianCalls: 0`, `pointerLocked.gbcrCalls: 40`) |
| `Get-ChildItem web\*.js, tests\*.cjs \| ForEach-Object { node --check $_.FullName }` | Passed | All `web/*.js` and `tests/*.cjs` parse cleanly under Node `v26.13.1` |
| `node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs` | Passed (`231/231`, `0` fail, `0` skip, `449.1s`) | Full frontend + headless Chrome browser-pool suite including new `tests/http-seam.test.cjs` and expanded `tests/guardian-security.test.cjs` |

- **Visual inspection batch:** Inspected baseline PNGs (`cw01-guardian-last-classic-1280.png`, `cw02-reset-group-classic-1280.png`, `family-rules-classic-1280.png`, `role-rules-classic-1280.png`, `group-rules-classic-390.png`) confirming the `?` glyph, `Reset Role?` title, and baseline permission-table layouts.
- **Corrections made together:** Fixed CW-01, CW-02, CW-07, CW-08, CW-09, CW-12, and formatted touched modules/handlers (CW-13). During testing, caught and fixed two real edge cases: checking `ctx.canRetry` before re-prompting on `423` in `web/access.js`, handling Chrome's `file://` URL origin (`base.protocol === 'file:'`) in `web/http.js`, and skipping leaf tooltip-description `<span>` elements in `web/sections.js` and `web/motion.js` so `mutationSectionQsa` dropped from `250` to `0`.
- **Confirmation batch:** Inspected after PNGs (`cw01-guardian-last-classic-1280.png`, `cw02-reset-group-classic-1280.png`, `family-rules-light-1280.png`, `role-rules-cartridge-1280.png`, `group-rules-light-390.png`, `family-rules-cartridge-390.png`) confirming crisp `×` glyph, `Reset Group?` heading, aligned columns, legible contrast, and `0px` horizontal overflow.
- **Detector candidates accepted/rejected, if used, with reasons:** Not used.
- **Harness limitations distinguished from application defects:** On Windows `file://` fixtures (`tests/browser-fixture.cjs`), `new URL('/api/...', location.href)` yields `origin === 'file://'` in Chrome and `pathname === '/C:/api/...'`; `web/http.js` normalizes `file:` protocol drive prefixes cleanly without affecting live `http(s):` origin checks.

## Findings and decisions

| Severity | Finding / user impact | Owner or next action | Status |
| --- | --- | --- | --- |
| P3 | CW-01: `#guardian-last-close` displayed `?` instead of `×`. | Fixed in `web/index.html` + verified in `tests/guardian-security.test.cjs`. | Fixed |
| P3 | CW-02: Resetting a default Group displayed `Reset Role?`. | Fixed in `web/profiles.js` + verified in `tests/guardian-security.test.cjs`. | Fixed |
| P2 | CW-07: Unthrottled `pointermove` DOM scan and body-wide observer fan-out. | Optimized `web/tooltips.js`, `web/sections.js`, `web/motion.js`, `web/access.js` + measured 99.3–100% scan reductions. | Fixed |
| P2 | CW-08 (frontend): Duplicated permission-table rendering and `readRules` loops. | Consolidated into `GameShelfAccess.renderRules` / `readRules`. | Fixed |
| P2 | CW-08 (cross-stack): Duplicated wipe-action list (`web/access.js:13`), 16 theme IDs (`setup.go`/`web/index.html`/`web/app.js`), and 51 avatar IDs (`profile_avatar.go`/`web/avatars.js`). | Coordinate Go + frontend contract in a follow-up pass once backend/frontend changes merge. | Deferred (Follow-up) |
| P2 | CW-09 (fetch seam): Stacked `window.fetch` monkey-patches in `web/access.js` and `web/profiles.js`. | Consolidated into `web/http.js` (`window.GameShelfHTTP`). | Fixed |
| P2 | CW-09 (globals): ~60 implicit globals declared in `web/app.js`. | Deferred `window.GameShelfShell` migration to avoid sweeping aesthetic churn outside feature work. | Deferred (Follow-up) |
| P3 | CW-12: Append-then-remove action button churn in `web/profiles.js`; 118 CSS `!important` rules. | Removed DOM churn in `renderManagement()`; intentionally preserved CSS `!important` rules per guide §3. | Fixed / Policy Retained |
| P3 | CW-13: Dense single-line frontend handlers. | Formatted all touched files/handlers; broad repo-wide JS/HTML formatting deferred to a dedicated formatting-only pass. | Partial (Deferred repo-wide) |

## Handoff

- **Changed files / shared contracts:**
  - Added `web/http.js` (`window.GameShelfHTTP` — auto-selected by `.github/scripts/promote.py` as `web/*.js`, loaded first in `web/index.html`).
  - Updated `web/index.html`, `web/access.js` (`GameShelfAccess.renderRules` / `readRules` + `'access'` HTTP interceptor), `web/profiles.js` (`'profiles'` HTTP interceptor + `renderRules`/`readRules` reuse + CW-02/CW-12), `web/tooltips.js`, `web/sections.js`, `web/motion.js`.
  - Updated `tests/browser-fixture.cjs`, `tests/guardian-security.test.cjs`; added `tests/http-seam.test.cjs`; added this report `docs/frontend-cleanup-review.md`.
- **Guide, regression, and release-note updates:** The integration pass updated the standing guide with HTTP and permission-table ownership; regressions added to `tests/guardian-security.test.cjs` and `tests/http-seam.test.cjs`; the coordinator updated `docs/codebase-review.md` with implementation status.
- **Remaining P0/P1 failures:** None.
- **Other follow-ups with reproduction and scope:**
  1. Combined live-server verification with AGY2's Go backend changes (`sh scripts/go-test.sh test ./...`, live `profiles_browser_test.go`, `scripts/docker-smoke.py`, `scripts/verify-lane.sh`).
  2. Cross-stack constant deduplication (CW-08: reset-action list from `/api/access`, shared theme/avatar registries with Go).
  3. Incremental `GameShelfShell` namespace migration (CW-09) and dedicated repo-wide formatting-only PR (CW-13).
  4. Queued profile feature issues `#122–#127` (intentionally excluded from this pass).
- **Working tree / commit / Edge push status:** Implementation committed on `cleanup/codebase-review` and pushed to [Edge PR #128](https://github.com/ShannonWetnight/GameShelf/pull/128); publication and stable promotion remain separate.
- **CI status and link, if checked:** Not run (local verification only).
- **Image publication or stable-release status, if requested:** Not requested and not performed.
