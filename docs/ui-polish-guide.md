# GameShelf UI polish guide

Standing standard for creating, changing, reviewing, and maintaining the Edge UI.
Grounded in the implementation at `a3f5af6`, 2026-11-30. Apply it to features,
fixes, themes, responsive changes, accessibility work, and changes to the server
behavior that the interface represents.

This guide defines the process and shared contracts. Source files remain the
authority for exact current token values, supported options, defaults, and test
commands. The [UI audit](ui-polish-audit.md) records findings and coverage at a
point in time; it is not the standing specification. Use the
[review template](ui-polish-review-template.md) to record each meaningful pass.

Some requirements below are acceptance targets for new or changed surfaces.
Their presence does not certify that every existing screen already meets them.
Retain explicit gaps until verification closes them.

### Navigation

1. [Scope a change](#1-start-each-change-with-a-defined-scope)
2. [Preserve the product identity](#2-preserve-gameshelfs-visual-and-product-identity)
3. [Choose the implementation layer](#3-put-each-rule-in-the-correct-layer)
4. [Verify every theme](#4-theme-independence-is-an-acceptance-requirement)
5. [Layout, type, and imagery](#5-layout-spacing-typography-and-imagery)
6. [Control contracts](#6-shared-control-contracts)
7. [Dialogs and long forms](#7-dialogs-and-long-forms)
8. [Permissions and feedback](#8-forms-permissions-and-truthful-feedback)
9. [State coverage](#9-cover-every-reachable-state)
10. [Responsive, motion, and accessibility](#10-responsive-motion-and-accessibility-checks)
11. [Verification commands and evidence](#11-run-reproducible-verification)
12. [Completion and maintenance](#12-review-completion-and-maintenance)

## 1. Start each change with a defined scope

Before editing, identify the user task, entry point, affected shared components,
and the states that could change. Name the intended improvement in observable
terms: for example, "Enter returns focus to the selected field" or "the last
input stays above the action footer at 320px."

Classify the work:

| Change | First place to look | Required evidence |
| --- | --- | --- |
| Shared layout, spacing, focus, or hit area | Shared component and base styles | All-palette geometry/behavior probes plus desktop and narrow captures |
| Palette or theme effect | Theme tokens and that effect's owner | Every changed state in that palette, plus shared-layout regression checks |
| New screen or feature | Nearest existing flow and shared controls | Complete arrival, interaction, success, cancellation, and recovery paths |
| Permission, settings, or API behavior | UI owner and enforcing server route | Allowed and denied server-backed paths, with correct UI feedback |
| Copy or help | Existing terminology and description relationships | Visible wording, accessible name/description, wrapping, and recovery clarity |
| Animation or performance | Existing motion owner and measured interaction | Motion-off/reduced-motion behavior, cancellation, cleanup, and measured cost |

Read the relevant implementation and neighboring flow. Inspect the current
rendered result before changing it. Treat cached screenshots as historical
evidence until their source revision, theme, viewport, and state are known.

**Scope completion:** the changed paths, affected themes/states, and acceptance
checks are written down. A vague request to "make it nicer" is not a test plan;
derive a concrete shared-component improvement from the current interface.

## 2. Preserve GameShelf's visual and product identity

GameShelf is a practical, offline-friendly game shelf for a small household LAN.
Browsing and downloading are the primary tasks. Management is secondary, with
Basic/Advanced organization and explicit Family Controls. Original game folders
remain read-only; edits and preferences belong to application data.

Preserve these established choices:

- Cover-led grid browsing and an efficient list view with optional thumbnails.
- A recognizable logo/header, compact toolbar, themed panels, rounded controls,
  and consistent SVG icon vocabulary.
- Distinct theme personalities, including expressive backgrounds and effects.
  The shared interface remains usable when those effects are absent.
- Clear subsection legends, related settings grouped together, and predictable
  cancel/save placement.
- Optional personal profiles and server-enforced permissions, without requiring
  an external account for the ordinary shared shelf.

A polish change refines this system. Replacing its typography, color world,
navigation model, or theme personality is a separate design decision. Generic
detector preferences about gradients, glows, or game-like decoration are not
automatic instructions to remove established branding.

## 3. Put each rule in the correct layer

| Owner | Responsibility |
| --- | --- |
| `web/index.html` | Semantic structure, labels, dialogs, static descriptions, script/style loading |
| `web/styles.css` | Base tokens, common components, responsive geometry, shared interaction states |
| `web/themes.css` | Palette substitutions, theme branding/effects, intentional theme-specific treatments |
| `web/experience.css` | Shared viewport-safe surfaces, subsection structure, permission-editor layout |
| `web/guardian.css` | Family/profile refinements and existing shared refinements owned there |
| `web/app.js` | Library behavior, common modal/notification helpers, preferences, UI scaling and motion timing, header menu coordination (`GameShelfMenus`), shared Settings entry gating (`GameShelfOpenSettings`) |
| `web/selects.js` | Shared custom-select interaction, positioning, selection, and focus recovery |
| `web/http.js` | Single fetch interception owner; preserves Request bodies/headers, bounded approval retries, and profile-session recovery |
| `web/access.js` | Shared permission-table rendering/reading and access approval handling |
| `web/tooltips.js` | Shared hint display, accessible descriptions, migration, and lifecycle cleanup |
| `web/settings-ui.js` | Compact settings descriptions and contextual control names |
| `web/motion.js` | Shared surface resizing, details expansion, interrupted-motion recovery |
| `web/sections.js` | Converting existing subsections into semantic fieldsets without losing controls |
| Feature modules | Setup, profiles, health, library selection, tour, and their feature-specific behavior |
| Go routes and access modules | Validation, authorization, persistence, and truthful server-side outcomes |

Trace the full cascade before editing: multiple style files intentionally refine
the same controls. A base radius declaration does not necessarily describe the
effective card clip. Check computed styles and the final winning rule.

Fix shared geometry and behavior at their shared owner. A layout defect that
appears in Classic must not be repaired with a Classic-only selector. Theme
selectors own intentional variation, not patches for a broken shared skeleton.
Prefer adjusting the existing rule to adding another competing override.
Document unavoidable specificity exceptions and cover them with a regression.

### Semantic tokens

Use the established roles instead of copying a color from a screenshot:

| Role | Existing tokens |
| --- | --- |
| Page and elevated surfaces | `--bg`, `--bg-elevated`, `--page-background` |
| Cards and sections | `--card-background`, `--card-footer`, `--section-background` |
| Inputs and icon carriers | `--input-background`, `--icon-background` |
| Main and secondary text | `--text`, `--text-muted` |
| Interaction emphasis | `--accent`, `--accent-soft` |
| Boundaries and depth | `--border-subtle`, `--shadow-soft` |
| Major-box hover and selection | `--hover-border`, `--selection-border`, `--hover-ring`, `--selection-ring` |
| Destructive/error emphasis | `--danger` and the existing action-specific styles |
| Shape and type | `--radius-lg`, `--radius-sm`, `--profile-photo-radius`, `--profile-photo-corner-shape`, `--font-sans` |

Add a token only for a reusable semantic need. Check its light, dark, and
expressive-palette meanings before using it. A new hard-coded shared foreground,
background, or focus color needs a specific reason and contrast evidence.

Game cards, profile tiles, and comparable selectable boxes use the shared
softened hover and selection treatments. Keep selection distinct from hover,
retain visible keyboard focus, and pair selection with non-color cues where
appropriate, such as checkmarks on role choices and avatar options.

## 4. Theme independence is an acceptance requirement

The baseline explicit palette IDs are `classic`, `light`, `dark`, `retro`,
`neon`, `cartridge`, `cosmos`, `ion`, `rose`, `midnight`, `lattice`, `rain`,
`storm`, `autumn`, `spring`, `summer`, and `winter`. The source theme selector and
resolver are authoritative when this list changes. System and Randomize are
selection behaviors, not additional fixed palettes.

For a shared-component change:

1. Check its geometry, names, states, and keyboard behavior against every
   supported explicit palette. Preserve theme-independent dimensions unless an
   existing documented variation is intentional.
2. Visually inspect representative light, dark, and expressive treatments.
   Include Classic, Light, and Cartridge for the usual shared pass; add the
   palette/effect most exposed by the change. Token tests do not replace renders.
3. If colors, shadows, overlays, borders, or theme effects changed, inspect every
   affected palette/state combination, not just the representatives.
4. Check System under both OS preferences. Check that Randomize remains stable
   for its intended visit and does not change repeatedly during ordinary actions.
5. Switch theme while a dialog or editor is open. Verify focus, drafts, selection,
   scroll position where applicable, and interrupted transitions.

New themes must satisfy the same component contracts. Keep their identity in
tokens and authored effects, with readable controls and a usable motion-off
fallback. Expanding the supported theme set includes updating the palette
coverage in tests and review records.

## 5. Layout, spacing, typography, and imagery

### Layout and type

Use the shared rem tokens in `web/styles.css` for text. At a 16px root,
`--type-dialog` is 20px for dialog and tour headings, `--type-body` 16px for
prose, `--type-title` 15px for item names, `--type-section` 14px for legends,
`--type-control` 14px for fields, options and actions, `--type-help` 13px for
descriptions and metadata, and `--type-compact` 12px for badges and counters.
Keep branding, display headings, icon glyphs and the fixed Settings switch
independent. Check computed sizes after theme and mobile rules apply.

- **Profile photo G2 corner standard:** Every profile photo surface and sibling
  profile tile must share `--profile-photo-radius` and `--profile-photo-corner-shape`
  from `web/styles.css` rather than defining per-surface radii:
  - Supported browsers (`@supports (corner-shape: squircle)`): `--profile-photo-radius: 20%`
    with `--profile-photo-corner-shape: squircle` (`superellipse(2)`).
  - Fallback browsers: `--profile-photo-radius: 12%` with `--profile-photo-corner-shape: round`.
  - This middle ground preserves smooth G2 squircle transitions without overly
    wide corner sweep, harmonizing with GameShelf's existing rounded surfaces
    (`--radius-sm: 8px`, `--radius-lg: 16px`, and `18px` library cards).
  - Required coverage includes the header active-profile avatar, `Whose shelf?`
    picker tiles, Profile Manager profile tiles (desktop tile and narrow inner
    media frame) and the **Add Profile** tile (`.gs-profile-add`), My
    Profile and Edit Profile photo buttons, the Add Profile walkthrough
    (photo button, theme preview, and summary avatar), Profile Photo picker
    previews/cropper canvases/thumbnails, fallback placeholders, and unsaved
    uploads. Preserve focus outlines, selection rings, and hit areas
    independently of photo clipping.
- On narrow layouts and primary touch devices, hide visible scrollbars and remove
  reserved scrollbar gutters across the shared shell and scrollable panels. Keep
  vertical touch scrolling available; long libraries and dialogs must remain reachable.
  Mouse/keyboard desktop layouts retain their scrollbars and stable page gutter.
- Align related labels, controls, values, and actions to the existing grid.
  Separate groups more clearly than items inside a group.
- Use a single primary heading per surface and existing subsection legends for
  forms. Avoid repeated frames/headings that compete with the actual settings.
- Keep prose readable and bounded. Long form help should wrap rather than force
  a wider dialog. Use expandable detail for examples and secondary explanation.
- Use the existing system sans stack. Keep meaningful labels comfortably
  readable: favor the surrounding 14–16px scale; use smaller secondary text only
  where it remains legible. New/modified interactive labels and option text
  should not be reduced below 12 CSS px to make a layout fit.
- Preserve existing compact desktop controls. On narrow/coarse-pointer layouts,
  shared primary action targets use at least 44x44 CSS px. The icon itself can
  stay visually compact. Inline text links and native checkbox glyphs need a
  context-appropriate hit region rather than indiscriminate enlargement.
- Measure rendered bounds, including UI scaling, wrapping, and focus outlines.
  CSS width alone is not evidence that the target fits or can be activated.

Current compact desktop close/save/card controls have different effective sizes;
that is not permission to introduce arbitrary new sizes. Reuse the relevant
component. Keep hidden reset controls collapsed, so touch-size rules do not
reserve space for actions that are not available.

### Library and artwork

- Preserve the cover-led card proportions, consistent outer clipping, title
  behavior, action positions, and list alignment. Images must not change a card's
  geometry as they load.
- Respect fit/stretch settings and per-game transforms across grid, list,
  details, cover editing, and shuffle views.
- Check long titles, missing/broken images, unusual aspect ratios, favorites,
  unavailable games, zero files, and very large reported sizes.
- Retain explicit download actions. Whole-card downloading is a retired roadmap
  idea; ordinary navigation and cover interaction must not start downloads.
- Winter list bows may extend up to 10 CSS pixels beyond the card rim while
  ribbons and card content retain their rounded clips. Decorations stay
  pointer-transparent and preserve action targets, focus visibility, and row
  geometry. Winter fractures are static, localized pointer feedback capped at
  three across the shelf. Keep the sleigh's display-paced translation independent
  of landscape redraws and remove transient effects on theme teardown or motion
  cancellation as applicable.
- Keep custom artwork priority and read-only library behavior intact. Planned
  online artwork lookup follows its [separate spec](online-artwork-lookup.md).
- Resolve real assets in visual verification. A file-based fixture's missing
  root-relative logo/cover is a harness limitation until reproduced on the live
  app, not proof that the application ships broken artwork.

## 6. Shared control contracts

| State | Required behavior |
| --- | --- |
| Default | Purpose and current value are clear; layout is stable |
| Hover | Feedback reinforces an available action without moving nearby controls |
| Keyboard focus | A visible themed indicator identifies the active control |
| Selected/pressed | Value and ARIA state agree; color is not the only signal |
| Busy | Duplicate submission is prevented; readable feedback remains visible |
| Disabled/locked | The action cannot activate; a meaningful reason/recovery path is available where needed |
| Error | The failure and next step are clear; drafts and last usable content are preserved when safe |
| Success | Feedback describes the actual completed operation without shifting layout |

### Buttons, icons, and input fields

Use the existing button/icon patterns and SVG style. Give icon-only controls an
accessible name that describes the action. Repeated actions need context, such
as "Configure Library Manager", while their visible text can remain compact.
Preserve normal label activation and the existing deliberately bounded checkbox
click behavior; large empty form regions must not trigger unrelated actions.

Hidden file inputs retain the shared screen-reader-only geometry instead of
inheriting full-width form-field sizing. Give their visible picker a themed focus
outline when the native input receives keyboard focus.

Associate labels, help, validation, and current values with their inputs. Align
range controls and outputs consistently. Changing a display preference should
not silently change a server permission or discard another field's draft.
Keep text, select, and textarea focus indicators flush inside their border box
(`outline-offset: -2px`) so scroll and overflow containers never clip focus
rings across themes or UI scales. Preserve the compact Settings Basic/Advanced
toggle dimensions (`142×30`) across desktop and narrow/coarse-pointer layouts
instead of ballooning it under general touch-button minimums.

### Custom selects

Use `GameShelfSelect` through the existing select behavior. Preserve pointer
selection, Enter/Space, arrows, Home/End, type-ahead, Escape, and Tab navigation.
After a keyboard choice, focus returns to the originating control. Closing
motion must not later steal focus from another control or a newly opened menu.
Position the menu inside the viewport and active dialog at the current UI scale.

Role selects propagate configured custom role colors across options, highlighted
options, the selected value, and confirmation readouts. Preserve theme-adapted
built-in role colors, borderless role names, and highlight background/accent-bar
feedback. Clear custom color state when switching to an uncolored choice.

### Header menus and inline submenus

Coordinate Sort by, Profile, and Roll menus through `GameShelfMenus` so only one
menu chain is open. Outside and unrelated button clicks dismiss menus without
blocking the clicked action or stealing focus. Preserve drag-safe dismissal and
intentional navigation within a chain. Header menus allow page scrolling,
follow their triggers on scroll/resize, and close when a trigger leaves view.

Library sources expand inline within Sort by, preserving the sort options and
using an inset separator instead of a separate rounded outline. Keep long names
wrapping and options reachable within scrollable bounds. Escape and ArrowLeft
collapse the extension before dismissing its parent; ArrowRight opens it.

### Help and tooltips

Keep one shared visual hint system. Important instructions must also be available
through the owning control's accessible description, even when button hints are
disabled. Retain hidden settings descriptions instead of deleting their meaning.
Preserve preexisting description IDs when adding or removing a hint.

Explanatory settings help appears on hover over the setting **text** only,
never on the checkbox, button, select, or empty row space. Do not render
decorative question-mark icons (`.gs-help-mark`) on settings pages; keep the
owning control's accessible description (`aria-describedby`) intact and keep
help discoverable on keyboard focus (`:focus-visible`) without adding extra tab
stops. Suppress a menu trigger's hint while its menu is open; dropdown option
explanations belong to the options rather than the access selector itself.

Dynamic hints must update their description, remove obsolete text/relationships,
and clean up generated nodes when their controls disappear. Avoid unnecessary
extra tab stops solely for decorative help marks. Essential requirements,
destructive consequences, and validation recovery must remain discoverable
without hovering. Test keyboard focus and dismissal as well as pointer hover.

## 7. Dialogs and long forms

Place each `.gs-settings-close` X with an ID ending in `-close` 10 CSS px
inside both the top and right borders of its panel (11px from the outer
edge at 100% scale). Measure the button box, including on scrolling dialogs,
at the initial scroll position. The tour uses its tooltip as the panel.
Reserve room for wrapped titles, neighboring actions and the focus ring.
Keep the Settings switch and X together in both modes and the Application
Logs, Library Health Logs, and Whose shelf? (`#profile-picker-close`) actions
and X together in their existing inline groups. Library Health follows the
standard corner rule. Do not move other icon buttons that share the close
button class.

Reuse native dialog semantics and the common open/close/backdrop helpers. Keep a
clear heading, named close control, logical initial focus, and focus within the
active modal. Close or cancel returns to a sensible originating control, unless
the workflow deliberately moves to another task. Test actual Tab/Shift+Tab
traversal; a script calling `.focus()` alone is incomplete keyboard evidence.
See the [W3C modal-dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).

- Use the existing viewport-safe maximum dimensions and UI-scale handling.
  Long content scrolls within the intended region, not sideways off the screen.
- Resolve placement before the first visible frame. Opening motion must not
  override the transform used to center a surface. Dropdown checklists use the
  top layer when the parent dialog would clip their options.
- Reuse shared sticky action treatments for long Network, Sources, Export, and
  Restore forms. Profile editors already have their own flex/scroll structure.
  Verify before introducing another scrolling container.
- Keep the final input and its focus ring above sticky actions. Scroll padding
  and footer height must still work after wrapping, validation, and expansion.
- On narrow Network forms, Test Connection occupies its own row above Cancel
  and Add/Save. Keep action order consistent with the task's existing behavior.
- Preserve drag-safe backdrop dismissal. A drag beginning inside a dialog must
  not become an accidental outside-click cancellation.
- Test nested confirmation/PIN flows and interrupted open/close motion. Late
  responses must not reopen dismissed dialogs, apply stale edits, or move focus
  into a closed surface.
- Keep Cancel, Reset, Restore, Wipe Settings, and Game Over Wipe distinct. A
  visual cleanup must not alter their actual data scope or confirmation rules.

## 8. Forms, permissions, and truthful feedback

### Settings, profiles, and permissions

Preserve Basic/Advanced placement, permission-aware visibility, and the distinction
between a personal PIN and Guardian authority. Menu approval and separate action
approval have different scopes. Greying or hiding a button is not authorization;
the enforcing server route must still deny an unauthorized operation.

The Whose shelf? selector only switches profiles. Clicking the active profile
avatar in the header opens a compact menu with My Profile, Settings (when
permitted), Switch Profile, and Sign Out. The standalone Settings cog is shown
only when Family Profiles is disabled; setup retains its Setup options cog.
The profile Settings item uses the same settings/advanced PIN, Guardian, and
session gates as the standalone entry and returns focus to the profile trigger
on close or PIN cancellation. My Profile opens a brief dialog for the signed-in
profile (nickname, built-in/uploaded photo, personal theme, and PIN change when a
PIN is configured) without exposing global settings, assignments, shared
controls, or Guardian management. The menu supports keyboard navigation,
Escape, outside dismissal, and focus return to its trigger. Non-PIN
personal preferences may open and save atomically under the active profile
session; sensitive PIN changes must reauthenticate with the profile's (or
selected Guardian's) current PIN and require re-sign-in afterward. Switching or
signing out revokes any edit approval. Required PIN changes use a separate
change-only approval after clearing the prior sign-in; cancellation revokes that
approval and returns to profile selection.

Opening Settings under a valid PIN-authenticated profile session satisfies a
personal `settings: pin` shell gate without another PIN entry. A saved Advanced
tab preference must not cause an unrelated Advanced challenge before Basic
Settings opens. Explicit Guardian requirements, disabled access, and separate
per-action PIN requirements remain enforced by the server; unprotected or stale
profile sessions do not provide PIN proof.

Profile Manager photo action controls (`Edit`, `Remove`) use stable high-contrast
corner overlays clear of squircle clipping on photo-led square tiles at desktop
and narrow widths. Keep profile photos and Add Profile tiles aligned without
extra boundary boxes or bottom action footers. Adding a new profile uses the
3-step guided walkthrough (Profile with name, photo, theme and theme-aware name
dice; Role; PIN & Create). Completed step headers allow navigation back,
preserving drafts across step changes and failed saves,
restoring theme previews on cancel, preventing duplicate submits, and
suppressing late responses; advanced library/game/role administration stays in
Edit Profile. Keep the walkthrough frame stable between steps; expand or scroll
only when content requires it. The photo-edit affordance opens the photo picker.
Add Profile walkthrough bottom navigation actions (`Cancel`,
`Back`, `Next`, `Create`) must use the standard app action button height and
width geometry (matching shared `.gs-standard-action` / `.gs-export-actions`
sizing on desktop and `>= 44px` touch targets on narrow/coarse-pointer layouts).

Desktop permission editors retain comparable columns. Narrow editors use explicit
Access/Category field labels and Show controls, readable options, and simpler
section boundaries. Keep every rule, assignment, and administrative warning.
Test single-role selection together with individual library/game restrictions.

Roles are the single reusable permission preset mechanism (see
[permissions-model.md](permissions-model.md)). Profiles assign exactly one direct role. Legacy profiles keep the first role in saved order.
Role names use borderless text without a background fill. Shared Family Controls and individual library/game limits remain
enforcing restrictions. Guardian role permissions stay fixed. Custom-color
pickers use the shared square, borderless paint icon in the theme's normal/hover
icon colors, not the chosen color.

Single-action Family Profiles sections such as Roles use a block fieldset with
isolated painting and balanced vertical spacing. Keep the legend aligned with
neighboring sections and Manage Roles centered without hover translation or
boundary movement.

Guardian credentials may have matching PIN values. Every newly created or
promoted Guardian is bound to a profile atomically (up to two Guardian slots),
managed directly from Profile Manager (`Add Profile`, `Promote to Guardian`,
`Change Guardian PIN`, `Remove Guardian`) without a separate Manage Guardians
dialog. Existing standalone Guardian credentials stay preserved without eager
mutation or lost recovery and appear in Profile Manager's Standalone Guardian
PINs section so they can be completed or linked without replacing their PIN.
Profile-bound approval must retain its Guardian ID; ambiguous shared-shelf
approvals must not name a slot. Changing an existing Guardian PIN requires that
selected Guardian's current PIN. Removing the final Guardian or turning off Family Profiles requires explicit
confirmation warning that anyone will be able to export, restore, and wipe
GameShelf before disabling Family Profiles (and resetting shared home
preferences/access rules on final-Guardian removal). Preserve libraries and
unrelated profiles. Disabled profiles must dismiss the required picker and
restore usable shared-shelf navigation.

Protect profile/theme drafts during cancellation, failed saves, and switching
between editors. Preserve required PIN changes, last-Guardian rules, and the
existing safe replacement/confirmation paths.

Use `GameShelfHTTP` for shared HTTP interception rather than stacking new `window.fetch` wrappers. Internal approval requests must use the explicit bypass where required to prevent recursive prompts. Preserve same-origin credential headers, replayable request bodies, single-use permit handling, and profile-required recovery. Family Controls and Role editors share `GameShelfAccess.renderRules` / `readRules`; retain their distinct enforcement rules and controls.

### Network locations

Read-only account guidance (`#network-permissions-note`) stays visible at the top
of the Add/Edit Network Location dialog across all protocols. The separate
server-boundary confirmation checkbox and its backend gate are removed; legacy
configs or backups containing `serverBoundaryConfirmed` remain accepted and
ignored.

"Connected" means readable, not verified containment. Preserve SFTP key
verification, secret masking, and credential re-entry after restore. Tests use
disposable fixtures, never a user's server.

### Notifications and errors

Use existing banners and status regions. Keep feedback near the task without
blocking its controls. An error identifies the failed action and a useful next
step. A cancelled action is not a failed save. A download-start notification is
not proof that the browser completed a transfer. Logs and screenshots must not
reveal PINs, passwords, encryption keys, tokens, or private source details.

## 9. Cover every reachable state

Every changed flow needs applicable rows from this matrix, recorded as tested,
not applicable with reason, or still open:

| State | Required observation |
| --- | --- |
| Initial/loading | The user understands what is happening; unrelated useful content remains usable |
| Empty library | Guidance leads to adding/configuring a location |
| No search/filter matches | Clear the query/filter without implying the library is empty |
| Refresh failure | Error/retry appears; the last usable catalog remains visible |
| Offline source | Cached metadata is distinct from downloadable availability |
| Restricted/hidden action | UI and server denial agree; no accidental alternate path |
| Missing credentials/PIN/setup | Recovery leads to the correct configuration step |
| Saving/testing/exporting | Duplicate work is prevented and the layout remains stable |
| Validation failure | Draft is retained and the offending requirement is understandable |
| Success | Confirm the real outcome, including any restart or re-sign-in requirement |
| Cancellation | No unintended write, reopened dialog, or leaked draft/secret |
| Long/missing/unusual content | Layout, accessible names, and critical actions stay usable |

## 10. Responsive, motion, and accessibility checks

### Viewports and scaling

Use 320px and 390px for narrow cases, an intermediate tablet/landscape width,
1280px desktop, and a representative wide/high-resolution screen. Add short
viewport height or on-screen-keyboard conditions when a form is affected.
Check browser zoom at 200% and the app's relevant automatic/manual scale choices
separately; they can combine. Preserve readable wrapping, access to actions,
and a visible focus ring instead of shrinking text to recover space.

### Motion and performance

Reuse `motionDuration` and the common motion/dialog helpers. Test animation speed
off, a normal speed, and a supported slow/fast setting. Also test the OS reduced-
motion preference. State changes and completion must work without an animation
event firing. Stop timers, animation frames, canvases, observers, and listeners
when their owning surface/effect is removed or disabled.

Measure large-library rendering, repeated opening/closing, theme switching, and
scrolling if the change touches those paths. Record fixture size and conditions.
Profile suspected layout/paint cost before declaring a detector warning to be a
performance bug. Existing global reduced-motion fallback rules are not evidence
that every effect already has a complete accessible alternative.

### Accessibility targets

Project targets include readable normal/secondary/placeholder text, visible focus,
logical traversal, descriptive labels, understandable errors, and usable touch
targets. Check actual foreground/background combinations, including image
overlays, transparency, focus, selection, disabled, and error states.

Normal text generally needs 4.5:1 contrast; qualifying large text needs 3:1.
Disabled/incidental content and logos have specific exceptions, not a reason to
make important status information unreadable. See
[W3C contrast guidance](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

GameShelf's 44px narrow/coarse-pointer action target is a usability standard.
WCAG 2.2 AA's minimum-target criterion uses 24px or specified exceptions/spacing;
these are different checks. See
[W3C target-size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).
Keep focused fields fully visible where practical, including around sticky
footers. The AA minimum specifically prevents complete author-created obscuring;
see [W3C focus guidance](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html).

For accessibility-sensitive changes, check a real screen reader/browser pairing
and record it. DOM names, token ratios, and synthetic events support testing;
they do not alone establish screen-reader usability or WCAG conformance.

## 11. Run reproducible verification

### Local frontend checks

Run from the repository root with Node and Chrome available. Prefer the Node
version pinned in `.github/actions/verify/action.yml`. The fixture helpers have
platform defaults for Chrome; set `CHROME_BIN` if the executable is elsewhere.

For a focused shared-control pass:

```sh
node --test tests/shared-ui-polish.test.cjs
```

For the full browser sweep:

```sh
node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs
```

The pool reuses Chrome while keeping probe contexts isolated. Suites are
discovered by `*.test.cjs`; add meaningful regressions there so they participate
in the normal lane. Use `node --check` on each changed JavaScript file. Keep
regressions at the real shared seam: a geometry measurement, focus transition,
permission-aware interaction, or failed/successful save, rather than a duplicate
of the implementation.

### Fixture and live-server evidence

`tests/browser-fixture.cjs` runs the actual frontend with deterministic mocked
responses. `tests/live-browser.cjs` is browser transport for real-time probes;
its name does not mean a test used a real application server. Record which
backend was used. Programmatically opening an uninitialized dialog is not a
complete user-flow test.

Use a live app with disposable game/data volumes for assets, persistence,
permissions, downloads, and recovery behavior. Build the candidate first:

```sh
docker build -t gameshelf:candidate .
```

The Linux/Docker harness provides relevant integration checks:

```sh
python3 scripts/docker-smoke.py gameshelf:candidate
python3 scripts/network-smoke.py gameshelf:candidate
python3 scripts/network-containment.py gameshelf:candidate --server-boundary --report reports/network-server-boundary.json
```

Select checks according to changed behavior; network checks are not required for
a prose-only or isolated visual change. Some harnesses use Linux permissions,
symlinks, and extended attributes and must run in the supported Linux environment.
Production connectors deliberately omit fixture server commands. Backend Go
integration tests that launch protocol servers need the Edge fixture connector,
not a production rclone binary with its read-only command set expanded.

The authoritative full verification wiring is `.github/actions/verify/action.yml`
and `scripts/verify-lane.sh`. Use the normal Edge workflow for release readiness;
a local browser pass does not substitute for container, backend, or vulnerability
gates. Follow [.github/RELEASING.md](../.github/RELEASING.md) for publishing.

### Visual evidence and bounded passes

Batch related desktop/narrow/theme captures into an initial inspection, correct
confirmed defects together, then run a confirmation pass. Avoid an open-ended
series of subjective micro-edits. If significant defects remain, record a focused
follow-up and keep the affected acceptance check open.

Save logs, captures, metrics, and optional detector output under ignored
`reports/<pass-name>/`. Record source SHA/working-tree changes, viewport, theme,
UI scale, OS/browser version, motion settings, actor/permission state, fixture
data, and the precise interaction. Never use an old capture as proof for changed
code without explaining why it remains applicable.

When an Impeccable/detector tool is available, run its required scan at the end of
implementation, inspect candidates in context, and document narrow intentional
exceptions. It is an aid, not a required third-party dependency or an aesthetic
authority over GameShelf. A clean detector result is not a substitute for using
the feature.

## 12. Review, completion, and maintenance

Use the review template to list checks as Passed, Failed, Open, or Not Applicable
with a reason. Record actual commands/results; "should work" is not a result.

- P0: a blocked primary task, unsafe/destructive behavior, or loss of required
  access/data. Resolve before completing the affected change.
- P1: a substantial interaction/accessibility failure. Resolve before declaring
  the affected polish ready.
- P2: a usability defect with a workaround. Fix within scope or leave a concrete,
  visible follow-up with impact, reproduction, and an owner/next action.
- P3: a minor refinement. Keep only if its user benefit justifies the work.

Completion requires a source diff free of accidental churn, passing appropriate
checks, verified affected theme/state paths, and explicit remaining limits.
Report what changed, why, how it was checked, and whether it was committed,
pushed to Edge, published as an image, or released. Those are distinct outcomes.
Keep unpublished drafts and untested states identifiable.

When a shared contract or supported theme changes, update its owner, affected
regressions, and this guide together. Keep the historical audit separate from
new findings. Promote reusable fixes into the shared layer and remove obsolete
workarounds when their replacements are verified. Update test expectations only
for an intentional behavior change, with a regression proving the new contract.

This guide does not add an approval process for routine, authorized polish.
Make reversible improvements within the agreed scope and record meaningful
design decisions and verification gaps. Treat a redesign, changed product
promise, or changed data/permission boundary as a scope decision, not a polish
shortcut.

### Backend test location

Backend Go tests live alongside `package main` in `cmd/gameshelf/*_test.go`, with static asset embed checks in `web/embed_test.go`. Run them directly with `go vet ./...` and `go test ./...`. See [the test harness guide](../tests/README.md).
