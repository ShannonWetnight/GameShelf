# UI polish review: Guardian security and group permissions

This pass follows the [standing UI guide](ui-polish-guide.md) and its review
template. Baseline: `97da0dd`; changes remain uncommitted in the working tree.

## Scope and outcome

- Remove cross-Guardian PIN uniqueness and ambiguous slot attribution.
- Require the selected Guardian's current PIN to change that PIN, including
  changes made through another Guardian's authorized management session.
- Allow credential removal to delete the named linked Guardian profile. Confirm
  removal of the final Guardian separately; disable profiles, clear shared home
  preferences/access policy, and preserve libraries and unrelated profiles.
- Recover the shared shelf when Family Profiles is disabled.
- Keep roles as reusable permission presets. Give groups an optional custom rule
  bundle using the same editor. A custom bundle replaces that group's inherited
  roles; separate assignments continue to combine grants. No migration rewrites
  existing assignments. Guardian permissions and individual content limits remain.
- Correct paint alignment, scrolling headers, assignment-card separators, picker
  actions, and photo toolbar behavior. Paint controls now follow themed icon
  colors rather than the selected assignment color.

Owners: Go credential/profile/access handlers; `web/profiles.js`, `web/access.js`,
semantic markup, `experience.css`, and `guardian.css`.

## Environment and fixtures

- Windows; Node 26.13.1; installed Google Chrome in headless mode.
- Backend: real Go handlers with temporary test data, mocked frontend fixtures,
  and the opt-in real-server Chrome journey. No personal GameShelf data used.
- Go 1.27.3 in Docker; `gameshelf:guardian-test-builder` includes the Edge-only
  connector fixture commands. The production connector remains unchanged.
- Viewports: 320, 390, 768, 1280, 1920 CSS pixels; ordinary app scale. Existing
  profile/shared UI suites additionally cover manual/automatic scaling and motion.
- Actors: shared shelf, Child member, Guardian-authorized management session,
  profile-bound Guardian credentials, and disabled-family state.
- Physical screen reader, actual browser 200% zoom, and touch hardware were not
  exercised in this pass; automated narrow/scaling probes are supporting evidence.

## Checks

| Check | Status | Evidence or reason |
| --- | --- | --- |
| Shared owner and clean cascade | Passed | Shared permission renderer and shared paint class; no palette-specific layout patches |
| All explicit palettes | Passed | 140 role/group geometry cases; 14 paint-theme cases; persistent header regression at 320/768/1280 |
| Representative renders | Passed | Classic, Light, Cartridge, Rose, Neon; picker and existing-PIN editor captures |
| System/Randomize | Not Applicable | Resolver and selection behavior unchanged; ordinary theme suites remain in the browser sweep |
| Narrow/intermediate/desktop/wide | Passed | 320/390/768/1280/1920 geometry and screenshots |
| Zoom/short keyboard viewport | Open | No physical keyboard-overlay or actual 200% browser zoom check |
| Default/disabled/error/success/cancel | Passed | PIN denial/success, Guardian locks, removal cancel, group draft/save/reopen, empty picker recovery |
| Keyboard/custom selects/focus | Passed | Shared custom-select and modal regressions; accessible icon names and native color-input focus outline retained |
| Accessible help | Passed | PIN Settings hint, current-PIN description, named delete acknowledgment, named footer icons |
| Touch target/click geometry | Passed | Shared bounded checkbox rules; 44px narrow paint and footer hit areas |
| Contrast | Open | Paint inherits established icon tokens; full physical/per-state contrast audit not claimed |
| Motion | Passed | Existing motion-off, interrupted-close and shared interaction regressions; no new animation lifecycle |
| Empty/offline/long content | Passed | Existing family/library/shared UI suites; disabled empty profile picker explicitly covered |
| Draft/persistence/recovery | Passed | Group custom toggle retains draft; save/reopen/backup; real-server disable recovery |
| Allowed/denied server paths | Passed | Selected PIN verification, profile-bound identity, group allow/deny, last-Guardian consent |
| Real artwork | Passed | Real avatar files in fixtures and live browser; photo-present and fallback toolbar cases |
| Performance/cleanup | Not Applicable | No new timers, observers, or global rendering loop; changed hint lifecycle uses shared tools |
| Physical screen reader | Open | Not available in this automated pass |

## Theme coverage

Explicit palettes: Classic, Light, Dark, Retro, Neon, Cartridge, Cosmos, Ion,
Rose, Midnight, Lattice, Rain, Storm, Autumn. The source selector remains the
authority. Theme switches took place with the editors open. Scrolling-header
coverage checks include hit testing above scrolling controls, not just CSS values.

The first render batch exposed a five-pixel horizontal overflow caused by a
leftover negative header margin. Removing it produced a clean 140-case
confirmation. Paint alignment is now measured at the input center, independently
of its label. Final paint-icon colors match standard themed close icons in all
14 palettes. Shared palette-specific effects were preserved.

## Verification log

| Command/path | Result | Evidence |
| --- | --- | --- |
| `docker run ... gameshelf:guardian-test-builder go test ./... -json` | Passed: 239 cases, six opt-in/environment skips | `reports/guardian-release/go-fixture-tests.jsonl` |
| Focused Guardian/group tests after final preservation assertion | Passed | `guardian_security_test.go` |
| `node --test tests/guardian-security.test.cjs` | Passed: seven tests | Palette/scrolling, deletion confirmation, group rules, photo fallback, PIN field ownership |
| Profile/shared/header/family focused suites | Passed | `reports/guardian-release/browser-checks.log`, `final-browser.log` |
| Full `node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs` | Passed: 263 tests | `reports/guardian-release/full-browser.log` |
| Real-server `TestFamilyProfilesLiveBrowser` | Passed | `reports/guardian-release/live-browser.log`; includes disable recovery and last-Guardian deletion with unrelated-profile/library preservation and preference reset |
| Geometry and paint capture probes | Passed | `reports/guardian-release/geometry.json`, `paint-themes.json`, PNG captures |
| `node --check` changed production JS; `git diff --check` | Passed | No syntax or whitespace errors |
| `docker run ... gameshelf:guardian-test-builder go vet ./...` | Passed | No diagnostics |
| Impeccable detector | Reviewed | Existing theme effects and layout warnings; intentional requested Guardian/photo glow retained |

An initial Go run used the production connector and failed two network fixture
starts with `unknown command "serve"`. Rebuilding with
`tests/connector-builder.Dockerfile` resolved those failures. No production
connector capability was added.

Detector broken-image candidates came from its standalone rendering context;
real profile artwork was checked separately. Existing small theme text,
background effects, and reset-control transitions are outside this pass. The
requested gold shield and photo hover glow are intentional product styling.

## Findings and handoff

No known P0/P1 failure remains in the changed paths. Physical accessibility/zoom
coverage above remains open; this record does not claim WCAG certification.
Backend/browser tests and captures are local verification, not release CI.
This verification record predates integration. The user subsequently authorized
committing and merging through an Edge PR with CI monitoring. Image publication
and stable release remain outside that authorization.
The historical UI audit was left unchanged; the standing guide and README record
the new contracts.

The narrow Gemini Neon group-enforcement review is complete. Its findings were
reproduced with failing regressions and resolved:

- Partial custom rule maps inherit omitted actions from the group's selected
  roles, including older backup documents. They do not implicitly grant access.
- Loading/restoring custom group rules normalizes Wipe to Guardian protection;
  backups with custom Guardian-group permissions remain invalid.
- Customization requires a selected role. New drafts use a restricted seed, and
  cancelling an administrative preset clears its inherited draft.
- Administrative warnings evaluate effective custom rules. Confirming a
  save-time warning completes the save; cancelling preserves the editor draft.
- Regression coverage includes custom administrative acknowledgment, invalid
  modes/categories, partial-map inheritance, backup normalization, Guardian
  validation, cancellation, and confirmation-driven saving.

Follow-up evidence: `reports/guardian-release/review-browser.log` and
`review-go.jsonl`; the real-server integration was rebuilt from the updated
source and rerun. All 52 focused browser tests, the complete backend suite,
the rebuilt real-server journey, vet, and the final partial-document regression
pass. No additional delegate was started for these fixes.
