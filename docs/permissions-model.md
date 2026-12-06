# GameShelf Permissions Model and Group Removal Migration

Standing specification for Family Profiles permissions on `edge` following [#122](https://github.com/ShannonWetnight/GameShelf/issues/122). Source files (`cmd/gameshelf/profiles.go`, `cmd/gameshelf/profile_libraries.go`, `cmd/gameshelf/profile_auth.go`, `cmd/gameshelf/profile_backup.go`, `cmd/gameshelf/guardian_removal.go`, `web/profiles.js`) remain the final authority for exact defaults and validation text.

## 1. Simplified permission model (roles only)

GameShelf uses **roles** as the single reusable permission preset mechanism. Membership groups (`familyGroup`, `profileGroups`, `groupDefaults`, `profile.groups`, and `profile.inheritLibraries`) are removed from runtime management, storage output, and the UI.

> [!NOTE]
> **Action categories vs. membership groups:** `accessGroup(action)`, the `groups` action-category map in `/api/access` and `/api/profiles?manage=1`, and `.gs-family-group` in CSS/DOM group UI settings into sections (*Settings access*, *Appearance*, *Library View*, *Library Manager*, *Data and Diagnostics*, *Game actions*). Those are action categories, not membership groups, and remain unchanged.

### Roles

- **Starter roles:** `child` (*Child*), `adult` (*Adult*), and `administrator` (*Guardian*). Starter roles can be edited or reset to their built-in defaults, but cannot be removed.
- **Custom roles:** Guardians can create, edit (name, optional color, template, and per-action Access / Category / Show rules), and remove custom roles when no profile assigns them.
- **Guardian immutability:** The `administrator` role keeps fixed full-access permissions (`admin` and `libraryManager` in Basic settings) and fixed Guardian gold branding; only its display name may be customized.
- **Wipe invariant:** `wipe` always enforces `mode: "guardian"` across every role and profile while preserving its `hidden` and `level` presentation fields.

### Direct role assignment and combination

- Every non-Guardian profile assigns at least one direct role in `profile.roles`.
- **Single-role default:** `allowMultipleRoles` defaults to `false`, limiting non-Guardian profiles to one direct role unless explicitly enabled.
- **Multiple direct roles:** When `allowMultipleRoles` is `true`, a profile may assign multiple roles in order. Effective permissions (`mergedProfileRules`) fold `profile.roles` left-to-right for each action in `accessActions`:
  - Empty `mode` defaults to `"allow"`.
  - **Mode:** least restrictive mode wins (`allow` < `pin` < `guardian` < `disable`).
  - **Visibility (`hidden`):** on a tied winning mode rank, `hidden` is `a.hidden && b.hidden` (visible if any winning-rank role shows the control).
  - **Category (`level`):** on a tied winning mode rank, the **first-winning** role in `profile.roles` retains its `level`.
- **Shared Family Controls:** Global Family Controls (`accessPolicy`) combine with profile rules via `combinedAccessPolicy` (most restrictive mode wins, `hidden` ORs, non-empty profile `level` overrides, and library/game-restricted profiles keep management actions at `guardian` unless `disable`).
- **Guardian identity:** Guardian-linked profiles (`usesGuardianPIN: true`) always retain `roles: ["administrator"]`, `allowMultipleRoles: false`, linked Guardian PIN authentication, and Manage Guardians lifecycle rules (including independent Guardian credentials, current-PIN verification, replacement-role selection, and last-Guardian removal confirmation).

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
