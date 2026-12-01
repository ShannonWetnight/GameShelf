# Edge UI polish audit

For ongoing standards and repeatable passes, use the [UI polish guide](ui-polish-guide.md) and [review template](ui-polish-review-template.md). This audit is a historical record, not the standing specification.

Baseline: `b57786ce23bc316d0fa172feda4e8454d430c8b2`, 2026-11-30.
Status: the first shared UI polish pass is implemented; wider live-server
coverage remains open. The findings below describe the original audited baseline.
The subsequent [library-flow review](ui-library-flow-review.md) records live
details/files, cover editing, and Playlist coverage, plus shared focus and mobile fixes.
The subsequent [administration-flow review](ui-admin-flow-review.md) records
Library Manager/Health/history, logs, backups, and confirmation coverage.
Preserve GameShelf's existing identity, theme choices, library interactions, and
permission model. This is refinement of an existing application.

## Implementation integrity verdict

The interface has a coherent GameShelf identity: the library, Settings, profile
management, and setup share colors, controls, dialogs, and icon feedback. It needs
targeted usability work, rather than a replacement visual system. Shared-control
behavior is the first priority because it affects many screens simultaneously.

The mechanical detector returned 82 candidates. Its repeated glow/gradient
warnings conflict with the established game-library themes and are not accepted
as defects. Its layout-animation and reduced-motion concerns need behavioral or
timing evidence before becoming performance findings. No detector result is
treated as proof of AI authorship or as a reason to replace the product's style.

## Shared polish delivered

- Keyboard choices restore focus to the source select, including after closing
  motion, without moving focus back after the user has moved elsewhere.
- Settings keep their hidden descriptions attached to the owning controls;
  visual hints are not required for access to help. Dynamic tooltip descriptions
  preserve preexisting relationships and clean up when controls are removed.
  Repeated Configure buttons name the setting they manage.
- Shared base styles increase narrow/coarse-pointer action targets to 44px,
  including dialog controls, card actions, and the Home/refresh controls.
  Hidden reset controls retain their collapsed geometry.
- Network, source, export, and restore dialogs keep action footers visible;
  scroll padding leaves room for focused fields. The network footer stacks
  connection testing above Cancel/Add on narrow screens.
- The Network editor retains its required server-boundary confirmation and
  existing warning text. The detailed explanation is expandable and remains
  associated with the confirmation.
- Permission fields have explicit Access/Category labels on narrow screens and
  retain the desktop columns. Category groups use shared separators rather than
  repeated nested outlines; Show controls remain explicit.

All changes use the shared components and existing semantic color tokens. No
individual palette was restyled. Regression probes cover the 14 explicit
palettes at narrow and desktop widths; confirmation captures included Light and
Cartridge alongside the Classic baseline. Physical screen-reader testing and
the remaining live-server/large-library coverage below are still outstanding.

Validation: the complete browser suite passed all 234 tests. Updated expectations
cover the intentional 44px mobile save target and retained hidden descriptions;
new regressions exercise focus restoration, description updates/removal, sticky
actions across palettes, and permission fields at 320px and desktop widths.
Edited JavaScript passed syntax checks. The detector was run once for this pass;
existing theme effects and fixture-relative missing-image warnings were reviewed
as contextual candidates, not treated as automatic redesign requirements.

The baseline five findings have corresponding fixes in this pass. The baseline
score is retained as history rather than implying a completed accessibility
certification or exhaustive UI review.

## Coverage and evidence

Rendered the actual HTML/CSS/JavaScript through the existing
`tests/browser-fixture.cjs` Chrome harness, with deterministic API responses.
Captured desktop (1280px) and narrow (390px) views of 13 surfaces:

- Library grid and list.
- Basic and Advanced Settings.
- Library Manager and Library Sources.
- Network editor and first-time setup.
- Profiles manager, profile editor, role editor, and group editor.
- Guardian PIN entry.

Captured 26 initial views and a bounded confirmation pass. Additional probes
checked custom-select keyboard behavior and the text tokens of 14 explicit
theme palettes. These are fixture-driven UI checks, not a full end-to-end
assessment of the running server. Some file-based fixtures do not resolve
root-relative artwork/logo URLs correctly; broken images and blank artwork in
those captures are excluded from product findings. Populated-library artwork
and visual cover quality still need a live-server pass.

Local artifacts are under ignored `reports/ui-audit/`: `metrics.json`,
`confirmation.json`, and the named screen captures. The detector output is
`reports/ui-audit-detector.json`. These files are audit evidence, not release
assets. There were no UI code edits during this audit.

## Provisional health score

| Dimension | Score | Evidence and limits |
| --- | --- | --- |
| Accessibility | 2/4 | Sampled controls have names, but confirmed selection focus loss and missing tooltip/control descriptions need attention. Screen-reader testing remains outstanding. |
| Performance | 3/4 | Existing lightweight frontend and bounded tests are strengths. No measured frame-time regression was established; large-library profiling remains outstanding. |
| Responsive design | 3/4 | No horizontal overflow in the 26 sampled surfaces; small action targets and dense permission/settings layouts remain. |
| Theming | 3/4 | Sampled main/muted text tokens passed normal-text contrast on elevated backgrounds across 14 palettes. Hover, disabled, image-overlay, and error combinations are not certified. |
| Implementation integrity | 3/4 | Strong shared visual identity; shared focus/help behavior needs correction before individual-screen refinement. |
| **Total** | **14/20** | **Good, with focused fixes required. This is a prioritization aid, not WCAG certification.** |

Five actionable findings: one P1 and four P2. No P0 blocker was established.

## Findings

### P1: Choosing a custom select loses keyboard focus

Location: `web/selects.js`, `choose()` and `close()`.
Category: Accessibility / interaction integrity.

Reproduction: open Settings, focus Theme, open its menu with Arrow Down, move to
an option, and press Enter. The browser probe observed focus on `gs-select-menu`
while open, then `BODY` after selection. `choose()` calls `close(false)`, and the
selected control does not regain focus when the menu closes. In a long settings
or permission dialog, this loses the user's place for the next interaction.

Fix: restore focus to the originating select for keyboard choices, preserving
Escape/Tab behavior, type-ahead, pointer selection, and dialog boundaries. Add a
regression that checks the active element after Enter and Space, then checks the
next Tab destination. WCAG relevance: logical focus order (2.4.3); verify with
real keyboard traversal before claiming conformance. Suggested command:
`/impeccable harden`.

### P2: Help is visually available but not associated with the owning control

Locations: `web/tooltips.js`, `web/settings-ui.js`.
Category: Accessibility / clarity.

The shared tooltip has `role="tooltip"`, but the sampled triggers do not receive
`aria-describedby`. Settings descriptions are removed from `small` elements and
put on a focusable `strong`. This preserves a keyboard path to the visual hint;
it is not accurate to label every settings hint hover-only. However, the owning
checkbox/select/Configure button still lacks a programmatic relationship to
that description. Several rows also use the same accessible button name,
"Configure", without the setting name.

Fix: preserve descriptions in accessible text, associate them with the actual
control, and give repeated Configure buttons contextual names. Preserve existing
descriptions when adding/removing the tooltip ID, and keep hints dismissible.
Check the result with a screen reader; relevant semantics are descriptive
relationships (1.3.1) and labels/instructions (3.3.2), rather than assuming an
ARIA attribute alone proves compliance. Suggested command: `/impeccable harden`.

### P2: Common actions are undersized for touch use

Locations: shared controls in `web/styles.css` and theme overrides.
Category: Responsive design.

At 390px, measured examples include Basic/Advanced buttons at 68x24px, close
buttons at 36x36px, save buttons around 38x38px, card actions at 40x40px, and
favorite buttons at 36x36px. The interface fits the viewport, but repeated small
targets make settings and card actions less forgiving on touch devices.

Fix: expand hit regions on coarse-pointer/narrow layouts toward 44x44px while
retaining compact visual icons, intentional desktop density, and separated
actions. Do not globally scale every element or enlarge inline text links.
The 44px target is a usability recommendation here, not a blanket claim that
every smaller target violates WCAG AA's 24px/spacing rules. Suggested command:
`/impeccable adapt`.

### P2: Network safety guidance crowds the new-location form

Locations: `web/index.html` Network editor; shared dialog layout.
Category: Clarity / responsive design.

The narrow capture places two explanatory paragraphs and a multi-line
confirmation above the connection fields. At a normal narrow viewport, the
Test Connection action is below the visible dialog area. Scrolling works, but
the setup task starts with substantial reading and pushes its actions away.

Fix: retain the mandatory server-boundary requirement and honest limits, make
the primary wording concise, and put protocol examples in an accessible
expandable explanation. Assess a consistent action footer for long forms.
Preserve backend enforcement and do not precheck or hide the confirmation.
Suggested commands: `/impeccable clarify`, then `/impeccable layout`.

### P2: Permission editors spend too much space on repeated hierarchy

Locations: role/group editors, `web/profiles.js`, `web/guardian.css`.
Category: Information hierarchy / responsive design.

The narrow role editor stacks a Settings legend, a Control/Access/Category/Show
header, category fieldsets, and per-action controls inside its scrolling panel.
Only a few rules are visible at once. Small secondary labels and repeated
framing make it harder to compare permissions. The modal remains usable and
its actions stay visible; this is a hierarchy/density problem, not overflow.

Fix: simplify repeated framing, keep each rule's name aligned with its controls,
and make the mobile reading order explicit. Preserve every permission and its
help; do not replace server-enforced access with a visual simplification.
Suggested commands: `/impeccable layout`, then `/impeccable clarify`.

## Strengths to preserve

- Native dialogs, named controls, consistent cancel/save locations, and existing
  keyboard shortcuts provide a useful baseline.
- The sampled surfaces fit narrow widths without horizontal overflow.
- Text tokens are readable: the sampled muted-text/elevated-background pairs
  exceeded 4.5:1 across all 14 explicit palettes. This excludes overlays,
  transparency, disabled states, and actual image backgrounds.
- The same layout system works across Settings, setup, and family management.
- Existing browser tests already cover source editing, confirmation, profiles,
  responsive geometry, themes, and many edge cases.

## Implementation sequence and remaining coverage

1. Fix custom-select focus and accessible help/control relationships
   (`/impeccable harden`).
2. Standardize narrow/coarse-pointer hit areas and long-dialog actions
   (`/impeccable adapt`).
3. Refine Network setup and permission-editor hierarchy without changing policy
   semantics (`/impeccable clarify`, `/impeccable layout`).
4. Audit remaining surfaces on a live server: game details and file lists, cover
   editing/crop, Playlist, Library Health/history, logs, export/restore previews,
   destructive confirmations, profile picker/photos, and tour. Exercise empty,
   loading, failed refresh, offline, and restricted states with long content.
5. Check 320px, 200% zoom, reduced motion, system theme changes, all control/error
   contrast combinations, and keyboard/screen-reader flows. Profile a realistically
   large library before treating animation-detector warnings as defects.
6. Finish with `/impeccable polish`, then a bounded verification pass against the
   audited baseline. Re-score only after fixes and remaining checks.

The initial audit and first shared implementation pass are complete. The broader
UI polish roadmap item remains open for the remaining live-server and state coverage.
