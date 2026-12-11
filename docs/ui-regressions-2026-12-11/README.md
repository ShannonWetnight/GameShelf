# Edge settings and profile regression review, 2026-12-11

This pass follows the [UI polish guide](../ui-polish-guide.md) and
[review template](../ui-polish-review-template.md). Target branch: `edge`.
Source baseline: `df3f6e89ba55023b5fb2355d717eda37000794df`.
The implementation was prepared on `fix/edge-profile-settings-regressions`.

## Scope and outcome

- Restore the compact Basic/Advanced selector and photo-led Profile Manager
  tiles with corner actions; remove redundant profile frames and footers.
- Limit explanatory settings hover help to text, remove question-mark icons,
  retain accessible descriptions, and keep input focus rings inside bounds.
- Remove fractional-scale checkbox edge artifacts while retaining checked,
  mixed, disabled, keyboard-focus and native forced-colors behavior.
- Put theme selection beside name generation in a stable three-step Add Profile
  walkthrough, with functional photo editing, completed-step navigation and
  standard bottom actions.
- Open a profile dropdown with preferences, switching and sign-out actions.
- Reuse PIN-authenticated profile proof for a personal Settings shell gate;
  retain separate action approval, Guardian authority, expiry, revocation,
  disabled access and fresh destructive-action proof.

Shared owners are `web/styles.css`, `web/experience.css`, `web/settings-ui.js`
and `web/tooltips.js`. Profile behavior and styling remain in `web/profiles.js`,
the profile wizard in `web/index.html`, and `web/guardian.css`. Authorization
changes are in `cmd/gameshelf/access.go`, `guardian_credentials.go`,
`profiles.go`, `web/access.js` and the Settings entry handler in `web/app.js`.

## Reported evidence and issues

These images are the user's original defect references. Their build revision,
theme, viewport and UI scale were not independently recorded; they are historical
evidence, not captures of the final implementation.

| Issue | Reference |
| --- | --- |
| [#156: Basic/Advanced dimensions](https://github.com/ShannonWetnight/GameShelf/issues/156) | [Settings toggle](settings-toggle.png) |
| [#157: settings hover help](https://github.com/ShannonWetnight/GameShelf/issues/157) | [Settings help](settings-help.png) |
| [#158: repeated PIN prompts](https://github.com/ShannonWetnight/GameShelf/issues/158) | Source and server-backed authorization checks |
| [#159: checkbox artifact](https://github.com/ShannonWetnight/GameShelf/issues/159) | [Checkbox edge](checkbox-artifact.png) |
| [#160: profile layout](https://github.com/ShannonWetnight/GameShelf/issues/160) | [Layout 1](profile-layout-1.png), [layout 2](profile-layout-2.png), [layout 3](profile-layout-3.png) |
| [#161: focus clipping](https://github.com/ShannonWetnight/GameShelf/issues/161) | [Nickname](nickname-focus.png), [Theme](theme-focus.png) |
| [#162: Add Profile flow](https://github.com/ShannonWetnight/GameShelf/issues/162) | [Photo editing](photo-edit.png), [step headers](wizard-headers.png) |
| [#163: profile menu](https://github.com/ShannonWetnight/GameShelf/issues/163) | [Former preferences entry](preferences-dialog.png) |

## Environment and coverage

Implementation and frontend checks used Windows, Node 26.13.1 and headless
Chrome with deterministic frontend fixtures. Go checks used disposable Docker
containers with a read-only source mount. No household library was used.

| Check | Status | Evidence or limit |
| --- | --- | --- |
| Shared owners and cascade | Passed | Shared fixes and profile-specific overrides reviewed against neighboring rules |
| All explicit palettes | Passed, automated | Existing suites cover all 14 palette IDs for toggle geometry, profile overlays and permission layouts |
| Representative renders | Passed, fixture evidence | AGY agents inspected Classic, Light and Cartridge at desktop and narrow widths; local captures under ignored `reports/profile-ui-*` and `reports/shared-ui-regressions-*` |
| Narrow, intermediate and desktop | Passed, automated | Profile checks at 320, 390, 768 and 1280px; shared checks at 320, 390 and 1280px |
| UI scaling | Passed, automated | Shared controls checked at 0.75, 1, 1.25 and 1.5 app scale |
| Actual 200% browser zoom | Not run | App scale and viewport checks are not browser-zoom evidence |
| Hover, focus and mixed checkbox state | Passed, automated | Shared UI suite, including text-only pointer help and inset input focus |
| Keyboard menu navigation | Passed, automated | Arrow/Home/End/Escape paths and focus return; Tab handler returns focus to trigger before native traversal |
| Drafts, cancellation and failed saves | Passed, automated | Wizard/profile suites retain drafts, suppress late responses and prevent duplicate saves |
| Failed sign-out recovery | Passed, automated | Shelf remains visible after rejected logout and preferences can reopen |
| Accessible names and help | Passed, automated | Existing labels/descriptions retained; no decorative help tab stops |
| Narrator / physical screen reader | Not run | Requires manual verification |
| PIN authorization boundaries | Passed, automated | Targeted Go tests cover authenticated/unprotected/expired sessions, explicit Guardian and disabled rules, per-action approval and fresh wipe proof |
| Personal permit isolation | Passed, automated | Cross-profile replay denied; logout revokes the approval session; shelf member receives no session PIN authority |
| Live server browser path | Passed on final runtime source `d803f5f` | Real Go httptest server with host Node/Chrome; recorded separately from mocked frontend coverage |
| System/Randomize theme behavior | No selection-model change | Existing resolver retained; no claim of an additional manual OS-theme sweep |
| Full release/container/network readiness | Not claimed | This UI pass does not certify publication readiness |

## Verification log

- AGY2's integrated browser sweep passed 231 tests with no failures or skips:
  `node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs`.
- After adding mixed-state checkbox coverage, the coordinator ran
  `node --test tests/shared-ui-polish.test.cjs`: 8 passed, no failures or skips.
- Go vet and the full application/web suite passed in the PIN implementation
  pass before its new test was added. The subsequent focused security suite
  passed, including `TestSignedInSettingsShellAndSessionPINBoundaries`.
- The coordinator then ran `TestPersonalPINPermitRevokedOnProfileLogout` and
  `TestSignedInSettingsShellAndSessionPINBoundaries` in Go 1.27.5 Docker: passed.
- The coordinator's profile review corrections passed 55 focused browser tests
  (`profile-polish` and `family-experience`), including failed sign-out recovery.
- AGY4's pre-merge root Go vet/test pass ran non-root in Linux: 206 top-level
  passes, no failures, one opt-in live-browser skip. Connector vet/tests passed
  all three top-level tests. The opt-in live-profile test then passed separately
  against a disposable real Go server using host Node/Chrome.
- The Linux Python pass ran 55 tests: 47 passed, eight skipped because no
  separate `main` checkout was supplied. The publisher shell test passed.
- These pre-merge results are archived under ignored
  `reports/edge-regressions-20261211/snapshot-df3f6e8/`. Integration of upstream
  `edge` commit `986ea2796a035128cc8732695f684fb8b50d6a30` requires a final rerun;
  these results alone do not verify the merged source.
- The post-merge `faafc09` snapshot passed connector vet/tests and Linux
  Python/publisher/hygiene checks. Its Go compilation caught a dropped `time`
  import in the merged test file; commit `3ffdb6f` restores it.
- The exact committed `faafc09` browser sweep ran 257 tests: 256 passed and one
  failed. The failure exposed Add Profile buttons remaining busy after an
  in-flight submission was cancelled. The fix resets action state on open and
  cancel while retaining stale-response isolation. The affected profile suite
  then passed all 53 tests, including the restored Guardian PIN submenu check.
  This is reported as a full-sweep result plus an affected-suite rerun, not a
  new passing full sweep.
- The final backend recheck passed on `d803f5f0284eeea9bb9312e7b7ce6728f34ae060`:
  non-root Linux Go vet and the root Go suite passed (209 top-level passes,
  no failures; the opt-in browser test and subprocess helper skip when invoked
  as ordinary top-level tests). The subprocess migration helper passed within
  its acceptance test. Windows cross-compilation and the separate real-server
  `TestFamilyProfilesLiveBrowser` passed in 8.96 seconds.
- Exact commands and logs are under ignored
  `reports/edge-regressions-20261211/recheck-3ffdb6f/`, including
  `go-root-d803f5f.log` and `live-profiles-browser-d803f5f.log`. Subsequent changes
  to this review record do not change the verified runtime source. GitHub
  checks are reported separately in [PR #164](https://github.com/ShannonWetnight/GameShelf/pull/164).

## Review decisions and remaining limits

### Existing regression coverage

The removed `tests/profile-polish.test.cjs` test `the second Guardian offer
appears after first Guardian creation and No leaves the manager open` is covered
by `creating the first Guardian profile atomically links it, offers a second
Guardian, leaves the manager open on No, and locks Guardian permissions in Edit
Profile without another PIN` in the same file. Its assertions map directly:
`wizardOpen` to `wizard`, `parent` to `parent`, `offerAfter` to `offerAfter`,
`no` to `no`, and `noUnlock` to `noUnlock`. The survivor retains the setup,
profiles-disabled, no-PIN and `motion: 1.1` fixture and adds editor checks.
The separate Guardian PIN submenu test is retained with all four assertions.

Other changed test names reflect the requested behavior changes: the existing
profile walkthrough, avatar preferences, first-Guardian and help-row cases
remain in `tests/profile-polish.test.cjs`; compact settings remains in
`tests/profiles.test.cjs`; Profile Manager geometry remains in
`tests/family-experience.test.cjs`. Their assertions now follow the three-step
flow, dropdown entry, text-only help and photo-corner actions. The old
question-mark and narrow-footer expectations were intentionally replaced by the
user's new requirements; palette/viewport, permission, draft and recovery
coverage was retained.

IBM Bob independently reviewed the shared controls, PIN changes and profile
flow. The coordinator checked findings against source, fixed menu Tab recovery
and failed-sign-out clearing, and added permit-isolation and member-boundary
coverage. Reported missing desktop tile styles already exist in
`web/experience.css`; native `disabled` semantics do not need duplicate
`aria-disabled`. Existing `accent-color` declarations remain useful for the
native forced-colors fallback.

The Deslop pass reviewed the actual PR #164 file list and diff from `edge`
`986ea2796a035128cc8732695f684fb8b50d6a30` to
`3ffdb6f2973c07a64271f5dd66754bab56f8a1f7`, plus the proposed wizard-action
reset fix. No further cleanup was needed; deliberate security checks and
existing project patterns were retained.

Adult defaults still require Guardian approval for Advanced and management
actions. Changing those defaults is a separate policy follow-up; this pass
removes redundant Settings-shell challenges without converting protected
actions to unrestricted access. Compact photo-corner controls preserve the
established tile composition; the walkthrough's bottom actions retain the
shared desktop size and 44px narrow/coarse-pointer height.

Unrelated existing agent/skill documentation and test changes remain outside
the implementation scope. Existing timing fixes in affected profile/settings
suites are retained where those suites also needed flow updates.
