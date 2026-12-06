# GameShelf Codebase Walk and Cleanup Opportunities

Date: 2026-12-06
Branch walked: `edge` (HEAD `76f2227`)
Scope: Read-only architectural walk of shipped application modules (`*.go`, `connectors/rclone/**`, `native/network-nfs.c`, `web/**`). No runtime behavior was changed during this review. Citations refer to the walked revision; subsequent test relocation may change test paths.

This review uses deep-module design vocabulary (**module**, **interface**, **seam**, **adapter**, **depth**, **leverage**, **locality**): prefer a small interface hiding substantial implementation at a clean seam, rather than shallow pass-through wrappers or duplicated logic spread across callers. UI-facing findings also align with the standing [UI polish guide](ui-polish-guide.md).

> [!NOTE]
> The user's six separate profile UI/security changes are tracked as GitHub issues and intentionally excluded from this cleanup list. Test-suite and promotion-script audits are owned separately; where deepening a module reduces redundant test layers, this document notes the alignment without modifying test files.

## Implementation status (2026-12-06)

The findings below retain their original revision evidence. The initial implementation pass is complete in the uncommitted Edge working tree; remaining scope is called out below.

| Finding | Status | Outcome / remaining scope |
| --- | --- | --- |
| CW-03 | Addressed | Backup options interface replaces wrapper chains; unused metadata/static-FS wrappers removed. |
| CW-04 | Addressed | Dead Guardian branch removed; test-only Guardian helper lives under `tests/go/`. |
| CW-05 | Addressed | Shared atomic persistence in `storage.go`; restore retains transactional rollback. |
| CW-06 | Partial | One JSON-body buffer and shared route metadata; payload-dependent action classification remains separate. |
| CW-10 | Addressed | Default rules simplified; typed deep clone replaces unchecked JSON round-trip. |
| CW-11 | Partial | Shared owned-state inventory and subsystem reset functions; original coordinating lock order preserved. |
| CW-13 | Deferred | Format changed code; schedule broad formatting as its own change after functional cleanup. |

Backend implementation, checks, and remaining release gates: [backend cleanup review](backend-cleanup-review.md). Frontend implementation and checks: [frontend cleanup review](frontend-cleanup-review.md). The six profile issues remain queued separately.

| Finding | Status | Outcome / remaining scope |
| --- | --- | --- |
| CW-01 | Addressed | Last-Guardian close glyph corrected. |
| CW-02 | Addressed | Reset confirmation names the correct role/group operation. |
| CW-07 | Addressed | Cached locked-tooltip targets, frame-coalesced hit testing, and narrower observer work. |
| CW-08 | Partial | Shared permission-table rendering/reading; cross-stack action/theme/avatar registries remain deferred. |
| CW-09 | Partial | One HTTP interception module replaces stacked fetch wrappers; broad shell namespacing deferred. |
| CW-12 | Addressed | Conditional button creation; existing CSS overrides retained deliberately. |

Combined local validation: production Docker image and host startup smoke passed; the real Go/Chrome profile journey passed; all 12 promotion checks passed against main's release guard. The frontend pass ran all 231 browser tests successfully. Backend Go vet/tests and non-root persistence checks passed as recorded in the backend review. Full container smoke from the nested Docker driver could not reach sibling published loopback ports on this Windows environment; that check and remaining network/SMB/Trivy lanes remain open for supported Linux CI. No commit, push, publication, or promotion has been performed.

## Summary of findings

| ID | Priority | Risk | Area | Opportunity |
| --- | --- | --- | --- | --- |
| CW-01 | P3 | Low | `web/index.html:347` | Fix literal `?` close-button glyph on `#guardian-last-close` |
| CW-02 | P3 | Low | `web/profiles.js:259,266` | Fix `"Reset Role?"` dialog title when resetting a default Group |
| CW-03 | P2 | Low | `main.go:187-189,290-334,859-872,939-952` | Collapse 8 telescoping backup wrappers into one options-struct interface and delete uncalled helpers |
| CW-04 | P2 | Low | `profile_guardian.go:23-28,65-85`, `profiles.go:675-678` | Remove dead `guardianProfilePicker` branch and move test-only `autoGuardianProfile` out of production Go |
| CW-05 | P2 | Low | `access.go:237-260`, `main.go:295-324,1909-1929`, `network.go:1367-1383`, `restore.go:167-196` | Unify 5 duplicated atomic temp-file persistence paths behind one shared file-writer module |
| CW-06 | P2 | Low–Med | `access.go:429-615`, `identity.go:72-98`, `main.go:106-144` | Eliminate double JSON body buffering in `accessGate`/`accessRequestActions` and centralize route metadata |
| CW-07 | P2 | Low | `web/tooltips.js:23,28`, `web/motion.js:29-30`, `web/access.js:90`, `web/sections.js:5` | Short-circuit unthrottled `pointermove` DOM scan and reduce body-wide `MutationObserver` fan-out |
| CW-08 | P2 | Low | `web/access.js:13,122-133`, `web/profiles.js:194-203,218,233`, `setup.go:340-375`, `profile_avatar.go:16-69`, `web/avatars.js:4-7` | Share one permission-table renderer and reduce duplicated action/theme/avatar tables |
| CW-09 | P2 | Medium | `web/access.js:46`, `web/profiles.js:277-282`, `web/app.js:1-103`, `web/index.html:357-371` | Replace stacked `window.fetch` monkey-patches with one explicit request seam and namespace shared shell helpers |
| CW-10 | P3 | Trivial | `profiles.go:111-155` | Remove overwritten `adult` rule defaults and handle `cloneProfileDB` marshal/unmarshal errors |
| CW-11 | P3 | Low–Med | `wipe.go:58,125-177` | Replace direct mutation of 15+ cross-module globals with per-module reset seams and a shared owned-files list |
| CW-12 | P3 | Low | `web/profiles.js:90,92`, `web/*.css` | Remove append-then-remove button churn and curb `!important` escalation (118 current occurrences) in future passes |
| CW-13 | P3 | Trivial | `*.go`, `web/*.js`, `web/index.html` | Run a dedicated, zero-logic-change formatting pass (`gofmt` + JS/HTML formatting) |

---

## P3: Minor UI defects

### CW-01 — Literal `?` on Last-Guardian dialog close button
- **Evidence:** `web/index.html:347`:
  `<button id="guardian-last-close" class="gs-settings-close" type="button" aria-label="Cancel Guardian removal">?</button>`
- **Impact:** Visible UI regression on the destructive confirmation dialog when removing the last Guardian PIN. Every adjacent dialog close button (`web/index.html:346,347,348`) uses `×`.
- **Safe follow-up:** Replace `?` with `×` (or `&times;`) and verify the close glyph in `tests/guardian-security.test.cjs`.

### CW-02 — Incorrect confirmation title when resetting a default Group
- **Evidence:** `web/profiles.js:259` calls `confirmRemove('Reset '+editingGroup.name+' to its original defaults?', {operation:'resetGroup', group:{id:editingGroup.id}})`. `confirmRemove` at `web/profiles.js:266` sets `$('profile-remove-title').textContent = payload.operation.startsWith('reset') ? 'Reset Role?' : 'Remove Item?'`.
- **Impact:** Users resetting a default Group (`Adults`, `Children`, `Guardians`) see a dialog titled **"Reset Role?"** instead of **"Reset Group?"**.
- **Safe follow-up:** Select `'Reset Group?'` when `payload.operation === 'resetGroup'`, `'Reset Role?'` for `'resetRole'`, and `'Remove Item?'` otherwise.

---

## P2: Module deepening and low-risk structural cleanup

### CW-03 — Telescoping backup wrapper cluster and uncalled Go helpers
- **Evidence:**
  - `main.go:859-872`: `prepareLibraryBackup` -> `prepareLibraryBackupSelection` -> `prepareLibraryBackupSelectionExtra` -> `prepareLibraryBackupWithHealth`. The first three have **zero callers** anywhere in production or tests; only `prepareLibraryBackupWithHealth` is called (`main.go:837`).
  - `main.go:939-952`: `writeLibraryBackup` -> `writeLibraryBackupSelection` -> `writeLibraryBackupSelectionExtra` -> `writeLibraryBackupWithHealth`. The outer wrappers are shallow positional-boolean pass-throughs used only by four legacy test call sites (`main_test.go:544,549`, `network_test.go:442`, `setup_test.go:463`).
  - `main.go:326-333`: `writeLibraryState` has **zero callers** anywhere. `main.go:290-293`: `readLibraryState` has zero production callers (called only by `main_test.go:886,896`).
  - `main.go:187-189`: `embedSubFS(fsys embed.FS, dir string)` is a single-line pass-through around `fs.Sub` (fails the deletion test; called at `main.go:147` and `profiles_browser_test.go:66`).
- **Dependency category:** In-process.
- **Deepening opportunity:** Replace the 8 positional-argument backup functions with one options struct (`backupOptions`) and two entry points (`prepareLibraryBackup(opts)` and `writeLibraryBackup(dst, opts)`). Delete uncalled `prepareLibraryBackup*` wrappers, `writeLibraryState`, and `embedSubFS`.
- **Test-surface leverage:** Callers and tests cross one clean `backupOptions` interface instead of maintaining parallel tests for historical wrapper signatures.

### CW-04 — Dead branch and test-only helper shipped in production Go
- **Evidence:**
  - `profile_guardian.go:23-28`: `guardianProfilePicker(db *profileDatabase) bool` returns `false` on both branches. Its sole caller `profiles.go:675-678` is unreachable dead code.
  - `profile_guardian.go:65-85`: `autoGuardianProfile(id string) error` has **zero production callers**; it is called only by `guardian_security_test.go:187`, `guardian_v2_test.go:106`, `profile_groups_test.go:127`, and `profile_manager_test.go:53`. Because `profile_guardian.go` is a root production `.go` file, `.github/scripts/promote.py` promotes it into `main`.
- **Dependency category:** In-process.
- **Safe follow-up:** Delete `guardianProfilePicker` and the dead branch at `profiles.go:675-678`. Move `autoGuardianProfile` into a `*_test.go` helper so test scaffolding stays on `edge` and never promotes to `main`.

### CW-05 — Duplicated atomic temp-file persistence across Go modules
- **Evidence:** Five separate implementations repeat `os.CreateTemp` -> `Chmod` -> `Write` -> `Sync` -> `Close` -> `os.Rename`:
  - `access.go:237-260` (`savePrivateJSON`, mode `0600`)
  - `main.go:295-324` (`writeLibraryMetadata`, mode `0600`)
  - `main.go:1909-1929` (`saveServerSettings`, mode `0600`)
  - `network.go:1367-1383` (`writeNetworkSnapshot`, relies on `os.CreateTemp`'s default `0600` mode)
  - `restore.go:167-196` (`stageRestoreFile`, staged multi-file transaction)
- **Dependency category:** Local-substitutable (local filesystem).
- **Deepening opportunity:** Introduce one shared `atomicWriteFile(path string, contents []byte, mode os.FileMode)` and `saveJSONFile(path string, value any, mode os.FileMode)` helper. `savePrivateJSON`, `writeLibraryMetadata`, `saveServerSettings`, and `writeNetworkSnapshot` gain single-point **locality** for crash safety, permissions, and temp-file cleanup. (`restore.go` retains its multi-file staging/rollback seam.)

### CW-06 — Double JSON body buffering and split route tables across HTTP middleware seams
- **Evidence:**
  - `access.go:582-595` (`accessGate`) reads up to 512 KiB of `r.Body`, validates `json.Valid(contents)`, and re-wraps `r.Body`. Immediately afterward on line 596, `accessRequestActions` (`access.go:439-441,530-532,542-544,561-563`) reads and re-wraps `r.Body` a **second time** for `/api/server-settings`, `/api/favorite/`, `/api/metadata-reset/`, and `/api/settings-events`.
  - Route paths and policies are split across five independent switches/maps: `main.go:106-144` (mux registration), `access.go:582` (`jsonBody`), `access.go:429-575` (`accessRequestActions`), `access.go:597` (`settingsOperation`), and `identity.go:72-98` (`memberRoute`).
- **Dependency category:** In-process.
- **Deepening opportunity:** Pass the buffered `contents []byte` from `accessGate` into `accessRequestActions(r, contents)` to avoid redundant body reads (very low risk). As a second step, co-locate route metadata (member eligibility, JSON-body check, settings-op flag) in a single declarative table so adding or renaming a route cannot drift across middleware seams.

### CW-07 — Unthrottled `pointermove` DOM scan and four body-wide `MutationObserver` instances
- **Evidence:**
  - `web/tooltips.js:28`: Every `pointermove` event on `document` executes `[...document.querySelectorAll('[data-guardian-tooltip]')].find(el => el.getBoundingClientRect()...)`, forcing synchronous layout reads on every pointer movement even when no disabled/guardian-locked controls are present.
  - Four separate `MutationObserver` instances watch all of `document.body` (`{ subtree: true, childList: true }`): `web/motion.js:29-30`, `web/access.js:90`, `web/sections.js:5`, and `web/tooltips.js:23` (which also iterates its full `descriptions` map on every mutation).
- **Dependency category:** In-process (DOM).
- **Safe follow-up:** Maintain a live `Set` of `[data-guardian-tooltip]` elements inside `tooltips.js` (populated by its existing observer) so `pointermove` returns immediately in O(1) when the set is empty, and coalesce hit checks with `requestAnimationFrame`. Scope `web/sections.js:5` to dialog/settings roots so rendering large game grids does not traverse every added card.

### CW-08 — Duplicated permission-table rendering and split constant tables
- **Evidence:**
  - `web/access.js:122-133` (`policyRows`) and `web/profiles.js:194-203` (`renderRoleRules`) independently build the Access (`Allow`/`Require PIN`/`Guardian PIN`/`Disable`), Category (`Basic`/`Advanced`), and `Show` rule rows, duplicating option labels and tooltip copy. Within `web/profiles.js`, line 218 duplicates `readRules()` (`web/profiles.js:233`) inline.
  - `web/access.js:13` hardcodes a 30-action `wipe` array duplicating `access.go:112-120` (`resetAccessActions()`).
  - The 16 theme IDs are duplicated across `setup.go:350`, `web/index.html:174`, and `web/app.js:1410`.
  - The 51 built-in profile avatar IDs are duplicated across `profile_avatar.go:16-69` and `web/avatars.js:4-7`.
- **Dependency category:** In-process.
- **Deepening opportunity:** Reuse `readRules('role-rules')` at `web/profiles.js:218` immediately, then extract one shared permission-row builder (honoring [ui-polish-guide.md](ui-polish-guide.md) §3 and §8) so legacy Family Controls, Role editor, and Group editor share one UI owner. Serving or deriving the reset-action list from `/api/access` eliminates client/server drift when actions are added.

### CW-09 — Stacked `window.fetch` monkey-patches and implicit global script coupling
- **Evidence:**
  - `web/access.js:3,46` wraps `window.fetch` for PIN/menu headers and 423/403/428 responses.
  - `web/profiles.js:277-282` wraps `window.fetch` a **second time** to intercept 401 `profile_required` responses. Behavior depends implicitly on script order in `web/index.html:358-364`.
  - `web/app.js:1-103` declares ~60 top-level globals (`uiScale`, `gamesCache`, `serverSettings`, `openModal`, `closeOnBackdropClick`, `showNotification`, `motionDuration`, `preferenceKeys`, `loadGames`, `loadServerSettings`, etc.) referenced directly across 9 sibling scripts without an explicit namespace.
- **Dependency category:** In-process.
- **Deepening opportunity:** Consolidate fetch interception into one `GameShelfAccess` / `GameShelfHTTP` seam where `profiles.js` registers a 401 handler instead of double-patching `window.fetch`. Over time, expose shared shell helpers on one explicit `window.GameShelfShell` interface so module dependencies are visible and testable without full-page globals.

---

## P3: Maintainability, hygiene, and formatting

### CW-10 — Overwritten role defaults and ignored clone errors in `profiles.go`
- **Evidence:**
  - `profiles.go:121-125` sets `adult` rules to `"pin"`, and lines `130-134` immediately overwrite those same actions with `"guardian"`.
  - `profiles.go:147-155` (`cloneProfileDB`) ignores errors from both `json.Marshal` and `json.Unmarshal`.
- **Safe follow-up:** Collapse lines 121–134 into one clear table and either return/check marshal errors or replace JSON round-tripping with a typed clone helper (also faster under `profileMu`).

### CW-11 — Implicit cross-module reset and lock ordering in `wipe.go`
- **Evidence:**
  - `wipe.go:58` hardcodes 9 application-owned state filenames separately from the path helpers in `main.go`, `access.go`, `profiles.go`, `network.go`, and `health.go`.
  - `wipe.go:125-177` acquires 5 nested locks (`accessConfigMu` -> `setupMu` -> `libraryRuntimeMu` -> `refreshMu` -> `profileMu`, plus 5 inner locks) and directly mutates 15+ package globals across 6 subsystems.
- **Safe follow-up:** Define a shared `ownedStateNames` slice alongside path helpers and expose narrow `reset*State()` helpers per subsystem so Wipe coordinates through explicit seams rather than reaching into private caches.

### CW-12 — Minor DOM churn and stylesheet `!important` density
- **Evidence:**
  - `web/profiles.js:90,92` unconditionally create and append a Remove button for Guardian profiles and default groups, then immediately delete it with `actions.lastElementChild.remove()`.
  - `web/styles.css` (49), `web/guardian.css` (43), `web/experience.css` (17), and `web/themes.css` (9) currently contain 118 `!important` declarations.
- **Safe follow-up:** Guard the Remove-button append directly in `web/profiles.js:90,92`. Do not bulk-strip `!important` rules (high visual regression risk); instead follow [ui-polish-guide.md](ui-polish-guide.md) §3 on future UI edits by updating the shared owner rule rather than adding competing overrides.

### CW-13 — Dedicated formatting-only pass for Go and dense frontend files
- **Evidence:**
  - Several Go files contain single-line multi-statement blocks and unaligned struct fields (e.g., `main.go:46-48,110-111,809,924,1727,1851-1855,1910,1965`).
  - Frontend files pack large handlers and dialogs onto single lines (`web/profiles.js`: 73 KB in 284 lines; `web/access.js`: 35 KB in 189 lines; `web/index.html:324-356`: 33 dialogs on ~30 lines).
- **Safe follow-up:** Run `gofmt -w *.go` and format JS/HTML in a **separate formatting-only PR** (zero logic edits) once active feature/test-cleanup branches land, so blame and diffs stay clean.

---

## Recommended safe follow-up sequence

1. **Small low-risk fixes (1 focused PR, with verification):** CW-01 (`?` -> `×` in `web/index.html:347`), CW-02 (`Reset Group?` title in `web/profiles.js:266`), CW-04 (remove dead `guardianProfilePicker` branch; move `autoGuardianProfile` to `*_test.go`), and CW-10 (clean redundant `adult` rule setup in `profiles.go:121-134`).
2. **Backend module deepening (1–2 focused PRs, coordinated with test cleanup):** CW-03 (`backupOptions` interface, delete uncalled wrappers), CW-05 (shared atomic file writer), and CW-06 (pass buffered body from `accessGate` to `accessRequestActions`). Replace legacy wrapper tests with interface-level tests so test count shrinks without losing unique coverage.
3. **Frontend seam cleanup (1–2 focused PRs, verified under [ui-polish-guide.md](ui-polish-guide.md)):** CW-07 (`tooltips.js` O(1) `pointermove` fast path), CW-08 (shared permission-row builder + `readRules` reuse), and CW-09 (single fetch-interceptor seam).
4. **Dedicated formatting-only pass (last, zero behavior change):** CW-13 (`gofmt` + JS/HTML formatting).
