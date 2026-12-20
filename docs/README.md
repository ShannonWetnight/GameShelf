# GameShelf Documentation Index

This directory holds Edge development, architecture, security, UI, and review documentation for GameShelf.

> [!NOTE]
> **Branch boundary:** `docs/**`, `tests/**`, `scripts/**`, and Edge release notes stay on the `edge` branch and are excluded from public `main` promotion by `.github/scripts/promote.py`. Public end-user documentation lives in the root [README.md](../README.md).

## 1. Authoritative contracts and guides

Standing specifications for active development. Source files remain the final authority for exact defaults, token values, and verification commands.

| Document | Scope |
| --- | --- |
| [repository-hygiene.md](repository-hygiene.md) | Standing repository hygiene SOP: directory ownership map, root allowlist, shared-seam test policy, survivor-evidence bar, and path-change checklist. |
| [ui-polish-guide.md](ui-polish-guide.md) | Standing UI standard: layer ownership, semantic tokens, 14-palette theme independence, control/dialog/tooltip contracts, accessibility targets, and reproducible verification. |
| [ui-polish-review-template.md](ui-polish-review-template.md) | Reusable checklist template for recording meaningful UI passes and verification evidence. |
| [permissions-model.md](permissions-model.md) | Standing Family Profiles permission model (roles only), pre-#122 membership group migration invariants, and unified profile-bound Guardian model and guided creation (#123). |
| [network-library-boundaries.md](network-library-boundaries.md) | Required server-side library namespace and link/alias contract for SMB, NFS, SFTP, WebDAV, FTP, and FTPS, including backend confirmation gates, upgrade/restore rules, and fixture verification. |
| [remote-containment.md](remote-containment.md) | Protocol-by-protocol remote containment behavior, focused hardening (`cat` single-file reads, SFTP `skip_links` walk, NFS `nfs_fstat64` handle checks), isolated characterization harness, and remaining race limits. |
| [connector-environments.md](connector-environments.md) | Explicit subprocess environment allowlist for `rclone`, `gameshelf-nfs`, `rclone obscure`, and `ssh-keyscan`, plus remaining OS/destination isolation follow-ups. |

## 2. Decisions and planned feature specs

Recorded design decisions and primary-source research for future releases (not yet implemented).

| Document | Status and scope |
| --- | --- |
| [online-artwork-lookup.md](online-artwork-lookup.md) | Planned for a later release (excluded from the next major release and public demo). Defines opt-in per-game lookup, immutable source-defined request/quota ceilings, local precedence, and secret/SSRF protections. |
| [artwork-provider-research.md](artwork-provider-research.md) | Primary-source documentation review (verified 2026-11-30) of IGDB, RAWG, and SteamGridDB authentication, rate limits, caching, and licensing constraints. |
| [ROADMAP.md](ROADMAP.md) | Project-level roadmap tracking recommended next work, delivered milestones, open network/UI items, and deferred ideas. |

## 3. Codebase walk and module cleanup findings

| Document | Scope |
| --- | --- |
| [codebase-review.md](codebase-review.md) | Evidence-backed code walk of the current Go backend, connectors, native NFS helper, and web frontend using deep-module design principles, with exact `path:line` citations, priorities (`P1`–`P3`), and low-risk follow-up slices. |

Key high-signal takeaways (see [codebase-review.md](codebase-review.md) for full evidence):

- **P3 UI copy/glyph fixes:** Broken `?` close glyph on `#guardian-last-close` (`web/index.html:347`) and hardcoded `"Reset Role?"` title when resetting a default Group (`web/profiles.js:259,266`).
- **P2 dead/test-only production code & shallow wrappers:** Uncalled `prepareLibraryBackup*` / `writeLibraryState` helpers and 4-layer telescoping backup wrappers (`main.go:290-334,859-872,939-952`); always-false `guardianProfilePicker` branch (`profile_guardian.go:23-28`, `profiles.go:675-678`); test-only `autoGuardianProfile` shipped in production (`profile_guardian.go:65-85`).
- **P2 module deepening & frontend seams:** Consolidate 5 duplicate atomic temp-file JSON writers (`access.go`, `main.go`, `network.go`, `restore.go`), remove duplicate request-body buffering in `accessGate`/`accessRequestActions` (`access.go:429-615`), short-circuit the unthrottled `pointermove` DOM scan (`web/tooltips.js:28`), share permission-table rendering (`web/access.js` / `web/profiles.js`), and replace stacked `window.fetch` monkey-patches (`web/access.js:46`, `web/profiles.js:277-282`).
- **P3 maintainability & test leverage:** Clean up duplicate `adult` defaults and ignored clone errors (`profiles.go:111-155`), give `wipe.go` subsystem reset seams instead of mutating 15+ globals directly, and schedule a separate formatting-only pass.

Independent review and integration tracking: [codebase cross-review](codebase-cross-review.md).

Current implementation evidence: [backend cleanup review](backend-cleanup-review.md) and [frontend cleanup review](frontend-cleanup-review.md). Refer to the status table in the codebase review before treating historical findings as outstanding.

## 4. Historical reviews, audits, and asset provenance

Point-in-time records retained as evidence. They do **not** supersede the standing [UI polish guide](ui-polish-guide.md) or current source code.

| Document | Date / Scope |
| --- | --- |
| [ui-polish-audit.md](ui-polish-audit.md) | 2026-11-30 baseline UI audit (13 fixture surfaces, 14 explicit palettes) and first shared-control pass (custom-select focus, accessible descriptions, 44px narrow targets, sticky form footers, mobile permission fields). |
| [ui-library-flow-review.md](ui-library-flow-review.md) | 2026-12-01 live-server review of game details/files, artwork selection/upload/transforms, Playlist flows, nested dialog focus recovery, and narrow-layout scrollbar hiding. |
| [ui-admin-flow-review.md](ui-admin-flow-review.md) | 2026-12-01 live-server review of Library Manager, Sources, Health/history, monitoring, logs, Export/Restore previews, unencrypted profile restore, and destructive confirmations. |
| [ui-polish-settings-regressions.md](ui-polish-settings-regressions.md) | UI review for settings, Library Health centering/intervals, the streamlined Family Controls hub, tooltip help marks, and top-layer log-source checklist. |
| [family-controls-review.md](family-controls-review.md) | UI and backend security review for independent Guardian credentials, current-PIN verification, last-Guardian removal/recovery, custom group permission bundles, and paint-control alignment. |
| [profile-avatar-prompts.json](profile-avatar-prompts.json) & [profile-avatar-prompts-v2.json](profile-avatar-prompts-v2.json) | Generation prompts and asset mapping for the 51 original built-in profile portraits in `web/profile-avatars/`. |
| [images/SETUP-ART.md](../images/SETUP-ART.md) | Provenance and generation prompts for the ten original GameShelf Edition setup background covers (`web/setup-covers.png` and `web/setup-cover-tidebreaker.png`). |

## 5. Testing, verification, and release documentation

Testing infrastructure and release automation live outside `docs/` on `edge`.

| Location | Responsibility |
| --- | --- |
| [.github/RELEASING.md](../.github/RELEASING.md) | Authoritative Edge verification, Docker image publication, selective `main` promotion, post-merge push monitoring, and release-note format. |
| [.github/actions/verify/action.yml](../.github/actions/verify/action.yml) & [scripts/verify-lane.sh](../scripts/verify-lane.sh) | Authoritative CI verification wiring: Go tests, browser pool sweep, protocol fixtures, containment/SMB checks, container restrictions, and Trivy builder/runtime image scans. |
| [scripts/check-promotion.py](../scripts/check-promotion.py) & [.github/scripts/promote.py](../.github/scripts/promote.py) | Local selective-promotion candidate builder and automated draft stable PR generator (copies approved application files only; keeps `docs/`, `tests/`, and `scripts/` on `edge`). |
| [tests/README.md](../tests/README.md) | Test layout, native Go/Node/Python commands, candidate staging overlay, and dated redundancy audit. |
| [tests/smb-write-fixture/README.md](../tests/smb-write-fixture/README.md) | Disposable read/write SMB fixture used to verify that read-only app operations never mutate a writable share. |
| [AGENTS.md](../AGENTS.md) | Repository-level pointers to [ui-polish-guide.md](ui-polish-guide.md) and [repository-hygiene.md](repository-hygiene.md). |

## 6. Edge profile follow-ups

These are planned changes, not current behavior. Resolve authorization before selector cosmetics.

- [#122 Remove groups and simplify permissions](https://github.com/ShannonWetnight/GameShelf/issues/122) — specification in [permissions-model.md](permissions-model.md)
- [#123 Guided profile creation and unified Guardian setup](https://github.com/ShannonWetnight/GameShelf/issues/123) — specification in [permissions-model.md](permissions-model.md)
- [#124 Use the avatar without a duplicate fallback icon](https://github.com/ShannonWetnight/GameShelf/issues/124)
- [#125 Make authorized edit controls readable](https://github.com/ShannonWetnight/GameShelf/issues/125)
- [#126 Investigate cross-profile PIN changes and remove selector editing](https://github.com/ShannonWetnight/GameShelf/issues/126); this takes precedence over #125 on the selector.
- [#127 Open personal preferences from the active avatar](https://github.com/ShannonWetnight/GameShelf/issues/127)

## Project-local agent skills

[Skill sources and scope](skills/sources.md); invocation pointers live in [AGENTS.md](../AGENTS.md). Skills remain Edge-only documentation and do not change runtime or promotion paths.
