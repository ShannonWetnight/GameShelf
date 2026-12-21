## Added

- One-time "What's new" release-notes popup on first launch after upgrading to a newer version, displaying the pinned release's official notes in the active theme and UI scale.
- Seasonal themes: Winter Frost (falling snowflakes, rolling snow hills, twinkling Christmas trees, header lights, and frosted hover edges), Spring Bloom, and Summer Solstice alongside Autumn Rain.
- Optional owner and member certificates protect the shelf, with host-controlled enrollment before first setup.

- Personal versus Guardian PIN approvals, editable Guardian nicknames, and confirmed Guardian-to-role migration with a safe last-Guardian choice.
- Profile options, single/multiple role selection, role defaults reset, joined dropdown outlines, saved-PIN controls, and unfinished-setup attention cues.

- Two Guardian PINs with unique profile links and approvals bound to the signed-in Guardian.
- Three built-in roles, additive grants with administrative warnings, personal profile editing, hidden profiles, required PIN changes, and Profile audit activity.
- Fifty regular portraits, including twenty-five playful additions, plus an exclusive Guardian knight; matching cover/photo zoom and tilt tools.
- Optional backup passphrases with explicit unencrypted-export consent, complete Game Over backup access, and one approval across both Wipe confirmations.
- Staged setup libraries, persistent completion state, highlighted unfinished setup, compact source/health/PIN dialogs, aligned checkboxes, and cleaner category borders.

- Optional family nickname/PIN profiles during setup and in Family Controls, with personal favorites and preferences, starter/custom roles, and per-profile library/game assignments.
- Protected profile backups include roles, assignments, preferences, favorites, and salted PIN verifiers under a separate backup passphrase.
- Dynamic resolution scaling defaults to 100% for 1080p, 125% for 1440p, 150% for 4K, and 100% when detection is unavailable.

## Changes

- Sort by removes the redundant on-page sort/showing heading, shows toast feedback on sort changes, unifies Sort by and Library dropdown padding, omits restricted health text, and supports multi-selecting libraries without closing the menu.
- Improved high-refresh framerate and scrolling performance across Winter, Cosmos, and Rain themes by replacing whole-body `:has()` selectors with synced body classes, caching static Winter terrain layers, removing unused Winter pointer-layout work and extra card compositing overhead, and throttling high-refresh background canvases.
- Settings moves into the profile menu when Family Profiles is enabled, and Library sources expand inline within Sort by.
- Game cards and profile tiles use softer hover and selection outlines.
- Winter has smoother Santa movement, wider festive bows, subtle frost cracks, and gifts that settle into snow.
- Whose shelf? shows the ambient onboarding game-card background when no profile is signed in, keeping Switch Profile over the blurred library once signed in.
- Whose shelf? puts GameShelf Controls beside the heading and gives profile photos the same subtle hover response as the photo chooser. The chooser now keeps its Save icon in place as you browse.
- Profile name suggestions include more choices for each theme, including Winter Frost, Spring Bloom and Summer Solstice. Custom role names use their chosen color.
- Library Health puts refresh beside the heading and opens Recent checks at the latest entry. Individual game files have consistently aligned download icons.
- Dice rolls keep rounded corners through the shuffle and use a dice icon to roll again. The close button returns to the library.
- Adult defaults allow Advanced display preferences without weakening protected actions; existing households can adopt them by explicitly resetting the Adult role.

- Standard browser zoom works alongside UI Scale without increasing automatic scaling a second time.
- Add Profile keeps theme selection beside name generation in a stable three-step walkthrough, with functional photo editing, clickable completed steps, and standard navigation buttons.
- Profile Manager unifies Guardian creation, promotion, PIN changes, and removal while preserving existing standalone PINs.
- Family Profiles use direct roles and individual library limits; existing group permissions and access migrate automatically.
- Clicking the active profile avatar opens a compact menu for Personal Preferences, Switch Profile, and Sign Out. Preferences retain nickname, photo, theme, and current-PIN-verified PIN changes.
- Guardian PIN values may match. Changing a Guardian PIN requires that selected Guardian's current PIN; shared approvals with matching values do not impersonate either Guardian.
- Custom roles share Access, Category, and Show controls; shared Family Controls and individual content limits still apply.
- Guardian removal can delete its named linked profile. Removing the last Guardian confirms deactivation, restores home defaults, and preserves libraries and other profiles. Disabling Family Profiles restores shared-shelf access.
- Profile navigation uses themed icon actions and active-profile photos, with a default-icon fallback. Color pickers use borderless themed paint icons; assignment cards and scrolling permission headers have corrected geometry.

- Family Controls has an animated profile toggle and focused profile-management and PIN-requirement submenus.
- Application log sources use a checkbox dropdown with Clear filters shown only after changes.

- Shared settings and dialogs provide larger touch targets and keep long-form actions visible across themes.
- Permission editors use readable mobile field labels and lighter category grouping without changing access rules.
- Network setup keeps its required boundary confirmation while placing the detailed explanation in an expandable section.

- Setup forms center within the screen; Guardian creation explains its purpose and offers a second PIN after the first, with no premature selector or interrupted profile draft.
- Joined dropdown outlines, animated expansion carets, text-only settings help, tighter checkbox click regions, and compact backup wording improve consistency across themes.
- New encrypted profile exports require an 8-character Backup Passphrase with uppercase, lowercase, a number, and a symbol; live checks and inline Show/Hide assist entry while legacy archives remain restorable.
- Opening or closing a new profile inherits the current theme without a redundant full-screen redraw.

- Settings descriptions move into themed hover hints with compact, aligned rows.
- UI Scale commits on release with a soft transition; manual control is available when dynamic scaling is disabled.
- PIN creation and remembrance settings have their own submenu; the unlock prompt is reduced to PIN Required.
- Cover editing has a narrower dialog, centered truncated title, and sliders bounded to the preview.
- Health icons align with text, and their meanings appear in three short rows. Saved passwords use generic placeholder dots.
- Dropdown highlights fill their last row and closing parent corners remain rounded.

## Fixed

- Fixed mobile grid, list, and dice-roll layouts by restoring symmetric horizontal margins, visible touch favorite stars, aligned card actions, tighter list cards, a desktop-matching spotlight layout that stays clear of the header on short screens, and fixed-height mobile backgrounds that do not shift during scroll.
- Restored `GAMESHELF_ADDR` so upgrades preserve custom listener addresses and existing container port mappings.

- Turning off Family Profiles now clears lingering PIN locks and sessions across shared-shelf settings, excludes saved profiles from shared-shelf exports with a clear disable warning, uses the Guardian shield icon next to Guardian-protected settings, and uses a Guardian PIN Required selector for out-of-band Guardian approvals and re-enablement (skipping selection when a Guardian is already signed in).
- Export Data keeps its scroll area and footer cleanly contained at 125%+ UI scaling, removes copy-button icon crossover and shaded icon hovers, and prevents tooltips behind stacked modals from leaking through.
- Manage Roles stays centered without shifting section borders on hover, and Guardian removal respects custom role colors.
- Header menus close when another menu opens or an unrelated button is clicked, while keeping page scrolling available.
- Revert Settings no longer prompts for a profile PIN while Family Profiles are off. Turning profiles back on waits until you leave settings to show Whose shelf?
- Dice results respect Show game titles. Profile edit, delete and role choices now indicate when they are clickable.
- Dice roll replaces the static card backdrop with a smooth, alternating card-shuffle animation centered cleanly across desktop and mobile viewports.
- Header controls, profile selection, and Add Profile navigation stay reachable when browser zoom and manual UI Scale are combined, including short windows and inline validation.

- Large libraries defer offscreen cover requests and avoid repeated animation scans during Grid/List switches; missing artwork uses the placeholder directly.

- Invalid Recently Added and Refresh Interval entries keep focus on the visible field, announce the error, and recover cleanly after correction or cancelled approval.

- Mobile list actions, Playlist and favorite state, keyboard focus, settings validation, and interrupted setup recovery remain consistent after edits and navigation.
- Role labels retain readable contrast with custom colors, and profile/role editors preserve drafts and clear validation feedback.
- Profile Manager restores photo-led square tiles and high-contrast edit/delete corner actions across desktop and narrow layouts, removing redundant card frames and bottom footers.
- Settings keeps its compact Basic/Advanced selector, explanatory help appears only over setting text without question-mark icons, and input focus rings remain inside visible bounds.
- Themed checkboxes avoid fractional-scale edge artifacts while preserving keyboard focus, mixed selection, and native forced-colors rendering.
- PIN-authenticated profiles can open a personal PIN-protected Settings shell without a second challenge; saved Advanced views no longer trigger unrelated approval on entry. Separate protected actions and Guardian requirements remain enforced.
- Active profile photos replace the generic icon cleanly, recover to one fallback on failure, and share calibrated G2 squircle corners (`20%` squircle / `12%` fallback) across all profile surfaces, including the Add Profile tile.
- Guardian removal uses the correct close icon, and group resets identify the correct operation.
- Protected browser requests retain their headers and body when retried after PIN approval.

- Profile backups exported without a passphrase can be submitted for restore with the passphrase field left blank.
- Health history and application logs no longer expose stale exports during reload or after a failed load; dismissed history requests cannot overwrite a newer result. Health recovery clears its error and labels cached status when unavailable.
- The restore file input stays clipped at narrow widths, with visible keyboard focus on its file picker.
- Library Health uses a recognizable refresh icon and accepts blank or zero intervals to disable automatic checks.
- Health dialogs open centered, settings help retains accessible descriptions, and menu-trigger hints stay hidden while their menus are open.
- The Game Over section keeps its rounded corner beside the legend.

- Keyboard dropdown selections return focus to their originating control.
- Settings help remains available to assistive technology when visual hints are disabled, and Configure buttons identify their setting.

- Opening protected Settings in its saved Advanced view no longer causes repeated PIN prompts. Open menus retain approval for their saves while separate action restrictions remain enforced.
- Restore file-picker feedback applies only to Choose File, without an extra tooltip.
- Family Controls center columns and dropdown text, order Library Manager first in its section, and report missing-PIN policy errors in notification banners.

## Security

- Require explicit Guardian selection on multi-Guardian PIN prompts across GameShelf (including Whose shelf? Family Controls), enforce canonical Guardian-only management of administrative and infrastructure settings across roles and Settings overviews, and prevent personal PIN unlocks from falling back to Guardian credentials.
- Preserve server-owned setup status and global preferences against non-Guardian `PUT /api/server-settings` requests, and require Guardian approval for `POST /api/setup` when a Guardian PIN is configured.
- Enforce `covers` authorization on `GET /api/cover-source/`, enforce rate limiting and explicit body caps on profile login/edit payloads, and clear active profile edit sessions on profile restore.
- Updated the runtime and network connector dependencies to address published security advisories.
- Personal profile editing requires the active profile's session and PIN approval; switching profiles revokes edit access, and Whose shelf? only selects profiles.
- Isolated six-protocol tests now distinguish server-enforced boundaries from deliberately uncontained sources.
- Remote downloads and cached folder artwork are bound to the indexed location and account so source edits cannot reuse an earlier read allowlist or another account's cached cover.

- Profile restrictions are enforced on catalogs, statistics, cover/file routes, and single/bulk ZIP downloads.
- Profile/role changes revoke sessions; switching profiles clears Guardian unlocks. Login is rate limited, and private records fail closed when unreadable.
- AES-256-GCM profile exports use a separately derived passphrase key. Restore validates the authenticated document before replacement and never imports Guardian PIN authority.
