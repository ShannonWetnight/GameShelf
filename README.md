# GameShelf [![GitHub release](https://img.shields.io/github/v/release/shannonwetnight/gameshelf.svg?style=flat-square)](https://github.com/shannonwetnight/gameshelf/releases/latest) [![GHCR](https://img.shields.io/badge/GHCR-gameshelf-blue?logo=github)](https://github.com/users/shannonwetnight/packages/container/package/gameshelf) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

![GameShelf Showcase](images/gameshelf_showcase.gif)

> **AI Workflow Notice**  
> Parts of GameShelf are developed with the assistance of AI tools to accelerate boilerplate generation, UI layout, and documentation drafting. All logic, architecture decisions, and final code have been reviewed and curated by the project maintainers. GameShelf is fully open-source (MIT licensed), and all contributors are welcome.

## Your games. Your shelf.

GameShelf turns a DRM-free collection into a read-only game library for your home network. Browse covers, find a game, and download its folder as a ZIP. Original files stay where they are. Display titles, favorites, edited artwork, and settings live separately in application data.

It is designed for a small LAN, typically 1–10 people, without mandatory accounts, game launchers, or a database service. GameShelf does not supply games or bypass DRM. Optional Family Controls restrict shared settings and actions with a PIN or disable them entirely. For individual access, enable owner/member certificates or use an authenticated reverse proxy. Security is a core requirement: server-side enforcement, confined read-only library access, protected secrets, and automated security checks are part of the application.

> [!TIP]
> **Planned live demo for v2.2.0** at [gameshelf.shannonwetnight.com](https://gameshelf.shannonwetnight.com)

| Library Grid & Health | Family Profiles |
| :---: | :---: |
| ![GameShelf Library Grid](images/showcase-library.png) | ![GameShelf Family Profiles](images/showcase-profiles.png) |
| **Expressive Themes** | **Seasonal Winter Frost** |
| ![GameShelf Themes](images/showcase-themes.png) | ![GameShelf Winter Frost Theme](images/showcase-winter.png) |

## Contents

- [Install with Docker](#install-with-docker)
- [Upgrading from v2.1.x](#upgrading-from-v21x)
- [First-time setup](#first-time-setup)
- [Choosing library locations](#choosing-library-locations)
- [Browse, download, and customize](#browse-download-and-customize)
- [Settings and defaults](#settings-and-defaults)
- [Family Controls](#family-controls)
- [Family profiles](#family-profiles)
- [Library Manager](#library-manager)
- [Library Health](#library-health)
- [Themes](#themes)
- [Backup, import, and recovery](#backup-import-and-recovery)
- [Permissions and deployment](#permissions-and-deployment)
- [Troubleshooting](#troubleshooting)
- [Source and licenses](#source-and-licenses)
- [Responsible use](#responsible-use--distribution)

## Install with Docker

Use [Docker Engine](https://docs.docker.com/engine/install/) with [Compose](https://docs.docker.com/compose/install/). You need a reachable file server or a games folder to share with the container.

```yaml
services:
  gameshelf:
    image: ghcr.io/shannonwetnight/gameshelf:latest
    container_name: gameshelf
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - gameshelf-data:/data
      # Optional local library; choose /library during setup:
      # - /path/to/your/games:/library:ro
    security_opt:
      - no-new-privileges:true

volumes:
  gameshelf-data:
```

Save as `compose.yaml`, run `docker compose up -d`, and open **http://your-server:8080**. Docker creates the named data volume automatically; no host data folder is needed. Direct network libraries do not need the optional game-folder mapping.

Alternatively:

```bash
docker run -d \
  --name gameshelf \
  --restart unless-stopped \
  --security-opt no-new-privileges:true \
  -p 8080:8080 \
  -v gameshelf-data:/data \
  ghcr.io/shannonwetnight/gameshelf:latest
```

Keep the same data volume across container recreations. To choose host storage, replace `gameshelf-data:/data` with `/your/app-data/gameshelf:/data` and grant write access. Removing the volume deletes saved application data; recreating only the container does not.

GameShelf always listens on **8080 inside the container**. Change only the host side if occupied, for example `8090:8080`. No environment variables are required. To compare `latest` and `edge`, use separate container names, host ports, and data volumes. Do not share their writable data volume.

## Upgrading from v2.1.x

Upgrading from `v2.1.x` to `v2.2.0` keeps full compatibility with your existing `/data` volume:

1. **Keep the same data volume:** Pull the new image (`docker compose pull && docker compose up -d`) without removing `gameshelf-data` (or your host `/data` bind mount). Your libraries, titles, favorites, uploaded covers, profiles, PINs, and encrypted network credentials carry over automatically.
2. **Automatic migration:** Older group-era profiles, multi-role profiles, and legacy network boundary fields migrate on load and backup restore. Multi-role profiles keep only the first direct role in saved order. Review migrated permissions because permissions from additional roles no longer apply.
3. **Guardian-only defaults when Family Profiles are enabled:** While Family Profiles are enabled, **Export Data**, **Restore Data**, and **Wipe GameShelf** now enforce Guardian approval by default (`Wipe` requires fresh Guardian approval for every role; `Export` and `Restore` require a Guardian PIN unless explicitly disabled on a role). Turning Family Profiles off warns explicitly before returning those actions to shared-shelf access.
4. **Building from source:** Application Go sources moved from the repository root into `cmd/gameshelf/`. Build the server binary with `go build ./cmd/gameshelf` (Docker builds handle this automatically).

## First-time setup

The welcome screen appears when no library or completed setup is saved. It waits for your choices without repeatedly scanning a missing `/games` folder.

1. **Your Games:** choose **Folder** for an existing container mapping, or **Network** for a NAS or file server. Mix up to 16 locations, each containing one subfolder per game. Select **Continue** when ready.
2. **Your Shelf:** choose a theme, a scan schedule, and whether to see the quick tour. Select **Continue** to save and open the library. Weekly scanning, **168 hours**, is the default.

Already have a backup? **Import Data** on the first step previews a GameShelf backup ZIP. Restore server settings, library state, and uploaded covers to bypass the setup steps. Passwords are not backed up: sign in to protected shares again afterward. [See recovery details](#backup-import-and-recovery).

Not ready? The header **settings cog → Set Up Later** opens an empty shelf. Add locations later in **Settings → Library Manager → Library Sources**. This choice survives restarts. **Data and Diagnostics → Finish First-time Setup** reopens the wizard only when setup was skipped or remains unfinished.

The optional tour begins with game controls and the Home logo, then covers search, sorting, views, the dice picker, Playlist, and Settings. **Ignore** skips the invitation. Once started, exiting asks for confirmation. Replay it using **Settings → Appearance → Quick tour**. Motion respects animation settings and the device's reduced-motion preference.

A valid initial `GAMESHELF_ROOT` with its matching mount skips setup. Existing saved configuration is retained. The setup logo remains in its normal header position and is disabled until setup finishes.

## Choosing library locations

Choose **Folder** if Docker already shares the games with GameShelf. Choose **Network** to connect directly to a file server. Both work together. Add, edit, test, or remove locations later in **Settings → Library Manager → Library Sources**. Removal requires confirmation and removes only configuration, never the original files. Save the Library Sources menu to apply your choices.

### Folder shared with the container

Uncomment the optional mapping in Compose, replacing its left side with the games folder on your Docker host:

```yaml
    volumes:
      - gameshelf-data:/data
      - /mnt/my-games:/library:ro
```

Recreate the container, then choose **Folder → Browse → /library → Select**. Enter the container path `/library`, rather than `/mnt/my-games`. Browse offers permitted library mounts and excludes system and application-data folders.

A network share already mounted on the Docker host works the same way. The `:ro` mapping keeps the original game files read-only.

### Direct network connection

Choose **Network**, select a protocol, enter a location, and supply credentials if needed. **Test Connection** checks without adding it. **Add Location** checks and adds in one action. The standard **save icon** checks and applies edits. **More options** offers a friendly name and protocol-specific controls.

| Type | Example location | Authentication and options |
| --- | --- | --- |
| SMB | `smb://nas.example/games` | SMB 2/3; username/password and optional Windows domain. Guest shares may not need credentials. `\\nas.example\games` and `nas.example/games` also work. |
| NFS | `nfs://nas.example/export/games` | Automatic NFS 4 then NFS 3, or select a version. Numeric UID/GID default to 10001. The export must permit this client and identity. |
| SFTP | `sftp://nas.example:22/games` | Password authentication and a pinned SSH host key. Verify the fingerprint against the server before trusting it; changed keys need approval again. |
| WebDAV | `https://nas.example/webdav/games/` | HTTP or HTTPS with optional username/password. Prefer HTTPS. |
| FTP | `ftp://nas.example:21/games/` | Optional username/password; traffic is unencrypted. |
| FTPS | `ftps://nas.example:990/games/` | Implicit TLS with a trusted certificate. Explicit STARTTLS on port 21 is not supported. |

Connections originate from the container, so check server reachability, DNS, and firewall access there. No privileged mode, FUSE, or kernel mounts are needed. NFS may require an export policy allowing unprivileged client ports. Kerberos, SSH private keys, and client certificates are not configurable in the app. SFTP listings omit symbolic links and special files.

Use a dedicated server account restricted to reading the intended folders, or a share configured as read-only on your server. GameShelf's connectors issue read operations, but cannot revoke write permissions already granted to the account you supply—server permissions determine what the account can access. Passwords are encrypted in saved settings using a private key in the data volume and are never returned to the browser. A blank password when editing an existing location keeps its saved password.

The configured network folder is a path selection, not a server-side sandbox. Servers may resolve links or aliases outside that folder, and paths can change after indexing. Confine every direct network location on the server using a dedicated share, export, jail, or virtual root restricted to the intended library, and disable links, junctions, reparse points, referrals, and aliases that expose other folders or games (for example, on Samba set `read only = yes`, `wide links = no`, and `follow symlinks = no` on a share rooted at the library). Read-only permissions alone do not restrict which files an account can read, and a jail around a larger tree does not confine a selected subfolder.

Remote reads and cached folder artwork are bound to the indexed location and account identity. Changing either requires a fresh scan. Uploaded artwork is unaffected. Legacy configuration files and backups containing older boundary-confirmation flags continue to load and restore normally.

### Organize the collection

Each direct child folder becomes a game. Its files and subfolders are included in downloads:

```text
Games/
  Amber Circuit/
    cover.png
    Installer/
    Manuals/
  Moonlit Valley/
    cover.jpg
    Installer/
    Extras/
```

GameShelf scans metadata and streams files when requested; it does not copy the whole collection into `/data`. Multiple sources and duplicate game-folder names receive separate stable IDs and artwork associations.

### Offline servers

Previously indexed network games remain visible with an offline notice, including after restarting with the same data volume. Titles, favorites, dates, sizes, and file lists remain browsable. Downloads require reconnection and refresh; a Playlist containing offline games cannot download. Uploaded artwork remains available. Folder artwork is available only while it remains in the bounded cover cache.

A successful scan replaces that source's listing, including deletions. Removing a source or changing its protocol/address discards its cached listing. Games never indexed cannot appear while offline.

The disposable snapshot is `network-index.json` in saved data, limited to 64 MiB. Missing or invalid snapshots are ignored and logged. Cover caching is bounded to 20 MiB per image, 256 MiB total, and seven days. Exports exclude the network index: a restored server needs an online scan to rebuild it.

## Browse, download, and customize

- **Home:** the console logo returns to the full grid; the GameShelf text refreshes the library.
- **Find games:** search by title, sort by title/size, or filter Favorites and Recently Added. `/` focuses search; Escape clears it. **All** clears the sort/filter.
- **Views:** switch between cover grid and list. Hover for favorite, download, Playlist, and information controls. Click a list thumbnail for a larger preview; click anywhere to close it.
- **Favorites:** adding is immediate; removing asks for confirmation. Favorite stars stay visible by default, and your first favorite asks whether to pin favorite games to the top.
- **Dice:** rolls an animated, alternating card-shuffle sequence (keeping rounded corners and matching the global animation speed and reduced-motion preference) to spotlight a random game, respecting **Show game titles** when enabled. Spotlight controls let you download, open details, or add/remove from Playlist. Below the card, the **pawn** opens **Roll options & history** (choose **All games**, **Favorites only**, or **Recently added**, toggle **Don't repeat rolled games**, or jump back to recent rolls), the **dice** rolls again, and the **finish flag** returns to the library (Escape also returns).
- **Downloads:** download a whole game as a ZIP. The information panel's file count opens individual file downloads with sizes.
- **Playlist:** use **+** to collect up to 50 games, review using the header Playlist icon, and download one `gameshelf-playlist.zip`. Each game has its own folder. Estimated size is uncompressed. The selection stays in this browser until cleared. Removal and clearing require confirmation. Disable Playlist downloads to hide its controls everywhere.
- **Details:** edit display titles or covers without renaming original files. **Reset Metadata** lets you select any combination of **GameShelf Title**, **Cover Art** (clearing any uploaded cover and per-game stretch override), and **Favorite** for a confirmed reset while preserving the original **Date Added**.

### Browse one library

When two or more libraries are configured, **Sort by → Library** lists each named library alongside its cached health state and game count. Choose a library to narrow the grid, list, search, favorites, and random suggestions. The Playlist keeps games selected from different libraries. Select **All libraries** or click the GameShelf home icon to return to the combined shelf.

Opening or changing the library menu uses only the latest cached health state and does not run a connection check. Offline libraries retain their last-known games. Profiles only receive names, game counts, and health states for libraries their assignments allow. Source URLs, credentials, and diagnostic messages remain in the protected management interface. Existing Health permissions also apply to the menu; it shows **Health hidden** when approval is required or access is disabled.

### Cover art

Open **Add or Edit** beside Cover Art in game details. The Cover Image Editor centers a live 2:3 preview with an edit menu directly on the preview to **Upload** a PNG, JPEG, GIF, or WebP or choose an image **From game folder**. Adjust crop by dragging, toggle **Stretch** (per-game override), **Mirror**, **Snap** (edge snapping), and **Rotate** (counterclockwise), or fine-tune **Zoom** and **Tilt**, then use **Reset**, **Cancel**, or the save icon. The editor stays above the details panel and returns there after saving or closing. Cancelling the computer's file picker keeps the editor open.

Edited covers are 600×900 PNGs in application data. They take priority over these automatically detected files at a game's root: `cover.jpg`, `cover.jpeg`, `cover.png`, `folder.jpg`, `folder.jpeg`, `folder.png`. Other supported filenames can be selected through **From game folder**. Missing artwork uses the GameShelf placeholder unless disabled.

A 600×900 poster is a good starting point. Poster (2:3), portrait (3:4), square, landscape (4:3), and widescreen (16:9) covers preserve their proportions within a stable 2:3 frame. Any unused area uses a soft cover-derived backdrop, including unusual poster sizes and list thumbnails. **Stretch covers to fill** fills frames without preserving proportions. The **Stretch** tool inside the cover editor enables or disables this for one game, overriding the browser-wide setting; **Reset Metadata → Cover Art** clears this override. Static titles sit below the frame without resizing the image.

## Settings and defaults

Open the header cog. **Basic / Advanced** reveals extra controls.

**Library Manager** and **Family Controls** sit at the top of Settings. Both are available in **Basic** for Guardian profiles and in **Advanced** by default for other users, subject to category, visibility, and access rules. Paths below omit the Basic/Advanced selector for these controls; use the view where the control is available. Select **Configure** beside the control to open it.

Dropdowns share app-themed, joined option lists with keyboard and type-ahead support. Expandable menus resize smoothly in both directions, respecting animation speed and reduced motion. Display preferences are stored in this browser; metadata, sources, schedules, and logging are shared by the server. Immediate changes show a confirmation banner. Configuration menus apply changes with the standard save icon. Family Controls can require a PIN, disable, or hide individual controls.

| Setting | Default | Location / behavior |
| --- | --- | --- |
| Theme | GameShelf Classic | Appearance; 19 choices including System (follows device Light/Dark) and Randomize. |
| Stretch covers to fill | Off | Advanced Library View; override individual titles with the **Stretch** tool inside Edit Cover Art. Per-game overrides are shared metadata and included in backups. |
| Animation speed | 1.10× | Advanced Appearance; 0 stops motion, maximum 3.0×. |
| Animate loaded game tiles | On | Advanced Appearance; independent of animation speed. |
| Show button hints | On | Appearance. |
| Show game titles | Off | Appearance; static banners below covers. |
| Show placeholder images | On | Appearance; otherwise theme-colored empty covers. |
| Enable Playlist downloads | On | Library View. |
| Show favorites first | Off | Library View; your first favorite asks whether to pin favorites to the top. |
| Show images in list view | On | Library View. |
| Show favorited game stars on top | On | Library View; otherwise stars show with hover controls. |
| Card depth | On | Advanced Appearance; soft shadows and raised edges. |
| Recently Added range | 7 days | Advanced Library View → Configure. |
| Click to expand image in list view | Single-click | Advanced Library View; Single-click, Double-click, or Disabled. Requires list images. |
| List tile opacity | 80% | Advanced Library View; 0–100%, keeping text and controls visible. |
| Show game names on hover | On | Advanced Library View; temporarily disabled when static titles are on. |
| Automatic refresh | 168 hours | Settings → Library Manager → Refresh Interval; 0 for manual only. |
| Backup selections | All selected | Data and Diagnostics → Export Data. |
| Revert Settings | Saved at setup | Advanced Data and Diagnostics → Review; restores shared setup defaults without erasing data. |

**Application Logs** is visible in Basic settings; **Configure** is Advanced. View, filter, copy, or download the process's log snapshot. New servers enable all logging sources by default; existing servers retain their saved logging choices. Use **Customize logging** to toggle individual system, library, error, health, profile, request, scan, and download categories (when customization is turned off, core system, library, error, health, and profile events remain enabled). Default retention has no age limit and is bounded to 10 MB, with optional age and size overrides. System logging records server and display-setting changes without credential values. Each log download appends its export event as the last line of the downloaded snapshot without resizing the open log window. Logs are kept in process memory and do not survive a restart.

Advanced Appearance settings include **UI Scale** (75–150%). Dynamic resolution scaling is enabled by default: an available CSS screen size of 1080p uses 100%, 1440p uses 125%, and 4K uses 150%; unknown displays use 100%. Display scaling is already reflected in that screen size. Turn dynamic scaling off to choose a manual size. Standard browser zoom shortcuts and Ctrl/Cmd + wheel remain available, including 200% zoom; browser zoom does not increase the automatic UI Scale again. The slider commits when released, with a soft transition; ordinary wheel gestures scroll instead of changing the app's scale. The preference is included in backups.

**Revert Settings → Review** (in Advanced Data and Diagnostics) shows the shared settings snapshot saved when first-time setup completed—refresh interval, health monitoring, logging options, and shared appearance/library preferences. Reverting restores those shared settings, shows a confirmation banner, and reloads GameShelf while leaving libraries, games, artwork, Playlists, profiles, personal preferences, PINs, and access rules untouched. While Family Profiles are off, Revert Settings does not prompt for a profile PIN (explicit access denials still apply). Revert Settings requires a saved first-time setup snapshot. Older installations without one show an unavailable-defaults message; adjust settings individually.

**Game Over → Wipe** (in Advanced Data and Diagnostics) permanently erases saved GameShelf settings, credentials, Guardian PINs, profiles, metadata, edited covers, cached catalogs, and logs while leaving original game folders untouched. See [Game Over: erase all GameShelf data](#game-over-erase-all-gameshelf-data).

**Settings → Library Manager → Library Sources → Saved data location** selects a writable subdirectory within the original data mount. Changing it does not move existing data: copy metadata and artwork before restarting. Server configuration remains under the original data mount.

## Family Controls

Open **Settings → Family Controls → Configure**. Guardian profiles can reach this in **Basic** settings; otherwise it appears in **Advanced** by default, subject to configured category, visibility, and access rules.

The **Family Controls** hub controls:

- **Enable family profiles:** toggle personal shelves and profile permissions on or off (changes save automatically). Turning profiles on guides you through creating your first Guardian profile and 4-digit Guardian PIN if none exists yet, and waits until you leave Settings before showing **Whose shelf?**. Turning profiles off asks for confirmation and warns that Export, Restore, and Wipe skip PIN approval while profiles are off, but explicit access denials still apply (existing profiles and Guardian PINs stay saved if you turn profiles back on later).
- **Manage Profiles → Manage:** opens **Family Profiles** to add or edit profiles, manage up to two Guardian profiles, adjust library/game access, and open **Manage Roles**.
- **Choose which settings require a PIN → Configure:** opens **Settings PIN requirements** to configure shared Access, Category, and Show rules across every profile.

While Family Profiles are enabled, **Export Data**, **Restore Data**, and **Wipe GameShelf** enforce Guardian-only defaults: `Wipe` requires fresh Guardian approval across every role and profile, and `Export Data` and `Restore Data` require a Guardian PIN by default (unless explicitly disabled on a role).

For each setting or action, choose its access level and visibility:

| Access | Behavior |
| --- | --- |
| Allow | Available normally; the default for ordinary actions. |
| Require PIN | Prompts for the user's personal profile PIN (or a Guardian PIN on shared actions) before continuing. A successful entry unlocks only the requested actions in that browser for the chosen remembrance period. |
| Guardian PIN | Administrative lock requiring a Guardian PIN. Enforced by default on Export Data, Restore Data, and Wipe GameShelf while Family Profiles are enabled. |
| Disable | Greys the controls out. The server also rejects protected API operations; entering a PIN does not override Disable. |

The **Show** checkbox controls whether an action appears. Hiding is a presentation choice; choose Require PIN or Disable as well when restricting it. Configure individual appearance/library settings, sources, storage, refresh, logs, health monitoring, backup/restore, setup, covers, titles, favorites, metadata resets, Playlist actions, and downloads. Display preferences and Playlist selections live in each browser; their controls follow the policy. Server operations enforce the policy independently of the interface. Family Controls are grouped by Appearance, Library View, Library Manager, Data and Diagnostics, and game actions. The **Category** column places settings in Basic or Advanced. Family Controls itself can be moved into Basic. **Settings menu** and **Advanced settings tab** each support Allow or Require PIN; they cannot be hidden or disabled, which preserves owner recovery. Library Manager has a shared access rule in addition to any existing rules on its tools. Hiding a control does not change its access mode.

Once a PIN exists, managing, changing, or removing it requires the current PIN. **Remove PIN** requires confirmation. Changing the PIN signs out **every browser, including the browser changing it**. Enter the new PIN before opening a protected control or Family Controls again. PIN errors use an alert banner; the compact prompt hides the text caret while retaining keyboard input. Reset and restore operations also check the permissions for the settings and metadata they would replace, so they cannot bypass restrictions.

The PIN is salted and hashed using PBKDF2-HMAC-SHA256 with 600,000 iterations, following [OWASP password-storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). It is stored privately in `.family-pin.json` under the original data mount. The Guardian PIN, its verifier, and unlock cookies never appear in logs or backup ZIPs. New profile backups always encrypt personal PIN verifiers. Attempts are limited to six per minute per connected client address and thirty per minute across the server. Unlock cookies are HttpOnly and SameSite Strict, and Secure on direct HTTPS connections. Rejected attempts and policy changes produce credential-free system/error events. A corrupt private record blocks protected operations instead of silently allowing them.

**Use HTTPS when entering a PIN or share credentials**, and put authentication in front of the app when it is accessible beyond your trusted household network. A 4-digit Guardian PIN protects shared actions. Optional local profiles add personal shelves, but PINs do not provide the strength of a full account login. Behind a proxy, attempt limits use the proxy's connected address rather than trusting arbitrary forwarded headers.

In **Family Controls**, enable PIN remembrance and choose 1–60 minutes (default 5). The unlock prompt offers an unchecked **Remember me** option. Without it, a PIN authorizes one protected action. An open Settings or configuration menu keeps a scoped approval for that menu, including saves, until it closes or 30 minutes pass. Settings and its saved Advanced view are checked together. Independent protected actions still require their own approval. Disabling remembrance hides the checkbox. Changing the PIN invalidates all existing unlocks; saving permission changes also clears grants and one-use approvals.

Backups contain the rules, never the PIN secret. Restoring onto an already protected server preserves its existing PIN and rules. A fresh restore keeps imported restrictions: Disable remains disabled, and Require PIN actions wait for you to create a new PIN in Family Controls. If a fresh import includes a locked menu but no PIN secret, opening it offers the PIN configurator before allowing the protected menu. The setup cog also offers Family Controls. For a complete migration, copy the full data volume securely, including hidden files. If the PIN is forgotten, a server owner with direct data-volume access can stop GameShelf, remove `.family-pin.json` and the `access` field in `server-settings.json`, and restart. This is an offline owner recovery procedure, not an in-app bypass.

## Family profiles

Profiles are optional. During setup, open **Your Shelf → Family Profiles → Configure**, or later use **Settings → Family Controls → Configure**. With profiles disabled, turning on **Enable family profiles** guides you through creating your first Guardian profile and 4-digit Guardian PIN if none exists yet. An existing Guardian PIN still protects profile management, including resumed setup. Select **Add Profile** to follow the 3-step walkthrough (**Profile** for nickname, theme with live preview, and optional photo; **Role**; and **PIN**). Ordinary profiles can optionally require a 4-digit PIN; Guardian profiles always require a 4-digit Guardian PIN. Profiles without administrative permissions can open directly when no PIN is set. An ordinary profile with administrative permissions can omit its personal PIN only after an explicit save-time confirmation. Per-profile library/game restrictions and options (Hide Profile, Require PIN Change at Next Sign-In, and Show GameShelf Tour on Next Sign-In) remain in **Edit Profile** for subsequent changes. Guardian PIN locks, Family Controls, Export, Restore, and Wipe remain protected by a Guardian PIN while Family Profiles are enabled. Existing profiles keep requiring their PIN. Clicking the active profile icon/avatar in the toolbar opens a compact menu for **My Profile**, **Switch Profile**, and **Sign Out**.

Profiles use square photo cards. Profile photos are optional: profiles without a photo (or when a photo cannot load) display a clean neutral user silhouette across **Whose shelf?**, Profile Manager, the toolbar avatar, and **My Profile**. In Add Profile, Edit Profile, or **My Profile**, click the photo square to pick one of 50 original GameShelf portraits (including 25 playful portraits for younger players), or upload a PNG, JPEG, or WebP up to 8 MB. Drag, zoom, and tilt built-in or uploaded photos to choose a square crop. Photos are stored at 256 × 256 pixels; GameShelf validates and re-encodes uploads to remove image metadata. Save the profile to apply a photo. Selecting a protected profile opens the shared **PIN Required** prompt; cancel returns to the photo cards.

Each profile keeps its own favorites and appearance choices. The browser keeps a separate Playlist for each profile. Assign all libraries or selected libraries, then all games or selected games within those libraries. Library choices become available after the locations are saved. Catalogs, statistics, cover images, individual files, and ZIP routes all enforce assignments on the server; guessing a game URL does not bypass them.

Each profile has one direct role. Starter roles are **Child**, **Adult**, and **Guardian**. Child keeps administration and metadata editing unavailable. Adult supports browsing and personal choices (including Advanced display preferences) while protecting administration, Export, Restore, and Wipe with Guardian approval. Guardian grants full administrative actions; its own linked Guardian PIN approves protected actions. Use **Manage Roles** to edit starter roles, create custom roles from templates, and adjust Access, Category, and Show rules. The shared Family Controls policy can add restrictions across every role. Library and game assignments are managed directly per profile.

Profiles have no fixed count limit; saved profile data is bounded to 32 MiB. Authentication is limited to ten attempts per connected client per minute and 120 across the server. Profile cookies are HttpOnly, SameSite Strict, and Secure on direct HTTPS. Sessions expire after eight hours, signing out removes the session, and changes to profiles or roles sign everyone out. Switching profiles also clears the previous Guardian unlock. PIN verifiers use independent random salts and PBKDF2-HMAC-SHA256; no plaintext PINs are stored or logged.

**GameShelf Controls** (the shield icon in the **Whose shelf?** header beside Sign out) opens Family Controls for Guardian management and recovery. The Guardian PIN is separate from a person's profile PIN. Removing the last Guardian offers Cancel, Create Replacement Guardian, or a confirmed removal that turns Family Profiles off (warning that Export, Restore, and Wipe skip PIN approval while profiles are off, but explicit access denials still apply) while retaining saved profiles and roles. For offline owner recovery, stop the container and securely back up the data volume before changing private security records; do not expose these records publicly.

### Protected profile backups

Export Data offers **Family profiles, roles, and personal shelves** when profiles exist. This includes nicknames, profile photos, Guardian display names, salted personal PIN verifiers, roles, assignments, favorites, and preferences. With Family Profiles enabled, every export and restore requires Guardian approval by default, even when you select only library data. Including profiles also requires Guardian approval whenever a Guardian PIN is configured. A Backup Passphrase is required for profile data when Family Profiles are enabled or any saved profile has a PIN. Use at least 8 characters including uppercase, lowercase, a number, and a symbol. Live checks turn green as each requirement is met. Generate, copy (with visual feedback), and inline Show/Hide controls help keep a strong passphrase. Existing encrypted backups (including legacy backups with group assignments or multiple roles, which migrate cleanly to a single direct role and per-profile library limits on import) can still be restored with their original passphrase. With a passphrase, the archive contains an AES-256-GCM encrypted profile document; its key is derived using PBKDF2-HMAC-SHA256 with 600,000 iterations. Only when Family Profiles are disabled and no saved profile has a PIN can you select **Export profiles without a passphrase** and acknowledge that anyone with the ZIP can read the profile data. Older unencrypted backups still restore without a passphrase. The passphrase and Guardian PIN verifier are never included.

Keep the passphrase separately: it is required when restoring an encrypted profile backup, and cannot be recovered by GameShelf. A wrong passphrase or altered encrypted document is rejected before any selected data is replaced. On a fresh server, imported profiles stay disabled until you create a new Guardian PIN and explicitly enable them. On an existing protected server, the current Guardian PIN and controls remain authoritative. Restore server settings alongside profiles to preserve network source IDs and library assignments; local folder assignments require the same container paths.

### Guardian sign-in and profile management

Every new Guardian is created or promoted directly as a Guardian profile in **Family Profiles**, bound atomically to one of up to two Guardian PIN slots. Select **Add Profile** and choose the **Guardian** role, or open an existing ordinary profile and select **Promote to Guardian**. Existing standalone Guardian PINs from earlier versions remain valid and appear under **Standalone Guardian PINs** in Profile Manager, where you can complete a profile, link an existing profile without replacing its PIN, open PIN settings, or remove the credential. Linked profiles receive the fixed Guardian role and use their private Guardian PIN; changing it signs those sessions out. Backups preserve the association but never include the Guardian PIN verifier, so a restored server needs a new Guardian PIN.

The management screen shows profiles three across, with a **Manage Roles** manager below. The **Whose shelf?** sign-in picker shows up to six profiles per row when space permits, stepping down cleanly to fewer columns as viewport width and UI Scale require, with scrolling for additional profiles. Click the first management tile to add someone. All Libraries includes current and future libraries; deselect it to choose individual libraries. Saving a profile with none selected shows a warning and leaves that person with an empty shelf. **Show GameShelf Tour on Next Sign-In** offers a tour containing only the features available to that person. Previewing a profile theme restores your own theme when you finish editing.

Turning Family Profiles off in Family Controls requires confirmation and Guardian approval. The warning explains that Export, Restore, and Wipe will skip PIN approval. Explicit access denials still apply. Creating the first Guardian PIN keeps the parent menu open. Changing an existing PIN clears approvals; protected actions require the new PIN.

### Two Guardians and My Profile

Guardian PIN values may match; credentials and profile links remain separate. Changing an existing Guardian PIN requires that selected Guardian's current PIN, even when another Guardian approved management. GameShelf supports up to two Guardian slots. When creating the first Guardian profile during setup, GameShelf offers to add a second Guardian profile right away or later through **Add Profile** or **Promote to Guardian**. Each Guardian credential can belong to only one profile. Removing a Guardian from Profile Manager or **Edit Profile → Remove Guardian** confirms whether to reassign its linked profile to a replacement role or delete it with **None (Delete Guardian Profile)**. Removing the last Guardian requires a separate confirmation (warning that Export, Restore, and Wipe will no longer require a Guardian PIN), offers **Create Replacement Guardian** to keep Family Profiles enabled, or turns off Family Profiles and restores shared home preferences and controls while preserving libraries and other profiles. When a linked Guardian profile is signed in, only its own Guardian PIN approves protected actions; on a shared shelf or a non-Guardian profile, either Guardian can approve.

The three built-in roles are **Guardian**, **Adult**, and **Child**. Adult uses blue, Guardian gold, and Child green; custom roles use their chosen color. Each profile selects one direct role. Saving an administrative profile without a personal or linked Guardian PIN opens a separate warning with **Create PIN** and **Save Anyway**. Protected profiles do not show that warning. The server's Family Controls remain restrictions across every role. Existing Elevated User memberships, legacy group configurations, and older multi-role profiles migrate automatically to a single direct role and per-profile library limits on load or backup restore. For multi-role profiles, only the first direct role in saved order remains. Review migrated permissions.

Open **My Profile** from the active toolbar profile avatar menu to edit your nickname, photo, theme (unless disabled by a Guardian), or PIN. Changing your PIN requires your current PIN and signs you out so you can sign in again with the new PIN. **My Profile** cannot change roles, library assignments, visibility, or shared settings. Guardians can hide profiles and require a PIN change at next sign-in. A required PIN change must finish before a normal shelf session is issued. The exclusive **GameShelf Guardian** portrait is available first when editing a Guardian profile.

**Profile** activity is recorded by default, including sign-ins, Guardian approvals, and settings changes. You can disable this source in Customize logging or filter it in View Logs. Profile events are included when recent logs are exported; PINs and passphrases are never logged.

During first-time setup, opening Family Profiles stages the selected locations so library and game assignments are available while the main shelf stays gated. Completed setup is remembered; skipped setup stays highlighted in Settings until finished or the shelf is wiped.

### Roles, personal approvals, and Guardian migration

Use **Manage Roles** to customize starter roles or create reusable custom roles with Access, Category, and Show rules. **Reset to Defaults** appears when a built-in role differs from its defaults. Guardian permissions and assignment are fixed and managed in **Family Profiles**; its role editor allows renaming only. Adult defaults protect shared administration, Export, Restore, and Wipe with Guardian approval. Legacy group rules and shared group library grants migrate automatically on load or restore into single direct roles and per-profile library limits. Multi-role profiles retain only the first direct role in saved order. Review migrated permissions. Restore server settings alongside profiles to retain network source IDs; local paths must match.

**Require PIN** accepts the current user's personal profile PIN. **Guardian PIN** is an administrative lock and requires a Guardian credential. A personal approval cannot become a Guardian approval through remembered sessions or open menus. Guardian approval can also help with an ordinary PIN action. Export and Restore enforce Guardian approval by default (unless disabled on a role) while Family Profiles are enabled. While Family Profiles are enabled, Wipe requires fresh Guardian approval. When Family Profiles are off, Wipe skips PIN approval even if a Guardian PIN is saved. Explicit access denials still apply.

Guardian profiles keep their display name synchronized with their Guardian PIN slot. In **Family Profiles**, open a Guardian profile to edit its nickname, photo, theme, or use **Change Guardian PIN** and **Remove Guardian** directly; open an ordinary profile and select **Promote to Guardian** to assign an available Guardian slot. Existing standalone Guardian PINs remain listed under **Standalone Guardian PINs** until completed or removed, without forcing a PIN replacement. Removing a Guardian credential confirms its replacement role (starting with Adult) or deletes its linked profile, and revokes active Guardian approvals. Removing the last credential requires a separate acknowledgment that Family Profiles will turn off; **Create Replacement Guardian** starts the guided walkthrough in the second slot so Family Profiles stays on. Migrated profiles can receive a new personal PIN afterward.

During first-time Family Profiles setup, enabling profiles opens the guided Guardian profile walkthrough and explains the Guardian PIN before creating it. After the first Guardian profile and PIN are saved atomically, you can add a second Guardian profile or choose No; at most two Guardian slots are supported.

Profile photos are optional: an empty photo uses a neutral user silhouette. The dice beside **Nickname** suggests recognizable character names and expanded theme-matched handles for every palette—including **Spring Bloom**, **Summer Solstice**, and **Winter Frost**; click again for another suggestion. Choosing a role template preserves its role color. Profile save errors identify a missing nickname or role selection directly.

## Library Manager

**Settings → Library Manager → Configure** groups Library Sources, Refresh Interval, and Library Health. Guardian profiles can open it from **Basic** settings. For other users it appears in **Advanced** by default; category, visibility, and access rules can change its availability. Each opens a focused submenu and returns to its parent when closed. Guardians can protect the manager as a whole and keep existing tool-specific rules.

Manual refresh has a **ten-second server-wide quiet period**, and another manual discovery cannot queue while one is already running. A repeated request receives HTTP 429 with Retry-After; cached library browsing continues normally. Automatic scheduled scans follow their own interval.

## Library Health

Open **Settings → Library Manager → Library Health → View Status** (use **Configure** to open Library Manager). Each source shows its last check, last successful connection check, game-folder count, and a status bubble:

- **Green — Healthy:** the location is readable.
- **Yellow — Degraded:** a previously readable location failed one or two checks, or has not yet been checked.
- **Red — Critical:** unreadable with no successful check yet, or three consecutive failures.

The **Refresh library health** icon beside the heading probes the configured locations without changing files or rebuilding the catalog. A successful check clears the failure count. Offline cached games stay visible. Open **Monitoring options → Configure** to enable automatic checks and choose a whole-second interval up to one day (default **300 seconds** / five minutes; blank or `0` turns automatic checks off). Checks read folder listings rather than requiring privileged network pings. Connection and mounted-folder probes time out, with bounded work for an unresponsive mounted filesystem.

The newest 500 source check events are saved in `library-health.json`. Export or restore this history independently; monitor options are included in server settings. **Recent checks → View Logs** opens the saved health log at the latest entry with copy and download controls. The **Library health** category is also available in Application Logs and its logging configurator; it is enabled by default and can be customized. The check-interval field is disabled while automatic monitoring is off. Family Controls can protect viewing/checking status separately from changing monitoring options.

## Themes

GameShelf includes **19 theme choices** (17 explicit palettes, plus **System** and **Randomize**):

| Theme | Appearance and motion |
| --- | --- |
| System | Follows the device's Light or Dark appearance with standard GameShelf branding. |
| Randomize | Chooses one existing theme each time the app is opened, keeping it stable for that visit. |
| GameShelf Classic, Light, Dark | Standard GameShelf branding in classic, light, and dark palettes. |
| Retro Arcade | Purple arcade colors, warm aged-yellow text, pointer-lit dazzling stars. |
| Neon Mirage | Cyan/pink vaporwave glow, perspective grid, CRT motion. |
| Cartridge Gray | Classic gray console surfaces and red accents. |
| Deep Space | Randomized nebulae, drifting stars, starry cover overlays. |
| Ion Grid | Teal science-fiction panels and scanning light. |
| Rose Quartz | Pink/pearl palette and pointer-following twinkling glitter. |
| Midnight | Black surfaces and a soft flashlight revealing darkened covers under the pointer. |
| Lattice | Green/ivory geometry and moving threads of light. |
| Rain | Cool animated rainfall. |
| Midnight Storm | Dark storm colors and denser rain. |
| Autumn Rain | Warm fall colors, gentle rain, falling leaves. |
| Spring Bloom | Deep botanical green-and-blush palette with drifting blossom petals and soft petal hover highlights. |
| Summer Solstice | Warm twilight plum-and-sunset palette with gently rising, pulsing golden fireflies and warm hover glow. |
| Winter Frost | Midnight-ice palette with falling snow and crystals, gradual layered snow build-up around evergreens, icy frost/rime hover effects, a twinkling header garland, festive evergreen/gingerbread/gift-wrapped cards, a lit Christmas tree with presents, and an occasional Santa sleigh and reindeer flyby dropping presents. |

Expressive and seasonal themes recolor the logo. Rain also falls inside hovered covers, parts around the pointer like an umbrella, and splashes near the bottom. Theme changes fade between palettes. All ambient and seasonal effects respect reduced motion and animation speed; set speed to 0 to stop motion.

## Backup, import, and recovery

Use **Data and Diagnostics → Export Data**. Choose saved library state, server settings, recent logs, library health history, and available covers. These are app backups, **not backups of game installers or original game files**.

**Server settings** includes locations and stable source IDs, usernames, protocol options, refresh schedule, logging, health monitoring, family-control rules, saved-data configuration, setup state, and the exporting browser's supported appearance/library preferences. A notice appears for shares requiring sign-in: **passwords, the encryption key, and PIN secrets are never exported**. Treat archives as private because they contain locations, usernames, and possibly logs.

To restore on a fresh container:

1. Attach persistent data storage and start GameShelf.
2. Select **Import Data** on the welcome screen and choose the ZIP.
3. Review state, server settings, health history, and uploaded covers; acknowledge replacement of selected app data and restore.
4. Open **Settings → Library Manager → Library Sources**, enter protected shares' passwords, and save. Refresh to rebuild the network index.

Setup imports use this container's current data location, rather than a path on the old server. Local paths from the backup must be mapped at the same container paths. If unavailable, deselect **Server settings**, import state/covers, and add locations manually. Restore network settings when possible to retain source IDs and metadata associations.

On an existing server, **Restore Data** offers the same preview and selective replacement. Uploaded covers and selected health history restore; detected folder covers and old logs are not written back to game folders or process logs. Appearance preferences apply when Server settings is selected. Source changes apply live; a changed saved-data location requires a restart. Protected shares remain offline until signed in again.

For a complete storage migration **including encrypted passwords**, stop GameShelf and copy the whole data volume, including hidden files and its private key. Keep that copy secure. Exported ZIPs intentionally do not provide credential recovery.

### Game Over: erase all GameShelf data

**Advanced Settings → Data and Diagnostics → Game Over → Wipe** permanently removes GameShelf settings, credentials, Guardian PIN, profiles, roles, personal shelves, metadata, edited covers, cached catalogs, and logs. Original game folders and unrelated files are preserved. The first confirmation includes the same **Export Data** button used in Settings. Export a complete backup, including the protected profiles document, and keep its passphrase separately before continuing.

While Family Profiles are enabled, Wipe requires fresh Guardian approval. Enter the Guardian PIN once when opening Wipe. Remembered approvals cannot authorize this entry. The approval applies only to this Wipe flow and is revoked when it closes or the PIN changes. After acknowledging the backup reminder, type **Game Over** in a second confirmation. When Family Profiles are off, Wipe skips PIN approval even if a Guardian PIN is saved. Explicit access denials still apply. Wipe returns the server to first-time setup; it cannot be undone without a backup. Restoring encrypted profiles requires the backup passphrase; share passwords and the Guardian PIN must be set again.

## Permissions and deployment

The image runs as unprivileged UID/GID **10001:10001**. It must read mapped libraries and write `/data`; it does not change their ownership. Use `:ro` for game mappings and retain `no-new-privileges:true`. You can also add:

```yaml
    read_only: true
    cap_drop:
      - ALL
```

The data volume must stay writable. For a host folder requiring another identity, use Compose `user: "1000:1000"` or a supplemental numeric group with `group_add: ["2000"]`. These are Docker settings; the app does not interpret `PUID`/`PGID`. ACLs, rootless Docker, user namespaces, and SELinux may affect host access.

| Optional environment variable | Default | Purpose |
| --- | --- | --- |
| `GAMESHELF_ROOT` | Unset | Initial mapped library folder; unnecessary for interactive setup. |
| `GAMESHELF_IDENTITY_DIR` | Unset | Enables certificate-authenticated HTTPS and owner/member access using this mounted directory. |
| `GAMESHELF_DATA_DIR` | `/data` | Original writable application-data mount. |

`GAMESHELF_ADDR` is no longer used; the internal port is always 8080. Configure refresh in the app. Legacy `GAMESHELF_REFRESH_INTERVAL` is read only as an initial compatibility setting.

### HTTP connection limits

GameShelf allows 10 seconds to receive request headers, retains Go's existing 1 MiB header limit, and closes unused keep-alive connections after two minutes. These limits do not set a fixed duration for request bodies or responses, so large backup uploads and streamed ZIP downloads keep their existing behavior. Endpoint size checks still apply. The existing header-size bound accommodates long cover-selection export URLs.

### Owner and member access (optional)

Enable this mode when each person or device should prove its identity before opening the shelf. GameShelf serves HTTPS on port 8080 and requests a client certificate. Owners can complete setup and administer the shelf. Members can browse, search, use their family profile, and download permitted games. Existing Family Controls apply to both roles.

1. Prepare a directory outside your game and data mounts. Place the HTTPS certificate chain for your GameShelf hostname in `server.crt` and its matching private key in `server.key`. Client devices must trust the server certificate. Give the container user read access to the key and mount the directory read-only.
2. Give each owner or member a separate TLS client certificate and private key in their browser or OS certificate store. An existing client certificate or a dedicated self-signed client certificate works. Only the public client certificate goes to the operator.
3. On the host, create a plain text file named `enrollments` in the same directory. Add one line per client certificate, starting with the first owner. Each line contains the role (`owner` or `member`), a space, and the 64-character SHA-256 fingerprint of the DER certificate. For example, with the public owner certificate in `owner.crt`, this prints a complete enrollment line:

   ```sh
   openssl x509 -in owner.crt -outform DER -out owner.der &&
     openssl dgst -sha256 -r owner.der | awk '{print "owner", $1}'
   ```

4. Add `GAMESHELF_IDENTITY_DIR: /identity` to the Compose service environment and `./identity:/identity:ro` to its volumes. Recreate the container and open `https://your-gameshelf-host:8080`. Select the enrolled owner certificate to finish setup. A missing owner, malformed enrollment file, or unreadable server key prevents startup.
5. To add, rotate, or revoke access, edit the host enrollment file and restart GameShelf. For owner recovery, enroll a replacement owner certificate on the host. Keep a separate protected backup of the identity directory. Application backups and restores cover shelf data.

Connect directly or use a TCP/TLS passthrough proxy so GameShelf receives each client's certificate. The HTTP backend example below applies to the default shared-shelf mode.

### Reverse proxy and access control

Traefik or another proxy can serve GameShelf. On a shared Docker network, use **http://gameshelf:8080** as the backend regardless of the published host port. This minimal Traefik file-provider example assumes an existing `https` entry point and TLS setup:

```yaml
http:
  routers:
    gameshelf:
      entryPoints: [https]
      rule: "Host(`games.example.com`)"
      tls: {}
      service: gameshelf
  services:
    gameshelf:
      loadBalancer:
        servers:
          - url: "http://gameshelf:8080"
```

Restrict access through your network or proxy. Forward-auth integrations such as Authelia, Tinyauth, or Authentik can protect the app. Family Controls enforce shared action policies on the server. Optional local nickname/PIN profiles provide personal preferences and server-enforced library/game access. GameShelf does not provide SSO or an internet account service; an authenticated proxy controls who can reach the application. Setup does not replace authentication.

### Local integrations

`GET /api/stats` returns `gameCount`, `fileCount`, `totalSizeBytes`, `coveredGameCount`, and `lastIndexedAt` (UTC RFC 3339). Counts reflect indexed regular files, including folder covers, but exclude uploaded covers. Uploads update cover availability. `lastIndexedAt` is empty until a successful scan. This endpoint does not expose host paths.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No folders in Browse | Add a read-only mapping, recreate the container, and choose its container path. Or use Network. |
| Connection fails | Check protocol, share/export path, credentials, DNS, and firewall access from the container. Review Application Logs. |
| NFS access denied | Check export access, UID/GID, version, and unprivileged-port policy. |
| SFTP key warning | Verify the displayed fingerprint with the server administrator before trusting it. |
| Settings disappear after recreation | Reattach the same data volume and check write permissions. |
| Restored shares are offline | Enter their passwords again and refresh; exports omit passwords. |
| Library offline after restart | Cached entries remain browsable. Reconnect and refresh before downloading. |
| Wrong external port | Change only the host side, for example `8090:8080`; proxy backends still use 8080. |
| Cover not detected | Use a recognized root-level filename above, or choose an image in Edit Cover. |

## Source and licenses

GameShelf uses Go and static browser assets. Docker images include a restricted [rclone](https://rclone.org/) connector for SMB/SFTP/WebDAV/FTP/FTPS and a read-only [libnfs](https://github.com/sahlberg/libnfs) adapter. Third-party versions and notices ship under `/usr/share/licenses/gameshelf-network`.

Building from source requires **Go 1.27.5 or later** (`go build ./cmd/gameshelf`), `connectors/rclone` built as `rclone`, and `native/network-nfs.c` compiled with `libnfs` as `/app/gameshelf-nfs`. Docker builds handle these steps automatically.

## Responsible Use & Distribution
GameShelf is a general-purpose file indexing and download utility. While it is designed to organize and serve locally stored game files, it does not enforce or restrict the type of content being served. As such, it can be used to distribute any files accessible within its configured root directory.

By installing, configuring, or using GameShelf, you accept full legal responsibility for how the software is used and for any content made available through it.

### User Responsibility
- Use GameShelf only with content you own, are licensed to distribute, or are otherwise legally permitted to share
- Comply with all applicable local, national, and international laws, including but not limited to copyright and intellectual property laws
- Do not use GameShelf to knowingly facilitate illegal distribution, piracy, or unauthorized sharing of copyrighted material

### No Liability
The GameShelf project, its contributors, and maintainers:
- Do not provide content
- Do not monitor or control user deployments
- Assume no responsibility or liability for how the software is used or what files are distributed through it

GameShelf is provided “as is”, without warranty of any kind, and is intended for personal, lawful, and responsible use only.

> [!WARNING]
> If you choose to expose GameShelf publicly (for example, via port forwarding, reverse proxies, or tunneling services), you do so entirely at your own risk and are solely responsible for the consequences of that exposure.
