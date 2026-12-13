# GameShelf Public Live Demo (`gameshelf.shannonwetnight.com`)

GameShelf includes a zero-backend static demo generator that runs the real `web/` frontend inside an isolated per-visitor browser sandbox. Production `web/` assets and `web/embed.go` remain untouched; all demo tooling lives under `scripts/` and `docs/` (Edge-only, automatically excluded from `main` promotion).

## What the Live Demo Includes

- **Real GameShelf UI:** All 19 themes (including Winter Frost, Spring Bloom, Summer Solstice, Neon Mirage, Retro Arcade, Rain, and Midnight), Grid/List views, Search, Sort, Recently Added, Favorites, Animated Dice Shuffle, Cover Image Editor, Playlist ZIP downloads, Library Health, Logs, Export/Restore, and Family Controls.
- **18 Original Zero-Copyright Showcase Games** across two simulated libraries:
  - **Living Room PC Library** (Local folder, 10 games)
  - **NAS Retro Archive** (SMB share — Healthy, 8 games)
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

---

## Deploying to `gameshelf.shannonwetnight.com`

### Option A: Cloudflare Pages (Recommended)

#### 1. Create the Pages project
- **Direct Upload (quickest):**
  1. Run `python3 scripts/build-demo.py`.
  2. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Direct Upload**, name the project `gameshelf-demo`, and upload `dist/demo/` (or deploy via Wrangler: `npx wrangler pages deploy dist/demo --project-name gameshelf-demo`).
- **Git Integration (auto-rebuild on push to `edge`):**
  - **Production branch:** `edge`
  - **Build command:** `python3 scripts/build-demo.py`
  - **Build output directory:** `dist/demo`

#### 2. Custom Domain & DNS Record
1. In your Pages project, open **Custom domains → Set up a custom domain** and enter `gameshelf.shannonwetnight.com`.
2. If `shannonwetnight.com` is on Cloudflare DNS, Cloudflare adds the record automatically. Otherwise, create this DNS record at your DNS provider:

   | Type | Name | Target | Proxy / TTL |
   | --- | --- | --- | --- |
   | `CNAME` | `gameshelf` | `gameshelf-demo.pages.dev` | Proxied (Cloudflare) or Auto TTL |

3. Wait for DNS propagation and verification, then confirm that the [Pages custom domain](https://developers.cloudflare.com/pages/configuration/custom-domains/) and its certificate are active. If Cloudflare hosts the DNS zone and proxies the record, you can enable [Always Use HTTPS](https://developers.cloudflare.com/ssl/edge-certificates/additional-options/always-use-https/) under **SSL/TLS → Edge Certificates**. This zone-wide setting does not apply to externally hosted DNS.

---

### Option B: GitHub Pages

#### 1. Publish `dist/demo/`
`scripts/build-demo.py` automatically writes both `CNAME` (`gameshelf.shannonwetnight.com`) and `.nojekyll` into `dist/demo/`.

You can deploy `dist/demo/` to a dedicated `gh-pages` branch or via GitHub Actions (`actions/upload-pages-artifact` with `path: dist/demo` followed by `actions/deploy-pages`):

```yaml
# Example workflow step
- name: Build static live demo
  run: python3 scripts/build-demo.py
- name: Upload Pages artifact
  uses: actions/upload-pages-artifact@v3
  with:
    path: dist/demo
```

#### 2. Custom Domain & DNS Record
1. In the repository, open **Settings → Pages**, enter `gameshelf.shannonwetnight.com` under **Custom domain**, and click **Save** before publishing the DNS record to prevent domain takeover. GitHub Actions Pages deployments ignore the generated `CNAME` file, so the [Pages custom-domain setting](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site) remains required.
2. At your DNS provider for `shannonwetnight.com`, create this DNS record:

   | Type | Name | Target | TTL |
   | --- | --- | --- | --- |
   | `CNAME` | `gameshelf` | `<github-username>.github.io` (e.g., `shannonwetnight.github.io`) | Auto / 300 |

3. Once DNS verification passes, check **Enforce HTTPS**.

---

## Rebuilding After UI Updates

Whenever `web/` changes on `edge`, rebuild and redeploy:

```sh
python3 scripts/build-demo.py
node scripts/demo/verify-demo.cjs
```
