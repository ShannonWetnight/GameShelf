# Edge testing and release preparation

## Required promotion workflow

Always move Edge changes to Main through the selective promotion job described
below. Do not merge `edge` directly into `main` or replace Main with Edge's tree.
Review the generated release PR's file list and require Main's `public-files`
check before merging.

The selective source regression checks local documentation paths and Markdown
heading links on Edge and in the projected Main tree. It also compares promoted
public and application images byte-for-byte with Edge. Keep README images and
links self-contained in the public tree; internal guides remain on Edge. These
checks do not contact external websites or guarantee their continued availability.

## Verification and promotion

For an explicitly authorized reissue of an existing stable version, set
`reissue_version` along with `promote_version`. This preserves Main's existing
version notes for review and updates while using the same selective file rules.
The default still rejects an existing version. This option only creates a draft
PR: it never removes tags, releases, downloads, or images and never publishes.
Verify the corrected Main source before separately replacing any public release.

Refresh README panels and all theme screenshots with
`node scripts/capture-showcase.cjs --readme-stills`. Run the same script without
that flag to also regenerate the animated walkthrough. Both use a disposable
demo catalog by default. Keep setup, profiles, and dice in GameShelf Classic;
theme previews must show a populated shelf. Single-game scenes use Star Wars,
preferring KOTOR or classic Battlefront. Verify the gallery links, image
preservation, and public placeholder parity with `tests/test_promotion.py`.

This branch owns the backend tests, frontend tests, Docker smoke checks, scan scripts, fixtures, and test package generation. Keep these files on Edge. Keep promotion selective; never merge this entire branch into main. Run **Edge tests and Docker image** from Edge with `promote_version` set to the planned stable version and **publish** unchecked. This does not tag or publish Edge with that version. After verification, the promotion job starts from main, copies only approved application paths, Docker Compose, `README.md`, and `LICENSE`, creates draft stable notes from main's template, and opens a draft release PR. Complete those notes on the PR branch before merging. Main's release automation, workflows, and existing release notes remain unchanged. Tests, fixtures, Edge notes, `docs/` (including `docs/ROADMAP.md`), `AGENTS.md`, `.dockerignore`, and top-level `scripts/` are excluded. Application-file deletions are preserved. Promotion also removes legacy root `*.go` files and legacy `ROADMAP.md` from main; the roadmap remains on Edge at `docs/ROADMAP.md` and the public README is self-contained.

Run **Edge tests and Docker image** from `edge`. Leave **publish** unchecked for a fresh downloadable verification artifact. Checking **publish** reuses the successful automatic Edge push verification for the exact selected commit; it does not rebuild or repeat the tests. If that verification is still running, publication waits for it. A missing, failed, expired, mismatched, or superseded verification stops publication. Rerun the matching push verification if its package has expired. Standalone manual builds and pull-request packages cannot be published through this path. A successful publication updates the versioned Docker image and `:edge` for Portainer, without a Git tag or GitHub Release. Its summary links to the original verification bundle. Update `.github/release-notes/edge.md` with brief notes for the test package and Action summary.

Verification builds the runtime and matching builder once, then runs two independent check lanes at a time. Every lane must pass, including both image scans and the SMB, container-restriction, network, and containment checks. Browser suites are discovered automatically; real-time probes reuse one Chrome process with a fresh browser context for each probe, while virtual-time probes retain their original standalone timing. The verification artifact includes per-lane logs and `verification-timings.json`.

Docker layers and Go dependencies/compiler outputs are restored across runs. Only successful pushes to `edge` save caches; PR and manual runs can restore them but do not publish cache entries. Base images are still pulled, package layers refresh daily, and vulnerability scans remain uncached security gates. Superseded PR checks cancel automatically. Publication requests remain serialized separately from verification and recheck the current Edge commit before advancing `:edge`.

Before downloading a retained package, publication checks the repository, workflow, push event, branch, source SHA, run attempt, successful conclusion, and retention status. It verifies GitHub's ZIP digest, the complete file checksum manifest, package provenance and source metadata, and the loaded Docker image ID. It never substitutes a PR build or an older successful run after a failed verification.

Before pushing, publication scans that same loaded runtime against the current vulnerability database. A retained package cannot carry an old vulnerability decision forward: new HIGH/CRITICAL findings and scanner failures block all pushes. Both original image scans remain required at verification time; the publication scan is retained separately in the publication run's artifacts.

The optional `source_sha`, `stable_version`, and `request_id` inputs are used by main's stable release Action. Leave them blank for development builds. Main requests verification of an exact main commit. The harness checks out that commit separately, overlays Edge's tests into a temporary copy, and runs application tests, Docker smoke tests, and vulnerability scans there. Test reports stay in Edge artifacts. A stable package contains the verified image and an archive of the pristine main checkout, with no test overlay or reports.

The main release Action downloads the package from that exact successful Edge run, verifies its source SHA and image ID, publishes the Docker image to GHCR, and creates a stable source release. The GitHub Release attaches the verified Linux amd64 Docker archive, the source archive, and their SHA256SUMS.txt alongside GitHub's automatic source downloads. The full verification package, including metadata and Compose, stays in Actions. These release attachments do not create files on main. Edge test packages retain their downloadable bundles in Actions artifacts (14-day retention); Edge Docker images remain in GHCR. Edge never publishes a stable request. Unfinished notes, failing tests, scan errors, and HIGH/CRITICAL findings stop the process.

Install this Edge change before the main cleanup. Main retains only a launcher for Edge testing and stable publication tooling. Its file check prevents a broad merge from bringing this harness into the public source tree. Keep release helpers compatible across branches when maintaining the process.


Main keeps its maintainer guide in `.github/RELEASING.md` and stable helpers in `.github/scripts/`. The general-user README on main contains no release procedure. Do not promote top-level `docs/` or `scripts/` into main. Main's `public-files` check validates the complete candidate tree before a release; require that check in main's branch rules to block merges as well.

Install the main folder cleanup before this Edge path update. Promotion requires the repository setting that allows GitHub Actions to create pull requests. It explicitly dispatches a `check_only` run of main's release workflow on the draft branch to avoid relying on PR-event triggering or approval for an automation-created PR. That run validates files and skips publication. Promotion opens a draft; it never merges it or publishes a stable release.


## Monitor integration through the Edge push

Passing PR checks is the pre-merge gate. After merging or pushing to `edge`, also
monitor the Actions runs whose head SHA equals that exact pushed commit and whose
event is `push`. PR monitoring does not cover these separate runs. Keep the
integration task open until both Edge verification and selective source regression
finish successfully; inspect failed-job logs and address failures before handoff.
Report PR checks and post-merge push verification separately. Publication remains
a separate explicit action.

## Release-note format

The generator adds the standard GameShelf cover image, a versioned Changes heading (the Edge Docker image tag for Edge), and blank-line spacing. Keep this header out of the maintained notes files; their sections become level-three headings in the published body.

Use only `Changes`, `Fixed`, `Added`, `Other`, and `Security` as level-two headings. Omit empty sections and keep bullets to one short sentence where practical. Describe the user-visible result; group related changes. Put patched security issues under `Security`, naming a CVE only when verified. Keep any essential upgrade action to a brief bullet in the relevant section.

Do not append installation instructions, limitations, commit lists, source SHAs, container references, image digests, or build details to the public notes. Installation belongs in README; source and image identity belong in `release.json` and the Action summary. Complete the draft version notes on the main PR branch for each stable release, and update `.github/release-notes/edge.md` for each Edge test release.

### Selective source regression

Main must accept `cmd/gameshelf/*.go` and exact `web/embed.go` before promoting current Edge. The production rules include `cmd/gameshelf/*.go` (excluding `*_test.go`), exact `web/embed.go`, the rclone module and notice generator, `native/network-nfs.c`, `Dockerfile`, `docker-compose.yml`, static `web/`/`images/` assets, `README.md`, and `LICENSE`. Co-located Go tests (`cmd/gameshelf/*_test.go`, `web/embed_test.go`, `connectors/rclone/cat_test.go`), the connector fixture server, and development tooling stay on Edge; verification injects them into staged candidates via `scripts/stage-verification.py` (supporting both `cmd/gameshelf/` and legacy root `main.go` layouts). The production Dockerfile builds without fixture sources; verification adds its fixture connector from the Edge harness separately.

The **Selective stable source regression** check constructs a candidate from main plus the selected Edge files, validates the complete candidate against main's public rules, and builds that candidate's Dockerfile. It does not create a release PR, tag, image publication, or release. A main public-rule change must merge before an Edge change that requires it can pass this check.

To inspect the candidate locally, run `python3 scripts/check-promotion.py --main /path/to/main-checkout --output /tmp/gameshelf-candidate`, then `docker build --tag gameshelf:promotion-check /tmp/gameshelf-candidate`. The output directory must not exist. To run the guard tests against that main checkout, set `PUBLIC_RELEASE_SCRIPT=/path/to/main-checkout/.github/scripts/release.py` when running the Python test suite.
