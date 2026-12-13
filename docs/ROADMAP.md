# GameShelf Roadmap

GameShelf is intentionally minimalist: no required accounts, no databases, no external services required for local libraries. This roadmap outlines the planned evolution of the project while preserving its **offline-friendly, no-nonsense, LAN-focused** design. Please note that these goals are subject to change and are merely ideas. Not all features will be implemented.

---

### Recommended Next (`v2.2.0` Release Readiness)
* [ ] Complete the UI polish phase for `v2.2.0`: audit every screen, theme, dialog, keyboard flow, narrow layout, and empty/loading/offline/restricted/error state.
  - First shared pass: dropdown focus recovery, accessible control descriptions, contextual Configure labels, larger narrow/coarse-pointer targets, persistent long-form actions, and readable mobile permission fields. Regression checks now cover all 17 explicit palettes (19 theme choices including System and Randomize). Remaining live-server coverage is tracked in the [UI audit](ui-polish-audit.md).
  - Library-flow pass: live details/files, artwork selection/upload/transforms/save/cancel, and Playlist review/confirmations/ZIP downloads; shared dialog focus recovery, correct Playlist action names, visible upload focus, and mobile file targets. Mobile layouts remove desktop scrollbar gutters and visible scrollbars while retaining touch scrolling. See the [library-flow review](ui-library-flow-review.md).
  - Administration-flow pass: live Library Manager, Sources, Health/history, monitoring, logs, export/restore previews, source-removal and Wipe confirmations; fixes for stale history/logs, restored profile backups without a passphrase, and narrow restore input overflow. See the [administration-flow review](ui-admin-flow-review.md) for tested states and remaining release checks.
  - Settings/Family Controls & Guardian passes: streamlined Family Controls hub, Library Health centering/intervals, top-layer log-source checklist, independent Guardian credentials, current-PIN checks, last-Guardian removal/recovery, direct single-role management, and themed paint alignment. See the [settings-regressions review](ui-polish-settings-regressions.md) and [Guardian security review](family-controls-review.md).
  - Profile, seasonal theme, and shelf polish passes (`#169`–`#226`): live profile picker (`Whose shelf?` up to 6-wide with `GameShelf Controls` in the header), PIN flows, optional photos with a neutral silhouette placeholder (`#224`), `My Profile` (`#187`), single direct role per profile (`#219`), Guardian-only defaults on Export/Restore/Wipe (`#189`), redesigned centered Cover Image Editor (`#186`), animated dice card shuffle with Roll options & history (`#192`, `#213`, `#218`), `Revert Settings` (`#193`, `#211`), expanded theme-aware nickname dice (`#204`), and seasonal themes (**Spring Bloom**, **Summer Solstice**, **Winter Frost**, `#200`, `#225`).
  - Documentation & codebase index: Edge design specs, historical reviews, and low-risk code-walk findings are indexed in [docs/README.md](README.md).
  - Remaining before closing the `v2.2.0` polish phase (Issue [#154](https://github.com/ShannonWetnight/GameShelf/issues/154)):
    - [ ] Hands-on release acceptance checks: 200% browser zoom, short viewports/on-screen keyboards, reduced motion, physical screen-reader checks, remaining state contrast, and large-library performance. Keep the polish phase open until these checks are recorded.
* [ ] Ship the isolated public live demo (`https://gameshelf.shannonwetnight.com`) alongside `v2.2.0`. Optional external cover-art syncing (**Online artwork lookup**) is explicitly scoped to **`v3.0.0`**, and downloads from game providers remain out of `v2.2.0` scope.
* [x] Add a Library Health panel with per-source status, last successful connection check, manual retry, scheduled checks, and exportable history. Keep offline catalogs visible while diagnosing a source.
* [x] Add **Library View**: filter by a named library instead of All Sources, with its health indicator beside the source name.
* [x] Add optional authenticated owner/member access with operator-enrolled client certificates. Owners complete setup and manage the shelf. Members browse and download under the existing Family Controls and profile rules.
* [ ] Post-release network-isolation research: continue the network safeguards review below. Direct protocols rely on a server-enforced library namespace and link policy; retain client checks as defense in depth and expand protocol-specific isolation and verification.
* [x] Add a validated restore flow for exported library backups, with a preview and selection before replacing saved data; keep the mounted game library read-only.
* [x] Add an optional download Playlist for choosing several games, reviewing their estimated size, and creating one ZIP.
* [x] Add a first-launch setup guide for library and data mounts, including a path check and clear guidance for read-only library access.

### Core UX & Stability
* [x] *(Planned)* Responsive UI layout
* [x] *(Planned)* Web frontend embedded using `embed.FS`
* [x] Add loading state or skeleton UI while games load
* [x] Improve mobile spacing and responsive typography

  - Search and evenly spaced toolbar controls use separate rows on narrow screens
  - Mobile view, although not entirely necessary as this application is geared towards PC libraries
  - If geared towards mobile, can consider APK file type filter or dedicated tab
* [x] *(Planned)* Manual refresh button
* [x] Integrate refresh button into GAMESHELF header text and remove button
* [x] Make the header refresh control keyboard-accessible
* [x] Add System, GameShelf Classic, Light, Dark, and Retro Arcade themes in Appearance settings
* [x] *(Planned)* Add micro-animations for hover and card transitions
* [x] Add a game-card information button that opens a read-only details panel; show the app version in Settings
* [x] *(Planned)* Add grid/list view toggle with optional cover thumbnails in list view
* [x] Add tile-fill animation on library load and refresh, plus separate loaded-tile animation and an animation speed slider from off to 3.0×
* [x] Add Basic and Advanced Settings views with a sliding selector

* [x] Synchronize dice/card shuffle speed with the global animation slider

* [x] Add settings for button hints, game title banners, and placeholder artwork
* [x] Keep favorited stars pinned by default, with hover-only controls available in both views
* [x] Add an All option to clear sort/filter selection and a logo shortcut back to the default grid
* [x] Respect the device's reduced-motion preference
* [x] Add a light/dark mode selector that can follow the device preference
* [x] Integrate download button into card main body
* [x] Add graceful fallback UI when `/api/games` fails
  - Show an error with retry; keep the last loaded cards when refresh fails
* **Will not implement:** Toggle for "Game card is download button". Retired after the card and download-control overhaul; retain the dedicated download actions.

### Artwork Enhancements
* [x] Ensure user-supplied artwork always overrides auto-detected art
* [x] *(Planned)* Placeholder artwork fallback
* [ ] **Planned for `v3.0.0`:** Add optional external cover-art syncing (**Online artwork lookup**), off by default, with its own small Settings subsection. See the [implementation spec](online-artwork-lookup.md).
  - Prefer supported providers without account creation; providers requiring an account or API credentials have lower integration priority. No account-free candidate has been verified yet.
  - Keep provider responses and accepted images locally through the existing artwork storage design; caching is an internal API-conservation requirement, not a separate user-facing feature.
  - Enforce built-in server-side request limits, quotas, backoff, and deduplication. Settings, environment variables, API calls, and restored data cannot disable or raise these limits; changing the ceilings requires a source-code change and rebuild.
* [x] Add ability to upload and edit cover images from the UI while keeping game folders read-only
* [x] Let the cover editor choose a supported image already inside a game's folder
* [x] Export uploaded and available game-folder covers with library data; exclude placeholder artwork
* [x] Show compact game covers in list view by default, with a setting to hide them

### Metadata & Sorting
* [ ] Parse `.json`, `.info`, or GOG manifest metadata offline
* [x] *(Planned)* Add sorting options (name and size)
* [x] Sort Recently Added by persisted first-seen date

* [x] Persist each game's first-seen date in a local JSON state file outside the read-only library
* [x] Save GameShelf-only title edits alongside first-seen dates without changing game folders
* [x] Export saved first-seen dates, title edits, and artwork from Settings for backup
* [ ] Add client-side filtering (genre, developer, year)
* [x] Add a “Recently Added” filter with a configurable date range
* [x] Save favorites locally and filter the library to favorite games
* [x] Offer an optional setting that places favorites first within every sort and filter; default off, with a first-favorite prompt to enable it.
* [x] Restore selected title, cover, and favorite metadata to their detected defaults with confirmation
* [x] Add functional search bar
* [x] Add a dice icon and randomize logic from parsed folder names to suggest a game download
* [ ] Add offline tags and collections using the existing app metadata storage
* [x] Reintroduce "no games found" subheader directing users where to store/add games
    * [x] Create a second error message and link it to search when no games are found
* [x] Reintroduce an accessible "x" to clear the search bar

### Downloads & File Handling
* [x] *(Planned)* ZIP download streaming
* [x] *(Planned)* Display calculated download size in game information

* [x] Open a read-only file list from the file count below Download Game
* [x] Download individual files directly from the file list
* [x] Show a brief download-started notification for game ZIPs and individual files
* [x] Select metadata and individual game cover folders when exporting library data
* [x] Include optional server settings and recent application logs in the export
* [x] Confirm successful title, cover, favorite, settings, metadata-reset, and export actions with a notification banner
* [x] *(Planned)* Folder autodiscovery
* [x] Add an optional Playlist to download multiple game folders in one ZIP
* [ ] **Deferred to a later major release (`v3.0.0+`):** Explore optional GOG library/installer downloads. Authentication, supported integration methods, download safety, and storage/write boundaries need a separate design before implementation; excluded from `v2.2.0`.
* [x] Add support for multiple local or host-mounted library directories
* [x] Add direct SMB, NFS, SFTP, WebDAV, FTP, and FTPS connections with encrypted passwords, pinned SFTP host keys, validated relative paths, and read-only connector commands; document server-side library boundaries for remote containment
* [x] Add a first-launch setup page for library paths, multiple directories, and clearly explained download/ZIP streaming options; define where settings persist and preserve read-only library access
* [x] Let users save mounted library and data paths and the refresh interval from Settings, applying library and interval changes immediately; data-location changes still require restart
* [x] Keep cover reads and ZIP contents within the selected game directory, including symlinks and files changed during a request; preserve uploaded covers under application data
* [x] Handle unreadable files and interrupted ZIP downloads cleanly; close each file after streaming and abort partial archives

### Network Library Read-Only Safeguards
GameShelf currently limits network library access to read operations, but a network account with write permissions retains those permissions on the remote server. Application safeguards do not replace server-enforced read-only access.

* [x] **First: add a clear disclaimer** in first-time Network setup and the Library Sources editor. Explain that GameShelf only performs read operations, but supplied credentials may still have write permissions; recommend a dedicated read-only account/share. Keep the wording consistent with the README.
* [x] Explicitly reject unsupported network connector operations at the backend boundary rather than treating every non-list operation as a read.
* [ ] **Post-release research:** Review remote path validation and containment across scans, artwork, individual downloads, and ZIP streams, including symlinks and paths that change during a request.
  - Partial review: [protocol boundaries and isolated verification](remote-containment.md). Exact single-file reads reject replacement directories. NFS compares the opened file's identity with the final path check. Dedicated SMB shares enforce server-side link policy.
* [x] Preserve all six direct protocols with clear server-side library boundary and read-only guidance in the Network editor, README, and [configuration guide](network-library-boundaries.md). The earlier in-app boundary confirmation checkbox and paused-source gate were retired in `#191` while preserving legacy config and backup compatibility, because operator checkboxes cannot technically verify remote server policies. Protocol-specific lookup/open races and opaque aliases remain tracked in the post-release research items below.
* [x] Expand network smoke and regression tests using isolated SMB credentials that have read/write access. Independently prove write permissions, then verify connection tests, indexing, artwork, file/ZIP downloads and browser Playlist operations preserve remote names, contents and relevant metadata. HTTP and process regression tests reject unsupported mutation operations. Use only disposable fixtures, never a user's library. Verified in [Edge run 40421264038](https://github.com/ShannonWetnight/GameShelf/actions/runs/40421264038).
* [ ] **Post-release research:** Review protocol-specific read-only file access and whether SMB can request only the minimum file and directory permissions needed. Evaluate the tradeoffs before replacing the existing limited rclone connector.
* [ ] **Post-release research:** Evaluate tighter connector process isolation, including source-specific credentials, approved destinations, least privilege, and a narrow read-only interface.
  - Partial hardening: [explicit subprocess environments](connector-environments.md) exclude unrelated application/source secrets and restrict agent, CA and proxy configuration by operation. Destination enforcement and OS process boundaries remain open.
* [x] Document the security boundary: container read-only filesystems and unprivileged execution do not revoke remote account permissions. Server-side read-only credentials prevent writes; dedicated namespaces and link/alias restrictions confine reads.

### Administration, Security & LAN
* [x] Bound HTTP header reads and idle keep-alive connections, while retaining existing header-size bounds, streaming downloads, and large uploads.
* [x] **Family Controls user PINs:** optional local nicknames and unique PINs, with per-session themes, Guardian policies, allowed libraries, and potentially individual game access. Keep the default shared shelf free of mandatory sign-ins or external account services.
* [x] Add optional Settings-menu and Advanced-tab PIN gates, configurable Basic/Advanced placement, grouped Guardian controls, and complete session invalidation on PIN changes.
* [x] Consolidate library sources, health monitoring/history, and refresh into Library Manager; rate-limit manual discovery on the server.

Security is an ongoing product requirement, including server-enforced access rules, safe storage, read-only boundaries, recovery, and automated vulnerability checks.

* [ ] **Pre-promotion (`v2.2.0`):** Use Codex-assisted source review to check PIN/profile ownership, authorization, session invalidation, input validation, path/URL/command handling, and secret storage/logging. Reproduce confirmed findings, fix them, and retain focused behavior regressions with commit-specific evidence.
* [ ] **Pre-promotion (`v2.2.0`):** Complete the existing security verification on the release candidate: Go vet and backend checks, browser permission flows, real network-containment/SMB fixtures, restricted-container checks, and current Trivy scans of both builder and runtime images. Keep scanner failures and HIGH/CRITICAL findings blocking; inspect lower-severity findings and record disposition.

These checks use the local Codex workflow and existing Edge tooling. They do not require Daybreak or Codex Security Cloud access. Daybreak tooling is deferred: do not invoke it unless the maintainer explicitly requests it after gaining access. It is not a prerequisite for completing these roadmap items. Verification commands and release gates are maintained in [.github/RELEASING.md](../.github/RELEASING.md).

* [x] Add Family Controls with a four-digit PIN, individual Allow / Require PIN / Disable policies and visibility, server-side action enforcement, scoped browser unlocks, and attempt limits.
* [x] Preserve family protection during restore, export rules without Guardian PIN secrets, and require a new PIN on fresh restores. Full Game Over Wipe requires fresh approval, a backup reminder with Export Data, and two confirmations.
* [x] Add Library Health with readable/degraded/critical states, bounded connection checks, monitor configuration, and backup/restore of recent history.
* [x] Use one app-themed tooltip system, shared icon feedback, and consistent cover-editor rotate/mirror/stretch controls.
* [x] Keep skipped setup recovery available in Basic settings, and scatter ten original GameShelf Edition cases below the welcome header.

* [ ] Add local-only analytics (downloads, refresh history, recent activity)
* [x] Add `/api/stats` for UI integrations (read-only counts, total indexed bytes, covered games, and last successful scan time)
* [x] Detect game ID collisions so similarly named folders cannot hide each other (persist ordinary slugs and deterministic SHA-256 suffixes; preserve folder-based metadata)

### Docker / GHCR
* [ ] Add multi-arch builds (amd64 + arm64)
* [x] *(Planned)* Environment variable configuration
* [x] Add a responsible distribution use/disclaimer statement to README
* [x] Add always-visible application logs with filters, customizable categories, unlimited default age with a 10 MB bound, optional age limits, and settings-change events
> [!NOTE]
> For substantial features that are beyond the minimal design approach, separate versions should be created (eg. "gameshelf:plus-gog", "gameshelf:plus-auto-search", etc.)


### Delivered Since the Original Plan
* [x] Mix up to 16 local and direct network locations with connection testing and editable saved credentials.
* [x] Preserve offline network catalogs across restarts; block downloads until reconnected and refreshed.
* [x] First-time setup with source selection, theme/schedule choices, import, deferred setup, and resuming unfinished setup.
* [x] Polished guided tour with a spotlight, read-only explanation, replay, and confirmed early exit.
* [x] Original GameShelf Edition artwork in the animated setup background.
* [x] Preview/import/export server configuration, safe display preferences, library metadata, covers, and logs; omit passwords and encryption keys with a sign-in warning.
* [x] Confirmed Revert Settings (`#193`, `#211`), source removal, Playlist removal, and Playlist clearing.
* [x] Shared modal open/close motion and drag-safe backdrop dismissal.
* [x] Nineteen theme choices (17 explicit palettes, plus System and Randomize): expressive themed logos, rain, stars, glitter, Midnight flashlight, and seasonal themes (**Autumn Rain**, **Spring Bloom**, **Summer Solstice**, and **Winter Frost** with snow build-up, ice effects, header garland, holiday cards, Christmas tree, and Santa sleigh flyby).
* [x] Animated alternating dice card shuffle with **Roll options & history** (pool filter, no-repeat toggle, recent rolls), dice reroll, and finish-flag return to library (`#192`, `#213`, `#218`).
* [x] Redesigned centered Cover Image Editor (`#186`) and proportional cover fitting with blurred gap filling across cards, lists, details, and shuffling; global stretch and saved per-game overrides.
* [x] List thumbnail expansion with Single-click, Double-click, and Disabled choices.
* [x] Advanced list opacity, card depth, hover names, matching animation controls, and theme transitions.
* [x] Automated browser/layout checks, real fixtures for six network protocols, restricted-container tests, and builder/runtime vulnerability gates.

### Family profiles and sharing
- [x] Optional Family Controls initialization during setup: local nickname/PIN profiles, without sign-in accounts.
- [x] Starter permission roles (Child, Adult, Guardian) plus custom roles, with one direct role per profile (multi-role selection retired in `#219`, with automatic load/restore migration retaining the first direct role in saved order). Review migrated permissions because additional role assignments are discarded. Support as many profiles as available storage permits, with sensible management and abuse safeguards.
- [x] Assign libraries and individual games per profile; enforce each profile's direct role permissions and retain each profile's preferences and favorites.
- [x] Optional per-profile PIN entry for non-administrative shelves; require an explicit waiver for administrative access without a personal PIN, while retaining Guardian-only locks (including Guardian-only defaults on Export, Restore, and Wipe while Family Profiles are enabled, `#189`).
- [x] Square profile photo cards, 50 original game-inspired portraits and an exclusive Guardian portrait, optional no-photo neutral silhouette placeholder (`#224`), cropped uploads, and shared minimal PIN sign-in. Include photos in protected profile backups.
- [x] Portable profile backups: nicknames, settings, roles, permissions, library/game limits, and salted PIN verifiers (never plaintext), with support for legacy group-era backups. Multi-role backups use automatic load/restore migration retaining the first direct role in saved order. Review migrated permissions because permissions from additional roles no longer apply. Require Guardian approval when protected and offer an optional separate passphrase for AES-GCM profile exports/restores; keep imported profiles disabled on a fresh server until a new Guardian PIN is created.
- [ ] **`v2.2.0` release companion:** Anonymous public live demo (`https://gameshelf.shannonwetnight.com`) for the GameShelf website: isolated visitor sessions, disposable state, generic sample games, download/network limits, and abuse controls so visitors cannot collide or persist changes globally. No live online artwork lookup (`v3.0.0`) or game-provider downloads; use approved bundled sample artwork and files.
- [x] Compact settings with themed help, menu-scoped PIN approval, a separate PIN configurator, and release-only UI scaling with resolution-aware defaults.
- [x] Optional Guardian profile creation and PIN association, three-column full-photo profiles, up to six-wide `Whose shelf?` picker with `GameShelf Controls` in the header (`#185`, `#207`), role tooltips and colors, and three built-in role choices.
- [x] Built-in and uploaded profile photo zoom/tilt tools, theme preview, explicit library access choices, and one-time permission-aware profile tours.
- [x] Game Over: complete application-state Wipe with Export Data in its backup reminder, typed Game Over confirmation, one fresh approval at entry when protected, and confined deletion that preserves original game files.
- [x] Two independent Guardian credentials (PIN values may match), with unique profile associations and approval restricted to the signed-in Guardian.
- [x] **My Profile** editor (`#187`), hidden profiles, required PIN change at next sign-in, and Profile audit logs.
- [x] Direct single-role permissions (`#219`) with an administrative-access warning for unprotected profiles; preserve global Family Controls and Guardian-only defaults on Export, Restore, and Wipe (`#189`).
- [x] Optional backup passphrases with generation, copy/show controls and explicit acknowledgment for unencrypted profile exports.
- [x] Stage setup libraries for profile assignments, retain completed setup state, and highlight unfinished setup.
- [x] Separate personal Require PIN and Guardian PIN authority, with Guardian-only Wipe.
- [x] Simplified roles-only permissions (membership groups removed in [#122](https://github.com/ShannonWetnight/GameShelf/issues/122), with deterministic on-read/import migration for existing profiles and backups; see [permissions-model.md](permissions-model.md)).
- [x] Built-in role reset, editable Guardian nicknames, linked-profile migration, and safe last-Guardian removal with a replacement option.
- [x] Guided Guardian creation with an optional second PIN, consistent setup/dropdown/help geometry, and live server-enforced Backup Passphrase complexity for new encrypted exports (legacy restores preserved).
- [x] Theme-aware nickname dice, neutral photo-free profiles, consistent profile help controls, and role-aware Guardian migration confirmations.
