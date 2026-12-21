# GameShelf Public Live Demo (`gameshelf.shannonwetnight.com`)

GameShelf includes a zero-backend static demo generator that runs the real `web/` frontend inside an isolated per-visitor browser sandbox. Production `web/` assets and `web/embed.go` remain untouched; the demo tooling and workflow live under `scripts/`, `docs/`, and `.github/workflows/` (Edge-only, automatically excluded from `main` promotion).

## What the Live Demo Includes

The selected frontend determines which features visitors see. The list below describes Edge. Older versions of `main` load a single `app.js` and show the simpler shelf without the profile or editor screens.

- **Real GameShelf UI:** All 19 themes (including Winter Frost, Spring Bloom, Summer Solstice, Neon Mirage, Retro Arcade, Rain, and Midnight), Grid/List views, Search, Sort, Recently Added, Favorites, Animated Dice Shuffle, Cover Image Editor, Playlist ZIP downloads, Library Health, Logs, Export/Restore, and Family Controls.
- **100 Popular Showcase Games** with bundled 600×900 WebP cover artwork (`scripts/demo/covers/`, defined in `scripts/demo/catalog.json`) across two simulated libraries:
  - **Living Room PC Library** (Local folder, 66 games)
  - **NAS Retro Archive** (SMB share — Healthy, 34 games)
- **Pre-Configured Family Profiles** (with immediate access to the shelf on first load):
  - **Alex** — Guardian (demo PIN: `1234`, signed in by default)
  - **Sam** — Adult (no PIN required, Midnight theme)
  - **Riley** — Child (no PIN required, Spring Bloom theme, kid-friendly game subset)
- **Pure Browser Sandbox:** Zero backend server, zero external domains or CDNs, per-visitor `localStorage` isolation, local pure-JS ZIP generation for sample downloads/backups, and a collapsible **Live Demo Sandbox · PIN: 1234 · Reset Demo** pill.

The demo accepts cover uploads and restores up to 256 KiB per image, subject to available browser storage. If a save fails, the previous cover stays in place.

## Build & Preview Locally

```sh
python3 scripts/build-demo.py
```

By default, output is written to `dist/demo/` (ignored by git). Choose an empty or new directory below `dist/` or outside the repository. Rebuilds replace only directories marked with `.gameshelf-demo-build`. Override the output directory or custom domain with CLI flags:

```sh
python3 scripts/build-demo.py --output dist/demo --cname gameshelf.shannonwetnight.com
# Or omit CNAME:
python3 scripts/build-demo.py --no-cname
```

Preview locally with Python's built-in HTTP server:

```sh
python3 -m http.server 8088 --directory dist/demo
```

Open `http://127.0.0.1:8088/`.

Verify the built demo and all mocked API routes:

```sh
node --check scripts/demo/demo-runtime.js
node scripts/demo/verify-demo.cjs
```

To preview another checkout, run these commands from Edge. The builder reads the selected frontend without modifying it. Keep output outside the source checkout.

```sh
python3 scripts/build-demo.py --web-dir ../GameShelf-main/web --output dist/preview
node scripts/demo/verify-demo.cjs --demo-dir dist/preview
python3 -m http.server 8088 --directory dist/preview
```

## Auto-Updating Deployment Pipeline

After the one-time hooks below are installed, a push to `main` runs `public-files` and then calls [Deploy live demo](../.github/workflows/demo-deploy.yml) on `edge`. The read-only build job checks out Edge tooling and the latest `main` separately, builds from `source/web`, verifies `dist/demo`, removes the build marker and saves a seven-day artifact. Only `source_ref: main` may publish; Edge and tag refs require `dry_run: true`. Edge supplies demo tooling, while the application frontend comes from Main.

The publish job uses the `gameshelf-demo` GitHub environment, requires its `CLOUDFLARE_DEPLOY_HOOK` secret, downloads that artifact by ID and force-pushes one parentless commit to **`gh-pages` only**. It explicitly triggers Cloudflare and waits for the public styles, themes and demo runtime to match the verified artifact byte-for-byte. Missing configuration, a rejected trigger or stale public assets fails the run. Its message identifies the frontend ref and exact commit. Treat that branch as disposable. It contains the static site, `CNAME` and `.nojekyll`. No generated files, demo scripts or deployment workflow are promoted to `main`.

### One-time hook on main

First land the workflow on `edge`. Add this job under `jobs` in `main`'s existing `.github/workflows/release.yml`. The [reusable workflow](https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations) needs the caller's write permission for publication. The build job reduces it to read-only access.

```yaml
  sync-demo:
    if: github.event_name == 'push' && github.ref == 'refs/heads/main'
    needs: public-files
    permissions:
      contents: write
      actions: read
    uses: ShannonWetnight/GameShelf/.github/workflows/demo-deploy.yml@edge
    with:
      source_ref: main
    secrets:
      DEMO_PAGES_TOKEN: ${{ secrets.DEMO_PAGES_TOKEN }}
      CLOUDFLARE_DEPLOY_HOOK: ${{ secrets.CLOUDFLARE_DEPLOY_HOOK }}
```

GitHub [requires a workflow on the default branch for dispatch](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow). This repository defaults to `main`, whose public file rules exclude `demo-deploy.yml`. Calling the Edge workflow directly keeps the implementation on Edge and reports failures in the same run. The workflow checks [its own ref](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#job-context) as well as the caller event. Allow the publishing identity to force-push `gh-pages`. Wait for the first successful run to create the branch before connecting a host.

### Manual previews and dry runs

For a manual preview with the current default branch, optionally add a string input `preview_ref` (default `''`) under `workflow_dispatch.inputs` in the existing `main` launcher `.github/workflows/edge.yml`. Put `if: inputs.preview_ref == ''` on `start-edge` and add this sibling job. A blank input preserves normal Edge testing.

```yaml
  preview-demo:
    if: inputs.preview_ref != ''
    permissions:
      contents: write
      actions: read
    uses: ShannonWetnight/GameShelf/.github/workflows/demo-deploy.yml@edge
    with:
      source_ref: ${{ inputs.preview_ref }}
      dry_run: true
```

GitHub checks the reusable workflow's requested permissions before evaluating job conditions. The caller must grant both permissions requested by `publish`, even though `dry_run: true` skips that job.

Run `gh workflow run edge.yml --ref main -f preview_ref=edge` from the repository. Choose `main`, `edge` or a stable tag such as `v2.2.0`. Download the artifact from Actions and serve the extracted files locally.

If `demo-deploy.yml` is registered on the default branch, the direct dispatch equivalent is `gh workflow run demo-deploy.yml --ref edge -f source_ref=main -f dry_run=true`. Direct dispatch defaults to publishing Main when `dry_run` is omitted; other source refs require `dry_run: true`.

### Option A: Cloudflare Pages (Recommended)

#### 1. Create the Pages project

In **Workers & Pages → Create → Pages**, connect GitHub and select **ShannonWetnight/GameShelf**. Use these [build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/) for the prebuilt site.

| Setting | Value |
| --- | --- |
| Project name | `gameshelf-demo` |
| Production branch | `gh-pages` |
| Framework preset | None |
| Build command | Leave empty |
| Build output directory | `/` |
| Custom domain | `gameshelf.shannonwetnight.com` |

Disable automatic production deployments and preview deployments from other branches. The workflow triggers production explicitly after publishing a verified Main artifact, avoiding duplicate builds and dependence on Git integration events. Leave `DEMO_PAGES_TOKEN` unset for Cloudflare.

In Cloudflare Pages **Settings > Build > Deploy hooks**, create a hook named `Main demo publication` for branch **`gh-pages`**. In GitHub **Settings > Environments**, create `gameshelf-demo` and add its URL as the environment secret **`CLOUDFLARE_DEPLOY_HOOK`**. Restrict this environment to deployment branches `main` and `edge` (the reusable workflow runs on Edge for manual Main publication). The hook is a credential: keep its URL out of source control and logs. Main's caller must explicitly pass `CLOUDFLARE_DEPLOY_HOOK` by name, even though its value exists only in the environment. The reusable publish job then receives the environment value. The declaration is optional so preview callers can omit it; the publishing preflight requires a nonempty value. See [GitHub's reusable environment-secret contract](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows#using-inputs-and-secrets-in-a-reusable-workflow). See [Cloudflare deploy hooks](https://developers.cloudflare.com/pages/configuration/deploy-hooks/).

The public host remains Cloudflare Pages. The GitHub Pages alternative below requires adapting the host-specific trigger and verification steps.

#### 2. Custom Domain & DNS Record
1. In your Pages project, open **Custom domains → Set up a custom domain** and enter `gameshelf.shannonwetnight.com`.
2. If `shannonwetnight.com` is on Cloudflare DNS, Cloudflare adds the record automatically. Otherwise, create this DNS record at your DNS provider:

   | Type | Name | Target | Proxy / TTL |
   | --- | --- | --- | --- |
   | `CNAME` | `gameshelf` | `gameshelf-demo.pages.dev` | Proxied (Cloudflare) or Auto TTL |

3. Wait for DNS propagation and verification, then confirm that the [Pages custom domain](https://developers.cloudflare.com/pages/configuration/custom-domains/) and its certificate are active. If Cloudflare hosts the DNS zone and proxies the record, you can enable [Always Use HTTPS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/) under **SSL/TLS → Edge Certificates**. This zone-wide setting does not apply to externally hosted DNS.

---

### Option B: GitHub Pages

#### 1. Publish from the branch

In **Settings → Pages → Build and deployment**, select **Deploy from a branch**, choose **`gh-pages`** and **`/ (root)`**, then save. Use only one host for the custom domain.

GitHub [does not start a branch Pages build for pushes made with `GITHUB_TOKEN`](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). For automatic rebuilds, configure the Actions secret `DEMO_PAGES_TOKEN` with a fine-grained personal access token for this repository with **Contents: Read and write** from a maintainer with a verified email and permission to publish. Configure it before the next push to `main`. Only the publish step uses it.

#### 2. Custom Domain & DNS Record
1. In the repository, open **Settings → Pages**, enter `gameshelf.shannonwetnight.com` under **Custom domain**, and click **Save** before publishing the DNS record to prevent domain takeover. GitHub Actions Pages deployments ignore the generated `CNAME` file, so the [Pages custom-domain setting](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) remains required.
2. At your DNS provider for `shannonwetnight.com`, create this DNS record:

   | Type | Name | Target | TTL |
   | --- | --- | --- | --- |
   | `CNAME` | `gameshelf` | `<github-username>.github.io` (e.g., `shannonwetnight.github.io`) | Auto / 300 |

3. Once DNS verification passes, check **Enforce HTTPS**.
