# GameShelf Permissions Model, Unified Guardians, and Migration Contract

Standing specification for Family Profiles permissions and Guardian lifecycle on `edge` following [#122](https://github.com/ShannonWetnight/GameShelf/issues/122) and [#123](https://github.com/ShannonWetnight/GameShelf/issues/123). Source files (`cmd/gameshelf/profiles.go`, `cmd/gameshelf/profile_libraries.go`, `cmd/gameshelf/profile_auth.go`, `cmd/gameshelf/profile_backup.go`, `cmd/gameshelf/profile_guardian.go`, `cmd/gameshelf/guardian_credentials.go`, `cmd/gameshelf/guardian_removal.go`, `cmd/gameshelf/access.go`, `web/profiles.js`, `web/access.js`) remain the final authority for exact defaults and validation text.

## 1. Simplified permission model (roles only)

GameShelf uses **roles** as the single reusable permission preset mechanism. Membership groups (`familyGroup`, `profileGroups`, `groupDefaults`, `profile.groups`, and `profile.inheritLibraries`) are removed from runtime management, storage output, and the UI.

> [!NOTE]
> **Action categories vs. membership groups:** `accessGroup(action)`, the `groups` action-category map in `/api/access` and `/api/profiles?manage=1`, and `.gs-family-group` in CSS/DOM group UI settings into sections (*Settings access*, *Appearance*, *Library View*, *Library Manager*, *Data and Diagnostics*, *Game actions*). Those are action categories, not membership groups, and remain unchanged.

### Roles

- **Starter roles:** `child` (*Child*), `adult` (*Adult*), and `administrator` (*Guardian*). Starter roles can be edited or reset to their built-in defaults, but cannot be removed.
- **Custom roles:** Guardians can create, edit (name, optional color, template, and per-action Access / Category / Show rules), and remove custom roles when no profile assigns them.
- **Guardian immutability:** The `administrator` role keeps fixed full-access permissions (`admin` and `libraryManager` in Basic settings) and fixed Guardian gold branding; only its display name may be customized.
- **Export, Restore, and Wipe invariants:** While Family Profiles are enabled, `export`, `restore`, and `wipe` are locked to GameShelf Guardians by default: `wipe` always enforces `mode: "guardian"` across every role and profile (preserving `hidden` and `level`), and `export` / `restore` enforce `mode: "guardian"` (unless explicitly set to `"disable"` on a role) so non-Guardian roles cannot weaken them. Only when Family Profiles are disabled do `export`, `restore`, and `wipe` become unrestricted by Guardian status on the shared shelf.

### Direct role assignment and combination

- Every non-Guardian profile assigns at least one direct role in `profile.roles`.
- **Single-role default:** `allowMultipleRoles` defaults to `false`, limiting non-Guardian profiles to one direct role unless explicitly enabled.
- **Multiple direct roles:** When `allowMultipleRoles` is `true`, a profile may assign multiple roles in order. Effective permissions (`mergedProfileRules`) fold `profile.roles` left-to-right for each action in `accessActions`:
  - Empty `mode` defaults to `"allow"`.
  - **Mode:** least restrictive mode wins (`allow` < `pin` < `guardian` < `disable`).
  - **Visibility (`hidden`):** on a tied winning mode rank, `hidden` is `a.hidden && b.hidden` (visible if any winning-rank role shows the control).
  - **Category (`level`):** on a tied winning mode rank, the **first-winning** role in `profile.roles` retains its `level`.
- **Shared Family Controls:** Global Family Controls (`accessPolicy`) combine with profile rules via `combinedAccessPolicy` (most restrictive mode wins, `hidden` ORs, non-empty profile `level` overrides, and library/game-restricted profiles keep management actions at `guardian` unless `disable`).
- **Guardian identity:** Guardian-linked profiles (`usesGuardianPIN: true`) always retain `roles: ["administrator"]`, `allowMultipleRoles: false`, linked Guardian PIN authentication, and unified Guardian lifecycle rules (including independent Guardian credentials, current-PIN verification, replacement-role selection, and last-Guardian removal confirmation).

### Direct library and game access

- Each profile directly owns `allLibraries`, `libraries`, `allGames`, and `games`.
- There is no group-level library inheritance at runtime. Library and game restrictions continue to enforce across `/api/games`, `/api/libraries`, downloads, artwork, files, favorites, Playlist/cart endpoints, and configuration redaction (`profileSafeSettings`, `profileVisibleMounts`).

### Write rejection contract

Current management write routes reject membership group operations and fields with HTTP `400`:

- `POST /api/profiles`: rejects operations `group`, `resetGroup`, and `deleteGroup`; rejects top-level `group` and `members` fields; rejects `profile.groups` and `profile.inheritLibraries`.
- `DELETE /api/access`: rejects any `group` query parameter (Guardian replacement accepts `role` or `deleteProfile=1`).
- `validateProfileDB`: rejects any non-empty `db.groups`, any non-empty `profile.groups`, or `profile.inheritLibraries == true` so legacy membership state can never be written back to disk or exported.

## 2. Migration decision and invariants

Existing installations and backups (on-disk `family-profiles.json`, encrypted v1 backups, and plain v2 backups) may contain legacy membership groups, custom group rules, group library grants, and legacy `elevated` role references.

### Timing and storage schema

- **In-memory on read / import:** Legacy migration runs in memory inside `readProfileDBLocked()` and `decodeProfilesBackup()`, matching existing migration timing. Reads do not mutate disk as a side effect; the next profile save or backup restore persists the migrated format.
- **Migration-only fields:** `profileDatabase.Groups`, `familyProfile.Groups`, and `familyProfile.InheritLibraries` remain on the Go structs solely for unmarshaling legacy files and backups, tagged `omitempty` and always cleared (`nil` / `false`) by migration so newly saved files and exports omit them.
- **Default-group suppression marker:** `groupDefaultsVersion` is set to `2` in `defaultProfileDB()` and after migration. Default membership groups (`g-guardians`, `g-adults`, `g-children`) are never recreated on fresh installs or migrations.

### Pre-migration schema validation

Before migration clears legacy fields, `validateLegacyProfileDB` validates every legacy group and profile-group reference so corrupted or tampered legacy documents are **rejected rather than silently dropped**:

1. Every group in `db.groups` must have a matching valid ID, valid name, valid color, non-empty `roles` list referencing existing roles (after `elevated` → `adult` normalization), valid `libraryPolicy` (`""`, `"selected"`, or `"all"`), and valid `libraries` entries.
2. `g-guardians` must not define custom `rules`, `libraryPolicy`, or `libraries`.
3. Every entry in `group.rules` must reference a known action in `accessActions`, a valid `mode` (`allow`, `pin`, `guardian`, `disable`), and a valid `level` (`""`, `basic`, `advanced`).
4. Every profile's `groups` entries must reference existing groups in `db.groups`, and when `selectionVersion != 0`, non-Guardian profiles with `!allowMultipleRoles` must satisfy `len(roles) + len(groups) <= 1`.
5. Every existing role in `db.roles` must pass rule validation before migration evaluates role bundles.

### Exact migration steps (in order)

1. **Legacy `elevated` normalization:** If `db.roles["elevated"]` exists, delete it; when `db.roles["adult"]` exists, normalize `"elevated"` → `"adult"` in **both** direct `profile.roles` and `group.roles`, preserving first-seen order and deduplicating.
2. **Legacy `selectionVersion == 0`:** Set `profile.allowMultipleRoles = len(profile.roles) + len(profile.groups) > 1` and `selectionVersion = 1` before validating legacy multi-selection limits.
3. **Pre-migration validation:** Run `validateLegacyProfileDB(db)` on the unmigrated legacy structure.
4. **Role normalization:** Ensure every role has a non-nil `rules` map, `wipe.mode == "guardian"`, fixed `administrator` rules/color, and starter templates.
5. **Resolve library inheritance BEFORE clearing groups:** For each profile where `profile.inheritLibraries && !profile.usesGuardianPIN`:
   - Compute the union of `group.libraries` across all `group.libraryPolicy == "selected"` groups in `profile.groups`, and track whether any group has `group.libraryPolicy == "all"`.
   - If any group grants `"all"`, keep the profile's existing `allLibraries` and `libraries` untouched (individual caps still apply).
   - Otherwise, intersect the granted library union with the profile's saved library limit (`allLibraries` allows all granted libraries; otherwise only libraries in both sets), sort deterministically, and set `allLibraries = false`, `libraries = allowed`.
   - **No-grant inheritance:** If `inheritLibraries == true` and no group grants libraries (empty `groups`, unset policies, or empty selected lists), the profile resolves to `allLibraries = false`, `libraries = []` (no libraries).
   - Guardian-linked profiles skip inheritance and keep their existing `allLibraries` / `libraries` / `allGames` / `games` fields as stored; migration never forces `allLibraries = true` or `allGames = true`.
   - Clear `profile.inheritLibraries = false`.
6. **Materialize custom-rule groups into reusable roles:** Sort all group IDs in `db.groups` ascending for deterministic output. For every non-Guardian group with `len(group.rules) > 0` (**including unused custom-rule groups with zero members**):
   - Compute the full effective rule bundle by folding `group.roles` via `mergedProfileRules` and overlaying every explicit `group.rules[action]`. Match the old read migration's inserted Wipe rule: enforce `wipe.mode = "guardian"` with the group's explicit Wipe `hidden` and `level`, or their zero values when Wipe was omitted (rather than inheriting the role's Wipe presentation).
   - Allocate a deterministic, collision-safe role ID starting from `"r-group-" + group.ID` (or SHA-256 fallback if length exceeds 128 bytes), appending `-2`, `-3`, … on any collision with `db.roles`.
   - Preserve `group.Name` (disambiguating deterministically with `" (Group)"` / `" (Group N)"` within the 60-rune limit only if another role already uses the same name case-insensitively), `group.Color`, and a safe non-Guardian `Template` derived from `group.roles[0]`.
   - Store the new role in `db.roles` and record `groupID -> migratedRoleID`.
7. **Expand profile group memberships in original order:**
   - For Guardian-linked profiles (`usesGuardianPIN == true`): keep `roles = ["administrator"]`, `allowMultipleRoles = false`, clear `groups = nil` and `inheritLibraries = false` (without altering existing `allLibraries`/`allGames`).
   - For non-Guardian profiles: start with `profile.roles` in original order, then for each `groupID` in `profile.groups` in original order:
     - If `groupID` materialized a custom role, append `migratedRoleID`.
     - Otherwise append each role ID in `group.roles` in original order.
   - Deduplicate `profile.roles` while keeping the **first occurrence** of each role ID (this preserves exact first-winning `level`, `mode`, and `hidden` semantics).
   - Preserve `allowMultipleRoles = true` whenever it was already `true`; also set `allowMultipleRoles = true` if the expanded `profile.roles` contains more than one role.
   - Clear `profile.groups = nil`.
8. **Clear legacy groups and stamp marker:** Set `db.groups = nil` and `db.groupDefaultsVersion = 2`. Normalize `builtin:ember-knight` portrait if `"administrator"` is not in `profile.roles`.
9. **Post-migration validation:** Run `validateProfileDB(db)` to verify all post-migration invariants.

### Equivalence and idempotency guarantees

- **Permission equivalence:** Because each custom-rule group becomes one materialized role holding the exact same pre-migration overlay bundle and each non-custom group expands its `roles` slice in exact original order (deduplicating to first occurrence), post-migration `mergedProfileRules` produces identical `(mode, hidden, level)` for every action in `accessActions`.
- **Library equivalence:** Because `effectiveProfileLibraries` runs before groups are cleared, every profile allows the exact same set of known and future libraries and games before and after migration.
- **Idempotency:** Reloading or re-importing a migrated database sees `db.groups == nil`, `profile.groups == nil`, `profile.inheritLibraries == false`, and `groupDefaultsVersion == 2`, making repeated loads/imports a no-op.

## 3. Unified Profile-Bound Guardian Model and Guided Creation ([#123](https://github.com/ShannonWetnight/GameShelf/issues/123))

GameShelf unifies Guardian setup and profile management inside Profile Manager and the guided **Add Profile** walkthrough so every **new** Guardian created through Family Profiles is bound to a profile, while existing standalone Guardian credentials remain fully supported, recoverable, and non-destructively linkable.

### Core invariants

1. **Up to two independent Guardian slots (`guardian-1`, `guardian-2`):**
   - Each slot retains its own independent PBKDF2-SHA256 verifier in `family-pin.json` (never exported in profile backups).
   - Independent slot identity is preserved even when both Guardians choose the same 4-digit PIN value: profile-bound sign-in and approval stay scoped to the profile's `guardianID`, while ambiguous shared-shelf approval returns `"guardian"` rather than misattributing a slot.
   - Each Guardian slot may link to at most one profile (`profile.usesGuardianPIN == true`, `profile.guardianID` unique across `db.profiles`).
   - All Family Controls rules, Guardian role permissions (`administrator`), and admin approvals remain strictly enforced server-side.
2. **Optional ordinary PINs vs. required Guardian PINs:**
   - Ordinary non-Guardian profiles may optionally enable or disable `pinRequired`. Unprotected profiles that grant administrative actions require explicit save-time acknowledgement (`acknowledgeAdmin` / `unprotectedAdmin`), enforced both in the walkthrough/editor and server-side.
   - Guardian profiles **always** require a 4-digit Guardian PIN (`pinRequired: true`, `usesGuardianPIN: true`).
3. **Selected-Guardian current-PIN verification:**
   - Rotating an existing Guardian's PIN—whether from Profile Manager (`Edit <Name>` → `Change Guardian PIN` → `PUT /api/access`), Family Controls (`PIN Settings`), or Personal Preferences (`PUT /api/profiles/self`)—requires **that selected Guardian's current PIN** (`currentPin` / `currentPIN`). Another Guardian's PIN or an ordinary profile PIN is rejected.
   - Successful Guardian PIN rotation revokes active Guardian sessions and clears stale PIN grants/permits.

### Lifecycle flows in the unified UI

1. **Guided Add Profile walkthrough (`#profile-wizard-dialog`):**
   - Replaces the single-screen Add Profile form with a 4-step **Next / Back** walkthrough:
     1. **Name & Photo** (nickname, theme-aware random nickname helper, built-in/uploaded photo via `GameShelfAvatars.choose`).
     2. **Theme** (live theme preview with a photo-and-name preview card using shared squircle photo tokens).
     3. **Role** (single primary role choice: Child, Adult, custom roles, or Guardian when a free or unlinked Guardian slot exists; disabled with clear guidance when both Guardian slots are already linked to profiles).
     4. **PIN & Create** (optional 4-digit PIN for ordinary roles; required 4-digit Guardian PIN + confirmation when creating a new Guardian slot; or PIN-preserving confirmation when completing an existing unlinked standalone Guardian slot).
   - Advanced per-profile settings (multiple roles, library/game subsets, hidden profile, forced next-sign-in PIN change, next-sign-in tour) remain in Profile Manager's **Edit Profile** dialog (`#profile-editor-dialog`) for subsequent edits.
   - Drafts persist across Back/Next navigation and failed server saves. Cancellation restores any previewed theme, clears PIN inputs, and writes nothing to disk. Duplicate submissions and late responses after dismissal are suppressed.
2. **First Guardian bootstrap:**
   - Enabling Family Profiles (`#profiles-enabled`) when no Guardian credential exists launches the guided walkthrough in **Create First Guardian Profile** mode (role fixed to Guardian, Guardian PIN required on step 4).
   - Submission executes the atomic backend `createGuardianProfile` operation (`POST /api/profiles`) with `enabled: true`, creating `guardian-1` in `family-pin.json`, creating its linked Guardian profile and enabling Family Profiles in `family-profiles.json`, and issuing an initial `admin` menu lease so no redundant unlock prompt interrupts setup.
   - During First-Time Setup, completing the first Guardian profile offers an optional second Guardian (`#guardian-second-dialog`), whose "Yes" launches the guided walkthrough pre-targeted to create the second Guardian profile.
   - Cancelling bootstrap writes neither `family-pin.json` nor `family-profiles.json`, leaving Family Profiles disabled.
3. **Second Guardian creation:**
   - Any authorized Guardian creates a second Guardian by clicking **Add Profile**, choosing the **Guardian** role (step 3), and setting its required 4-digit PIN (step 4).
   - Submission executes atomic `createGuardianProfile`, allocating the free slot (`guardian-2`, or `guardian-1` if primary was previously disabled), persisting both files atomically with full rollback on error.
4. **Promoting an existing ordinary profile to Guardian:**
   - Inside **Edit Profile** (`#profile-editor-dialog`) for any non-Guardian profile, when a free Guardian slot or unlinked standalone Guardian slot is available, **Promote to Guardian** opens a focused confirmation dialog (`#guardian-promote-dialog`).
   - Promoting to a **new** Guardian slot collects and confirms a new 4-digit Guardian PIN and calls atomic `promoteGuardianProfile` (`POST /api/profiles`), creating the credential and promoting the profile (`roles: ["administrator"]`, `usesGuardianPIN: true`, `guardianID`, `allLibraries: true`, `allGames: true`, clearing personal `Salt`/`Hash`, `forcePINChange: false`, `unprotectedAdmin: false`) with rollback if persistence fails.
   - Promoting into an **existing unlinked standalone** Guardian slot calls `linkGuardian` and preserves that slot's existing PIN without forcing a replacement PIN.
   - Cancellation leaves the ordinary profile and all credentials untouched.
5. **Editing and removing a Guardian (including the final Guardian):**
   - Linked Guardian profiles appear in Profile Manager with named **Edit `<Name>`** and **Remove `<Name>`** actions (preserving compact desktop scrim buttons and 44×44 narrow/touch footer targets).
   - **Edit `<Name>`** edits nickname, photo (with exclusive `builtin:ember-knight` portrait available), theme, hidden, and tour, and provides **Change Guardian PIN** (opens PIN Settings scoped to that Guardian's slot, requiring its current PIN) and **Remove Guardian**.
   - **Remove `<Name>`** / **Remove Guardian** opens the Guardian removal confirmation (`#guardian-unlink-dialog`), offering either demotion to a replacement non-Guardian role (Adult, Child, or custom role) or deletion of the Guardian profile, removing the Guardian credential atomically via `DELETE /api/access?guardianID=...` without leaving an orphaned standalone PIN.
   - Turning off Family Profiles (via the Family Controls toggle or by removing the **final Guardian**) warns explicitly that anyone will be able to export, restore, and wipe GameShelf. Removing the **final Guardian** also offers **Create Replacement Guardian** (opening the guided walkthrough for the alternate slot) and requires a separate second confirmation (`#guardian-last-dialog` + `disableProfiles=1`) before disabling Family Profiles, resetting shared home preferences/access rules, and preserving libraries and unrelated profiles.

### Legacy standalone Guardian handling and migration

- **No eager on-read mutation and no silent removal:** Existing standalone Guardian credentials (`family-pin.json` slots without a matching profile in `family-profiles.json`, including pre-#123 installations, PIN-only Family Controls setups, and restored backups) are **never** mutated on read, never silently deleted, and never forced to set a replacement PIN just to link a profile.
- **Continued authentication and recovery:** Existing standalone credentials continue to unlock Family Controls (`/api/access/unlock`), support standalone recovery sign-in (`/api/profiles/login` with `id: "guardian"`), and work with `PUT /api/access`, `DELETE /api/access?guardianID=...`, and `POST /api/profiles` (`linkGuardian` / `unlinkGuardian`).
- **Clear completion route in Profile Manager:** Whenever any configured Guardian slot has no linked profile, Profile Manager renders a dedicated **Standalone Guardian PINs** panel (`#unlinked-guardians`) listing each unlinked slot with named actions:
  - **Complete Profile** (create a new Guardian profile via the walkthrough or link an existing ordinary profile, preserving the existing Guardian PIN),
  - **PIN Settings** (rotate PIN with that slot's current PIN or adjust PIN remembrance),
  - **Remove** (remove the standalone credential, with final-Guardian confirmation if it is the last slot).
- **Retirement of standalone Manage Guardians UI:** Because Profile Manager now provides complete named paths for creating, promoting, editing, rotating PINs, removing/replacing, and completing legacy standalone Guardians, the separate **Manage Guardians** button (`#profiles-pin`) and modal (`#guardians-dialog`) are retired. Family Controls' **PIN Settings** (`#family-open-pin` → `#family-pin-dialog`) remains available for PIN remembrance and PIN-only Family Controls / recovery flows.

### Atomic persistence and rollback contract

- Write operations in `POST /api/profiles` acquire locks in strict canonical order: `accessConfigMu` → `setupMu` → `profileMu` (with `accessMu` leaf-only), matching `handleAccess`, `restore`, and `wipe`.
- `createGuardianProfile` and `promoteGuardianProfile`:
  1. Validate all profile fields, slot availability (max 2 slots, target slot free), and 4-digit PIN + confirmation in memory before touching disk.
  2. Write updated `family-pin.json` first (keeping `oldRecord` snapshot).
  3. Write updated `family-profiles.json` (and sync `serverSettings.Access` when bootstrapping from unconfigured state).
  4. If **any** subsequent write fails, roll back earlier files (`family-pin.json` restored to `oldRecord` or removed if newly created; `family-profiles.json` restored to `db`) before returning HTTP `503`.
  5. Only after all files succeed, update session state (revoking prior profile/edit sessions and either issuing the initial `admin` lease on first-Guardian bootstrap or clearing stale permits) and return `200 OK` with the created/promoted profile and `guardianID`.
