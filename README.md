# GameShelf [![GitHub release](https://img.shields.io/github/v/release/shannonwetnight/gameshelf.svg?style=flat-square)](https://github.com/shannonwetnight/gameshelf/releases/latest) [![GHCR](https://img.shields.io/badge/GHCR-gameshelf-blue?logo=github)](https://github.com/users/shannonwetnight/packages/container/package/gameshelf) [![Live Demo](https://img.shields.io/badge/Live%20Demo-gameshelf.shannonwetnight.com-f59e0b?style=flat-square)](https://gameshelf.shannonwetnight.com) [![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

![GameShelf Showcase](images/gameshelf_showcase.gif)

> **AI Workflow Notice**  
> Parts of GameShelf are developed with the assistance of AI tools to accelerate boilerplate generation, UI layout, and documentation drafting. All logic, architecture decisions, and final code have been reviewed and curated by the project maintainers. GameShelf is fully open-source (MIT licensed), and all contributors are welcome.

## Your Games. Your Shelf.

GameShelf turns a DRM-free collection into a fast, read-only game library for your home network. Browse cover art, search and filter across libraries, roll the dice for something to play, and download any game folder—or a multi-game Playlist—as a ZIP. Your original game files stay untouched; display titles, favorites, edited artwork, profiles, and settings live separately in application data.

Designed for a small LAN (typically 1–10 people) with **no mandatory accounts, no game launchers, and no database service**. GameShelf does not supply games or bypass DRM. Security is built in from the ground up: server-enforced access rules, confined read-only library access, encrypted network credentials, PBKDF2-hashed PINs, optional client-certificate identity, and automated vulnerability scanning.

> [!TIP]
> **Live Demo:** Explore GameShelf directly in your browser at **[gameshelf.shannonwetnight.com](https://gameshelf.shannonwetnight.com)** — a browser-local sandbox with sample games. Use sample data only; demo changes stay in your browser.

### Highlights

- **Local & direct network libraries:** Mix up to 16 mounted folders and direct SMB, NFS, SFTP, WebDAV, FTP, or FTPS shares with live connection testing, offline catalog caching, and **Library Health** monitoring.
- **Fast browsing & downloads:** Cover grid and list views, instant search, multi-select library filtering, pinned favorites, animated **Dice Shuffle** with roll options and history, individual file downloads, and multi-game **Playlist** ZIP bundles.
- **Built-in Cover Image Editor:** Upload artwork or pick an image from inside a game folder, then crop, zoom, tilt, rotate, mirror, or stretch per title—without ever writing to your game folders.
- **Optional Family Profiles & Controls:** Zero-login shared shelf by default, or enable personal shelves with up to two **GameShelf Guardians**, starter and custom roles, per-profile library/game limits, 51 original portraits, and server-enforced PIN locks.
- **19 themes:** Including **GameShelf Classic**, **Light**, **Dark**, **System**, **Randomize**, expressive animated themes, and four seasonal themes (**Spring Bloom**, **Summer Solstice**, **Autumn Rain**, and **Winter Frost**).
- **Portable backups & safe recovery:** Selective ZIP export/restore, AES-256-GCM encrypted profile backups, one-click **Revert Settings**, and Guardian-protected **Game Over** wipe.

| First-Time Setup |
| :---: |
| ![First-time setup in GameShelf Classic](images/showcase-setup.png) |

| Family Profiles |
| :---: |
| ![Family Profiles in GameShelf Classic](images/showcase-profiles.png) |

| **[Theme Gallery](#theme-gallery)** | **Dice Shuffle** |
| :---: | :---: |
| [![Preview of all 19 theme options](images/showcase-themes.png)](#theme-gallery) | ![Dice Shuffle featuring Star Wars: Knights of the Old Republic in GameShelf Classic](images/showcase-dice.png) |

## Contents

- [Docker Install](#docker-install)
- [Upgrade from v2.1.x](#upgrade-from-v21x)
- [First-Time Setup](#first-time-setup)
- [Library Locations](#library-locations)
- [Browsing & Downloads](#browsing--downloads)
- [Settings & Defaults](#settings--defaults)
- [Family Controls](#family-controls)
- [Family Profiles](#family-profiles)
- [Library Manager & Health](#library-manager--health)
- [Themes](#themes)
- [Backup & Recovery](#backup--recovery)
- [Deployment & Permissions](#deployment--permissions)
- [Troubleshooting](#troubleshooting)
- [Source & Licenses](#source--licenses)
- [Responsible Use](#responsible-use)

## Docker Install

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

Save as `compose.yaml`, run `docker compose up -d`, and open **http://your-server:8080**. Docker creates the named data volume automatically—no host data folder is required, and direct network libraries do not need the optional game-folder mapping.

Alternatively, with `docker run`:

```bash
docker run -d \
  --name gameshelf \
  --restart unless-stopped \
  --security-opt no-new-privileges:true \
  -p 8080:8080 \
  -v gameshelf-data:/data \
  ghcr.io/shannonwetnight/gameshelf:latest
```

Keep the same `/data` volume across container recreations. To use host storage instead of a named volume, replace `gameshelf-data:/data` with `/your/app-data/gameshelf:/data` and grant write access to UID/GID `10001:10001`. Removing the volume deletes saved application data; recreating only the container does not.

GameShelf listens on **port 8080 inside the container** by default. To use another host port, change the host side of the mapping (for example `8090:8080`). Existing installs can keep a custom internal port with `GAMESHELF_ADDR`: for example, `GAMESHELF_ADDR=:8081` with `8081:8081`. The container side of the mapping must match the configured listener port. No environment variables are required for the default. To compare `latest` and `edge`, use separate container names, host ports, and `/data` volumes—never share a writable data volume between channels.

## Upgrade from v2.1.x

Upgrading from `v2.1.x` to `v2.2.0` preserves your existing `/data` volume:

1. **Keep the same data volume:** Pull and recreate (`docker compose pull && docker compose up -d`) without removing `gameshelf-data` (or your host `/data` bind mount). Libraries, display titles, favorites, uploaded covers, profiles, PINs, and encrypted network credentials carry over automatically.
2. **Automatic migration:** Legacy group-era profiles, multi-role profiles, and older network boundary fields migrate automatically on load and backup restore. Multi-role profiles retain only their first direct role in saved order—review migrated permissions afterward.
3. **Guardian-only defaults with Family Profiles enabled:** **Export Data**, **Restore Data**, and **Wipe GameShelf** enforce Guardian approval by default while Family Profiles are enabled (`Wipe` always requires fresh Guardian approval; `Export` and `Restore` require a Guardian PIN unless explicitly disabled on a role). Turning Family Profiles off warns explicitly before returning those actions to shared-shelf access.
4. **Building from source:** Application Go sources moved from the repository root into `cmd/gameshelf/`. Build with `go build ./cmd/gameshelf` (Docker builds handle this automatically).

## First-Time Setup

The welcome screen appears when no completed setup is saved, waiting for your choices without repeatedly scanning a missing folder.

1. **Your Games:** Choose **Folder** for a mounted container path, **Network** for a NAS/file server, or mix up to 16 locations (one subfolder per game).
2. **Your Shelf:** Choose a theme, a refresh schedule (default **Weekly / 168 hours**), optional **Family Profiles**, and whether to run the quick tour. Select **Continue** to save and open your library.

- **Restoring from backup:** Select **Import Data** on Step 1 to preview and restore a GameShelf backup ZIP directly during setup. Share passwords are never exported—sign in to protected shares again afterward.
- **Skipping setup:** Open the header **settings cog → Set Up Later** to enter an empty shelf and add sources later in **Settings → Library Manager → Library Sources**. Reopen the wizard anytime via **Data and Diagnostics → Finish First-time Setup** until setup is completed.
- **Quick tour:** Highlights core navigation, search, sorting, views, the dice picker, Playlist, and Settings. Replay anytime from **Settings → Appearance → Quick tour**.
- **Pre-seeded mounts:** Supplying a valid `GAMESHELF_ROOT` with its matching mount skips setup while preserving existing saved configuration.

<a id="choosing-library-locations"></a>

## Library Locations

Combine mounted **Folder** paths and direct **Network** shares freely. Manage locations later in **Settings → Library Manager → Library Sources**. Removing a location requires confirmation and removes only GameShelf configuration—never original game files.

### Mounted Folders

Map your host games folder read-only in `compose.yaml`, recreate the container, and select **Folder → Browse → /library → Select**:

```yaml
    volumes:
      - gameshelf-data:/data
      - /mnt/my-games:/library:ro
```

Enter the container path (`/library`), not the host path (`/mnt/my-games`). Browse lists permitted mounts and excludes system and `/data` directories. Host-mounted network shares work the same way.

### Network Shares

Choose **Network**, pick a protocol, enter a location, and supply credentials if needed. **Test Connection** verifies access without saving; **Add Location** tests and adds in one step; **More options** exposes a friendly name and protocol settings.

| Type | Example Location | Authentication & Options |
| --- | --- | --- |
| SMB | `smb://nas.example/games` | SMB 2/3; username/password and optional Windows domain. Guest shares may omit credentials. `\\nas.example\games` and `nas.example/games` also work. |
| NFS | `nfs://nas.example/export/games` | Automatic NFS 4 then NFS 3, or choose a version. Numeric UID/GID default to `10001`. Export must permit this client and identity. |
| SFTP | `sftp://nas.example:22/games` | Password authentication and a pinned SSH host key. Verify the fingerprint before trusting it; changed keys require re-approval. |
| WebDAV | `https://nas.example/webdav/games/` | HTTP or HTTPS with optional username/password (prefer HTTPS). |
| FTP | `ftp://nas.example:21/games/` | Optional username/password; traffic is unencrypted. |
| FTPS | `ftps://nas.example:990/games/` | Implicit TLS with a trusted certificate. Explicit STARTTLS on port 21 is not supported. |

Connections originate from inside the container—no privileged mode, FUSE, or kernel mounts are needed. Kerberos, SSH private keys, and client certificates are not configurable for network connectors. SFTP listings omit symbolic links and special files.

> [!IMPORTANT]
> **Read-Only Access & Confinement**\
> GameShelf's connectors only issue read operations, but they cannot revoke write permissions granted to the account you supply. Use a dedicated read-only account or read-only share on your file server. Passwords are encrypted at rest with a private key in `/data` and are never returned to the browser; leaving the password blank while editing keeps the saved password.
>
> Confine every direct network location on the server using a dedicated share, export, jail, or virtual root rooted at the intended library, and disable links, junctions, reparse points, referrals, and aliases pointing outside it (for example, in Samba set `read only = yes`, `wide links = no`, and `follow symlinks = no`). Remote downloads and cached folder covers are bound to the indexed location and account identity—changing either requires a fresh scan.

### Folder Structure

Each direct child folder becomes one game entry. All files and subfolders inside it are included in ZIP downloads:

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

GameShelf indexes metadata and streams downloads on demand—it never copies your game library into `/data`. Duplicate folder names across sources receive deterministic, collision-safe IDs.

### Offline Libraries

Previously indexed network games stay browsable while a server is unreachable (including across container restarts), retaining titles, favorites, dates, sizes, file lists, uploaded covers, and cached folder art. Downloads and Playlists containing offline games require reconnecting and refreshing.

The disposable catalog snapshot (`network-index.json`, bounded to 64 MiB) and folder cover cache (20 MiB per image, 256 MiB total, 7-day TTL) are excluded from backups; a restored server rebuilds them on its next online scan.

## Browsing & Downloads

- **Home & refresh:** Click the console logo to return to the full grid; click the **GAMESHELF** wordmark to refresh the library.
- **Search, sort & filter:** Search titles instantly (`/` focuses search, `Escape` clears). Open **Sort by** to sort by title or size, filter **Favorites** or **Recently Added**, or choose **All** to reset. Sort changes show a brief confirmation toast.
- **Multi-select Library view:** When two or more libraries are configured, **Sort by → Library** expands inline to list each library with its cached health state and game count. Click libraries to toggle one or more in place without closing the menu; selecting all libraries or clearing selection returns to **All libraries**. Opening the menu uses only cached health state (never probes servers). Profiles only see libraries their assignments allow, and restricted health states omit health labels cleanly.
- **Grid & List views:** Switch between poster grid and list view. Hover for Favorite, Download, Playlist (`+`), and Info controls. In list view, click a thumbnail to open a larger preview (configurable to single-click, double-click, or disabled).
- **Favorites:** Adding is immediate; removing confirms. Favorite stars stay visible by default, and your first favorite offers to pin favorites to the top of every view.
- **Dice Shuffle:** Launches an animated, alternating card-shuffle spotlight matching your animation speed and reduced-motion preference (and respecting **Show game titles**). Spotlight controls let you download, inspect details, or add/remove from Playlist. Below the card, the **pawn** opens **Roll options & history** (**All games**, **Favorites only**, **Recently added**, **Don't repeat rolled games**, and recent roll history), the **dice** rolls again, and the **finish flag** (or `Escape`) returns to the shelf.
- **Downloads & Playlist:** Download a full game folder as a streaming ZIP, or open the info panel's file count to download individual files. Use **+** to queue up to **50 games** into the **Playlist**, review total uncompressed size in the header Playlist dialog, and download a single `gameshelf-playlist.zip` with one folder per game. Playlist selections stay in your browser per profile.
- **Game Details & Reset Metadata:** Edit display titles or covers without modifying original folders. **Reset Metadata** resets any combination of **GameShelf Title**, **Cover Art** (including per-game stretch override), and **Favorite** while preserving the original **Date Added**.

### Cover Image Editor

Open **Add or Edit** beside Cover Art in Game Details to launch the centered **Cover Image Editor** with a live 2:3 preview. From the preview toolbar you can **Upload** a PNG, JPEG, GIF, or WebP or pick an image **From game folder**, then drag to crop, adjust **Zoom** and **Tilt**, or toggle **Stretch** (per-game override), **Mirror**, **Snap** (edge snapping), and **Rotate** (counterclockwise).

Edited covers save as 600×900 PNGs in `/data` and override auto-detected root files (`cover.jpg`, `cover.jpeg`, `cover.png`, `folder.jpg`, `folder.jpeg`, `folder.png`). Non-2:3 covers preserve aspect ratio inside a 2:3 frame with a soft cover-derived backdrop unless global **Stretch covers to fill** or a per-game **Stretch** override is enabled.

## Settings & Defaults

Open **Settings** from the header cog on a shared shelf, or from the active profile avatar menu when Family Profiles are enabled. Switch between **Basic** and **Advanced** with the sliding toggle at the top. **Library Manager** and **Family Controls** appear in **Basic** for Guardians and in **Advanced** by default for other users (customizable via Category, Visibility, and Access rules).

Display preferences save per browser (or per signed-in profile); sources, schedules, logging, health options, and access rules are shared on the server.

| Setting | Default | Location / Notes |
| --- | --- | --- |
| Theme | GameShelf Classic | Appearance; 19 choices including System and Randomize. |
| UI Scale | Dynamic (75–150%) | Advanced Appearance; auto-maps 1080p → 100%, 1440p → 125%, 4K → 150%. Compatible with native browser zoom (including 200%). |
| Animation speed | 1.10× | Advanced Appearance; `0` stops motion, max `3.0×`. |
| Animate loaded game tiles | On | Advanced Appearance; independent of animation speed. |
| Card depth | On | Advanced Appearance; soft shadows and raised edges. |
| Show button hints | On | Appearance; tooltip text stays accessible to screen readers when hidden. |
| Show game titles | Off | Appearance; static title banners below covers. |
| Show placeholder images | On | Appearance; otherwise theme-colored empty covers. |
| Enable Playlist downloads | On | Library View; hides Playlist controls everywhere when off. |
| Show favorites first | Off | Library View; first favorite prompts to enable. |
| Show favorited game stars on top | On | Library View; otherwise stars appear on hover. |
| Show images in list view | On | Library View. |
| Click to expand image in list view | Single-click | Advanced Library View; Single-click, Double-click, or Disabled. |
| List tile opacity | 80% | Advanced Library View; 0–100%. |
| Show game names on hover | On | Advanced Library View; paused when static titles are on. |
| Stretch covers to fill | Off | Advanced Library View; override per game in the Cover Image Editor. |
| Recently Added range | 7 days | Advanced Library View → Configure. |
| Automatic refresh | 168 hours | Library Manager → Refresh Interval (`0` for manual only). |
| Revert Settings | Setup snapshot | Advanced Data and Diagnostics → Review; restores shared setup defaults without erasing data. |

- **Application Logs:** Always visible in Basic settings (configuration is Advanced). Filter by category, copy, or download a snapshot (exports append the export event to the downloaded file). New servers log all categories by default; **Customize logging** toggles individual sources. Kept in memory (10 MB default cap, optional age/size overrides) and cleared on restart.
- **Revert Settings:** Reviews and restores the shared settings snapshot saved at first-time setup (refresh interval, health options, logging, and shared display defaults) without touching libraries, games, covers, Playlists, profiles, PINs, or access rules.
- **Saved data location:** In **Library Manager → Library Sources**, pick a writable subdirectory within the original `/data` mount (copy existing metadata/artwork before restarting; server configuration remains under the original mount).

## Family Controls

Open **Settings → Family Controls → Configure** (or select **GameShelf Controls** in the *Whose shelf?* header when signed out).

The Family Controls hub provides three controls:
1. **Enable family profiles:** Toggle personal shelves on or off. Enabling walks you through creating your first Guardian profile and 4-digit Guardian PIN if none exists yet, and waits until you leave Settings before showing *Whose shelf?*. Turning profiles off confirms first, clears lingering PIN locks and sessions, unchecks profile export by default, and returns Export/Restore/Wipe to shared-shelf access (explicit `Disable` rules still apply; saved profiles and PINs stay preserved if you re-enable later via the Guardian-filtered *Whose shelf?* selector).
2. **Manage Profiles → Manage:** Open **Family Profiles** to add/edit profiles, manage up to two Guardians, set library/game limits, and open **Manage Roles**.
3. **Choose which settings require a PIN → Configure:** Configure shared **Access**, **Category** (Basic/Advanced), and **Show** rules across every profile.

| Access | Behavior |
| --- | --- |
| **Allow** | Available normally. |
| **Require PIN** | Prompts for the user's personal profile PIN (or a Guardian PIN on shared actions). Unlocks only the requested action(s) in that browser. |
| **Guardian PIN** | Administrative lock requiring a Guardian PIN. Enforced by default on Export Data, Restore Data, and Wipe GameShelf while Family Profiles are enabled. |
| **Disable** | Greys out controls and rejects the operation on the server; entering a PIN does not override Disable. |

- **Enforcement & recovery:** The **Show** checkbox is visual-only; combine it with `Require PIN` or `Disable` to restrict access. **Settings menu** and **Advanced settings tab** cannot be hidden or disabled, preserving owner recovery. Reset and restore operations check permissions for every setting/metadata category they touch.
- **PIN remembrance & invalidation:** Optionally enable **Remember me** (1–60 minutes, default 5). Without it, a PIN authorizes one action; an open Settings/config dialog keeps a scoped lease until closed or 30 minutes pass. Changing a PIN or saving permission changes invalidates active unlocks/sessions across every browser.
- **PIN storage & rate limits:** PINs are salted and hashed with **PBKDF2-HMAC-SHA256 (600,000 iterations)** per [OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and stored privately in `.family-pin.json` under `/data` (never logged or exported). Guardian attempts are rate-limited to 6/minute per client and 30/minute server-wide; unlock cookies are `HttpOnly`, `SameSite=Strict`, and `Secure` on direct HTTPS. Corrupt private security records fail closed.
- **Offline owner recovery:** If a Guardian PIN is forgotten, stop the container, back up `/data`, remove `.family-pin.json` and the `access` field in `server-settings.json`, and restart.

> [!NOTE]
> Use **HTTPS** when entering PINs or share credentials, and place authentication in front of GameShelf if exposed beyond a trusted household LAN. Four-digit PINs are household controls, not internet account authentication.

## Family Profiles

Profiles are completely optional. When enabled, **Whose shelf?** displays up to six square profile cards per row over an ambient onboarding background (or blurred library when switching profiles).

### Profile Setup

- **3-step Add Profile walkthrough:** Pick a nickname (with theme-aware nickname dice suggestions), live-preview a personal theme, and choose an optional photo; pick a **Role**; and set an optional 4-digit **PIN** (Guardians always require a Guardian PIN; ordinary profiles with administrative permissions require an explicit confirmation to save without a personal PIN).
- **Portraits:** Choose from **50 original built-in GameShelf portraits** (including 25 playful kid-friendly designs) plus an exclusive **GameShelf Guardian** portrait, or upload a PNG/JPEG/WebP up to 8 MB with drag, zoom, and tilt cropping (re-encoded to metadata-stripped 256×256 images). Profiles without a photo display a neutral user silhouette.
- **Personal shelves & server-enforced access:** Each profile keeps its own favorites, theme/display preferences, and browser Playlist. In **Edit Profile**, assign **All Libraries** or specific libraries and individual games—enforced server-side across catalogs, stats, covers, files, and ZIP downloads. Guardians can also toggle **Hide Profile**, **Require PIN Change at Next Sign-In**, and **Show GameShelf Tour on Next Sign-In**.
- **Active profile menu & My Profile:** Click the active profile avatar in the toolbar for **My Profile** (self-service nickname, photo, theme, and current-PIN-verified PIN changes), **Settings**, **Switch Profile**, and **Sign Out**. Profile sessions last 8 hours (rate-limited to 10/min per client, 120/min server-wide) and invalidate on profile/role edits. Profile events are recorded in Application Logs (never logging PINs or passphrases).

### Roles & Guardians

- **One direct role per profile:** Built-in roles are **Guardian** (gold), **Adult** (blue — personal preferences including Advanced display settings, with Guardian approval on shared administration, Export, Restore, and Wipe), and **Child** (green — browse and download only). Use **Manage Roles** to customize starter roles (with **Reset to Defaults**) or build reusable custom roles with custom colors. Global Family Controls policies apply across every role.
- **Up to two Guardians:** Create a second Guardian during initial setup or later via **Add Profile** or **Promote to Guardian**. Each Guardian occupies an independent PIN slot (PIN values may match; changing a Guardian PIN requires that Guardian's current PIN). When two Guardians exist, multi-Guardian PIN prompts let you select which Guardian is authorizing; while a Guardian is signed in, only their own PIN approves protected actions. Removing a Guardian reassigns or deletes its linked profile; removing the last Guardian offers **Create Replacement Guardian** or turns Family Profiles off while preserving libraries and other profiles.
- **Legacy migration:** Older standalone Guardian PINs appear under **Standalone Guardian PINs** in Profile Manager for one-click linking or completion. Group-era and multi-role profiles migrate automatically on load or restore to a single direct role (retaining the first direct role in saved order) and per-profile library limits.

### Profile Backups

When profiles exist, **Export Data** includes **Family profiles, roles, and personal shelves** (nicknames, photos, roles, assignments, favorites, preferences, and salted personal PIN verifiers—never Guardian PIN verifiers or passphrases).

- When Family Profiles are enabled or any profile has a PIN, profile exports require a **Backup Passphrase** (8+ characters with uppercase, lowercase, number, and symbol, assisted by live requirement checks and inline Generate/Copy/Show controls) encrypting the profile document with **AES-256-GCM** (PBKDF2-HMAC-SHA256, 600,000 iterations).
- Only when Family Profiles are disabled and no saved profile has a PIN can you explicitly acknowledge **Export profiles without a passphrase**.
- Store the passphrase separately—GameShelf cannot recover it. On a fresh server, restored profiles remain disabled until you create a new Guardian PIN and explicitly enable them. Restore **Server settings** alongside profiles to preserve network source IDs and library assignments.

## Library Manager & Health

Open **Settings → Library Manager → Configure** to manage **Library Sources**, **Refresh Interval**, and **Library Health** from one hub. Manual library refreshes enforce a **10-second server-wide quiet period** and reject overlapping scans (`HTTP 429` with `Retry-After`) while cached browsing continues normally.

Open **Library Health → View Status** to inspect each source's last check, last successful check, game count, and status indicator:

- **Green — Healthy:** Location is readable.
- **Yellow — Degraded:** Failed one or two checks after a prior success, or not yet checked.
- **Red — Critical:** Unreadable with no prior success, or three consecutive failures.

Click the **Refresh library health** icon beside the heading to probe configured sources without altering files or rebuilding the catalog. Configure automatic background checks under **Monitoring options → Configure** (default **300 seconds**; `0` or blank disables automatic checks). The newest **500 events** persist in `library-health.json`, open at the latest entry under **Recent checks → View Logs**, and can be exported/restored independently.

## Themes

GameShelf includes **19 theme choices** (17 explicit palettes plus **System** and **Randomize**). All motion and seasonal effects respect animation speed (set `0` to pause) and your device's reduced-motion preference.

| Theme | Appearance & Effects |
| --- | --- |
| **System** | Follows your device's Light or Dark preference with standard GameShelf branding. |
| **Randomize** | Picks one theme on each visit and keeps it stable for the session. |
| **GameShelf Classic, Light, Dark** | Clean, high-contrast signature palettes in classic navy, bright light, and deep dark. |
| **Retro Arcade** | Purple arcade cabinet palette, warm aged-yellow accents, and pointer-lit dazzling stars. |
| **Neon Mirage** | Cyan/pink synthwave glow, perspective grid, and subtle CRT motion. |
| **Cartridge Gray** | Classic gray console surfaces with crisp red accents. |
| **Deep Space** | Randomized nebulae, drifting starfields, and subtle starry cover overlays. |
| **Ion Grid** | Teal sci-fi panels with scanning light sweeps. |
| **Rose Quartz** | Pearl-and-pink palette with pointer-following twinkling glitter. |
| **Midnight** | Pitch-black surfaces with a soft pointer flashlight illuminating covers. |
| **Lattice** | Emerald-and-ivory geometric grid with moving threads of light. |
| **Rain & Midnight Storm** | Cool or stormy rainfall that parts around the pointer, splashes along the bottom, and falls inside hovered covers. |
| **Autumn Rain** | Warm fall palette with gentle rain and drifting autumn leaves. |
| **Spring Bloom** | Deep botanical green and blush tones with drifting blossom petals and soft hover highlights. |
| **Summer Solstice** | Twilight plum and golden sunset tones with gently pulsing fireflies and warm hover glow. |
| **Winter Frost** | Midnight-ice palette with falling snow, layered snow hills and evergreens, frosted hover cracks, twinkling header lights, festive gift-wrapped/gingerbread cards, a lit Christmas tree with presents, and an occasional Santa sleigh and reindeer flyby dropping gifts. |

### Theme Gallery

Every theme option is shown below. **System** follows your device's Light or Dark preference; **Randomize** chooses a palette for the session. Their screenshots show example results. Select a screenshot to see it at full size.

| GameShelf Classic | Light |
| :---: | :---: |
| [![GameShelf Classic](images/themes/classic.webp)](images/themes/classic.webp) | [![Light](images/themes/light.webp)](images/themes/light.webp) |

| Dark | Retro Arcade |
| :---: | :---: |
| [![Dark](images/themes/dark.webp)](images/themes/dark.webp) | [![Retro Arcade](images/themes/retro.webp)](images/themes/retro.webp) |

| Neon Mirage | Cartridge Gray |
| :---: | :---: |
| [![Neon Mirage](images/themes/neon.webp)](images/themes/neon.webp) | [![Cartridge Gray](images/themes/cartridge.webp)](images/themes/cartridge.webp) |

| Deep Space | Ion Grid |
| :---: | :---: |
| [![Deep Space](images/themes/cosmos.webp)](images/themes/cosmos.webp) | [![Ion Grid](images/themes/ion.webp)](images/themes/ion.webp) |

| Rose Quartz | Midnight |
| :---: | :---: |
| [![Rose Quartz](images/themes/rose.webp)](images/themes/rose.webp) | [![Midnight](images/themes/midnight.webp)](images/themes/midnight.webp) |

| Lattice | Rain |
| :---: | :---: |
| [![Lattice](images/themes/lattice.webp)](images/themes/lattice.webp) | [![Rain](images/themes/rain.webp)](images/themes/rain.webp) |

| Midnight Storm | Autumn Rain |
| :---: | :---: |
| [![Midnight Storm](images/themes/storm.webp)](images/themes/storm.webp) | [![Autumn Rain](images/themes/autumn.webp)](images/themes/autumn.webp) |

| Spring Bloom | Summer Solstice |
| :---: | :---: |
| [![Spring Bloom](images/themes/spring.webp)](images/themes/spring.webp) | [![Summer Solstice](images/themes/summer.webp)](images/themes/summer.webp) |

| Winter Frost | System (Light Example) |
| :---: | :---: |
| [![Winter Frost](images/themes/winter.webp)](images/themes/winter.webp) | [![System (Light Example)](images/themes/system.webp)](images/themes/system.webp) |

| Randomize (Example Selection) | Choose Your Look |
| :---: | :---: |
| [![Randomize (Example Selection)](images/themes/random.webp)](images/themes/random.webp) | All 19 options are available in **Settings → Appearance → Theme**. |

## Backup & Recovery

Open **Settings → Data and Diagnostics → Export Data** to back up any combination of saved library metadata, server settings, recent logs, library health history, uploaded/available covers, and family profiles. These are **application data backups**, not backups of your original game installers.

**Share passwords, the encryption key, Guardian PIN secrets, and backup passphrases are never exported.** Treat backup ZIPs as private because they contain source URLs, usernames, and optional logs.

To restore onto a fresh container:
1. Start GameShelf with persistent `/data` storage and select **Import Data** on Step 1 of setup (or **Restore Data** in Settings on an existing server).
2. Preview the archive, select what to restore, and enter the Backup Passphrase if restoring encrypted profiles.
3. Re-enter passwords for protected network shares under **Settings → Library Manager → Library Sources**, save, and refresh to rebuild the network catalog.

For a full server migration **including encrypted share passwords and Guardian PINs**, stop GameShelf and securely copy the entire `/data` volume (including hidden files).

### Game Over

**Advanced Settings → Data and Diagnostics → Game Over → Wipe** permanently erases all GameShelf settings, credentials, Guardian PINs, profiles, roles, favorites, edited covers, cached catalogs, and logs—returning the container to first-time setup while leaving original game folders untouched.

While Family Profiles are enabled, Wipe requires **fresh Guardian approval** (remembered unlocks cannot authorize entry), presents an inline **Export Data** backup reminder, and requires typing **Game Over** to confirm.

## Deployment & Permissions

The container runs as unprivileged UID/GID **`10001:10001`**. Keep game mounts `:ro` and retain `no-new-privileges:true`. For maximum container hardening, you can also add:

```yaml
    read_only: true
    cap_drop:
      - ALL
```

`/data` must remain writable. To match a host folder's ownership, use Compose `user: "1000:1000"` or `group_add: ["2000"]` (GameShelf does not use `PUID`/`PGID`).

| Environment Variable | Default | Purpose |
| --- | --- | --- |
| `GAMESHELF_ROOT` | Unset | Initial mapped library folder; optional when using interactive setup. |
| `GAMESHELF_ADDR` | `:8080` | Server listen address; set to `:8081` to preserve an existing `8081:8081` port mapping. |
| `GAMESHELF_IDENTITY_DIR` | Unset | Enables mTLS client-certificate HTTPS (`owner`/`member` access) from this read-only directory. |
| `GAMESHELF_DATA_DIR` | `/data` | Writable application-data mount. |

Legacy `GAMESHELF_REFRESH_INTERVAL` is read only as an initial compatibility default. Request headers time out after 10 seconds (1 MiB max), and idle keep-alive connections close after 2 minutes without capping streaming ZIP downloads or large backup uploads.

### Client Certificates (mTLS)

Mount a read-only directory at `GAMESHELF_IDENTITY_DIR` (for example `./identity:/identity:ro`) containing:
- `server.crt` and `server.key` (readable by container UID/GID, trusted by client devices)
- `enrollments` — one line per client certificate (`owner <sha256>` or `member <sha256>`), starting with at least one `owner`:

```sh
openssl x509 -in owner.crt -outform DER -out owner.der &&
  openssl dgst -sha256 -r owner.der | awk '{print "owner", $1}'
```

GameShelf serves HTTPS on port `8080` and requires an enrolled client certificate. Owners manage setup and administration; members browse and download under Family Controls/profile rules. Edit `enrollments` and restart to add, rotate, or revoke access. Connect directly or through a TCP/TLS passthrough proxy.

### Reverse Proxy & Integrations

Behind a reverse proxy on a shared Docker network, forward to **`http://gameshelf:8080`** regardless of the published host port. Minimal Traefik example:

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

Use an authenticated proxy (such as Authelia, Authentik, or Tinyauth) if accessing GameShelf outside your trusted LAN.

**Stats API:** `GET /api/stats` returns `gameCount`, `fileCount`, `totalSizeBytes`, `coveredGameCount`, and `lastIndexedAt` (UTC RFC 3339) without exposing host paths.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| No folders in Browse | Add a `:ro` volume mapping, recreate the container, and select its container path—or use **Network**. |
| Network connection fails | Verify protocol, share/export path, credentials, DNS, and firewall reachability from inside the container; check **Application Logs**. |
| NFS access denied | Check export allowlist, UID/GID (`10001`), NFS version, and unprivileged-port policy. |
| SFTP key warning | Confirm the displayed SSH fingerprint with your server administrator before trusting it. |
| Settings disappear after recreate | Reattach the same `/data` volume and check write permissions for UID/GID `10001`. |
| Restored shares appear offline | Re-enter share passwords in **Library Sources**, save, and refresh (exports omit passwords). |
| Library offline after restart | Cached titles stay browsable; reconnect the share and refresh before downloading. |
| Wrong external port | Change only the left side of `ports:` (e.g. `8090:8080`); proxy backends still target `8080`. |
| Cover not auto-detected | Place `cover.{png,jpg,jpeg}` or `folder.{png,jpg,jpeg}` at the game folder root, or pick any image via **Edit Cover → From game folder**. |

## Source & Licenses

GameShelf is built with Go and static browser assets. Docker images bundle a restricted [rclone](https://rclone.org/) connector (SMB/SFTP/WebDAV/FTP/FTPS) and a read-only [libnfs](https://github.com/sahlberg/libnfs) adapter, with third-party notices shipped under `/usr/share/licenses/gameshelf-network`.

Building from source requires **Go 1.27.5 or later** (`go build ./cmd/gameshelf`), `connectors/rclone` built as `rclone`, and `native/network-nfs.c` compiled with `libnfs` as `/app/gameshelf-nfs`. Docker builds handle all stages automatically.

## Responsible Use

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
