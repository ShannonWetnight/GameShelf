# UI polish review: settings, health, Family Controls, and log filters

Standing standard: [UI polish guide](ui-polish-guide.md).

## Scope and outcome

- Implementation baseline: `d9a6ac6`; PR rebased onto `98e92f3`, preserving
  the newer health-history and admin-flow fixes.
- Health uses a conventional refresh icon. Blank/zero intervals disable monitoring;
  unchecked monitoring saves without interval validation. Saved options update the
  current health snapshot so reopening configuration reflects the saved value.
- Health centering uses native inset/margins, independent of opening transforms.
- Family Controls owns the animated, immediately saved enable switch. Manage
  Profiles and settings PIN configuration remain disabled until profiles are on.
  First-time enabling retains required Guardian PIN creation and cancellation.
- The existing permission editor is a separate submenu. Guardian management stays
  in Manage Profiles; standalone PIN creation is absent from the main hub.
- Settings descriptions have question marks. Access explanations appear on
  dropdown choices, and the Sort trigger hint is suppressed while its menu opens.
- Application log sources use a checkbox dropdown in the top layer. Clear filters
  appears beside it only when at least one source is excluded.
- Server authorization and persistence routes are unchanged.

## Environment and fixtures

- Windows; Node v26.13.1; installed Chrome through the repository browser harness.
- Actual frontend with deterministic mocked API responses, disposable browser
  contexts, one game, two health sources, default roles/groups, and Guardian states.
- CI follow-up also runs the real Go profile integration server with Chromium in
  a disposable Linux builder container; application data uses test directories.
- New geometry checks: 390px and 1280px widths, UI scale 1, motion on; focused
  behavior checks also use motion off. Existing suites exercise additional scales.
- Captures and command output: ignored `reports/settings-regressions/`.

## Checks

| Check | Status | Evidence or limitation |
| --- | --- | --- |
| Shared owners and cascade | Passed | Tooltip marks/suppression in tooltips.js; placement in guardian.css; existing conflicting switch positioning corrected |
| All explicit palettes | Passed | Hub and open log checklist bounds/overflow across all 14 palettes at desktop and narrow widths |
| Representative renders | Passed | Classic health, Light hub, Cartridge settings and log checklist inspected |
| System/Randomize | Passed | Existing theme regression; palette resolution unchanged |
| Narrow and desktop | Passed | New 390/1280 probes plus existing permission/layout regressions |
| Additional zoom, short viewport, on-screen keyboard | Open | New hub/checklist not exhaustively checked at these combinations |
| Default, selected, disabled, success, error, cancellation | Passed | PIN setup success/cancel, Guardian approval cancellation, denied configuration rollback, disabled hub controls, interval validation |
| Keyboard and focus | Passed | Checklist Escape returns to summary without closing logs; existing shared select focus/keyboard checks |
| Actual Tab/Shift+Tab and screen reader | Open | No physical assistive technology or complete Tab traversal pass |
| Names, descriptions, question marks | Passed | Explicit hub action names; existing description retention and new settings mark checks |
| Touch targets | Partial | Existing shared narrow target probes pass; switch uses bounded native label activation |
| Contrast | Open | Token-based controls visually inspected; no complete measured contrast audit |
| Motion and positioning | Passed | Initial/final health center comparison with motion on; shared motion-off regressions; animated switch respects motion-off/reduced-motion CSS |
| Empty/loading/offline/failed refresh | Partial | Existing health/status tests retained; complete new live offline flow not exercised |
| Persistence/recovery | Passed (fixture) | Save payloads, snapshot refresh, denied-save rollback, first PIN, setup and profile persistence regressions |
| Allowed/denied server paths | Partial (live) | Real profile sign-in, Guardian management, restricted routes, library grants, and session revocation passed; monitoring/configure saves remain fixture-verified |
| Artwork | Not Applicable | No artwork changes; root-relative asset warnings in file fixtures are harness limitations |
| Cleanup/performance | Passed | Existing tooltip cleanup checks; checklist closes with parent and on viewport resize; no continuous position loop added |

## Verification log

- `node --test tests/settings-regressions.test.cjs`: 9 passed, 0 failed; focused health, tooltips,
  enable/PIN/cancellation/failure, checklist, help marks, palette geometry, and
  initial placement checks.
- Combined browser-pool run: family-health, family-experience, profile-polish,
  profiles, shared-ui-polish, and settings-regressions: 107 passed; one new test
  timed out awaiting Guardian approval because its fixture lacked the approval.
  Correcting that fixture made the isolated test pass; the focused suite was rerun.
- `node --check` on all six modified JavaScript modules: passed.
- After rebasing onto current `edge`, the focused suite and newer admin-flow
  regressions passed together: 14 passed, 0 failed.
- `git diff --check`: passed.
- Visual inspection: seven captures, followed by one confirmation batch fixing
  switch thumb placement, new text glyphs, and parent clipping of the checklist.
- Mechanical detector: reviewed candidates. Existing theme glows/backgrounds,
  compact spacing/type, nested profile panels, and themed borders are established
  product patterns. Missing assets are file-fixture limitations. No visual-world
  redesign or unrelated detector cleanup was applied.

## Handoff

- CI follow-up corrected the lightweight frontend VM's missing window event and
  popover APIs and updated the remaining management/live journeys to visit the
  new Family Controls hub before Manage Profiles. Application code is unchanged.
- Frontend VM suite: 71 passed (previously 70 failures from missing browser APIs).
  Real-server `TestFamilyProfilesLiveBrowser`: passed in the Linux container.
- Complete browser-pool suite after the CI corrections: 256 passed, 0 failed.

- Existing tests were updated for intentional hub navigation and immediate switch
  persistence; obsolete expectations for the removed profile save button were
  replaced. The policy validator remains tested at its own editor seam.
- No known P0/P1 issue remains in the checked paths. Open checks above describe
  verification limits, not certified behavior.
- Prepared as a PR targeting `edge`; no container publication or release performed.
