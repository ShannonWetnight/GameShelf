#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require("node:child_process");
const { buildZip, createDemoBackend, parseZipEntries, DEFAULT_DEMO_PIN, prepareDemoTour } = require('./demo-runtime.js');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const DEMO_CATALOG = JSON.parse(fs.readFileSync(path.join(__dirname, 'catalog.json'), 'utf8'));
const SAMPLE_ADULT_ID = 'star-wars-knights-of-the-old-republic';
const SAMPLE_KID_ID = 'portal-2';
const { values } = require('node:util').parseArgs({
  options: { 'demo-dir': { type: 'string', default: path.join(REPO_ROOT, 'dist', 'demo') } }
});
const DIST_DIR = path.resolve(values['demo-dir']);
const PYTHON = process.platform === 'win32' ? 'python' : 'python3';

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); }
  };
}

function readWebpDimensions(bytes, label) {
  assert.ok(bytes.length >= 30, `${label}: WebP truncated`);
  assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', `${label}: missing RIFF header`);
  assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', `${label}: missing WEBP signature`);
  const chunk = bytes.subarray(12, 16).toString('ascii');
  if (chunk === 'VP8X') {
    const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
    const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
    return { width, height };
  }
  if (chunk === 'VP8 ') {
    assert.equal(bytes[23], 0x9d, `${label}: invalid VP8 frame signature`);
    assert.equal(bytes[24], 0x01, `${label}: invalid VP8 frame signature`);
    assert.equal(bytes[25], 0x2a, `${label}: invalid VP8 frame signature`);
    const width = bytes.readUInt16LE(26) & 0x3fff;
    const height = bytes.readUInt16LE(28) & 0x3fff;
    return { width, height };
  }
  if (chunk === 'VP8L') {
    assert.equal(bytes[20], 0x2f, `${label}: invalid VP8L signature`);
    const bits = bytes.readUInt32LE(21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >>> 14) & 0x3fff) + 1;
    return { width, height };
  }
  assert.fail(`${label}: unsupported WebP chunk ${chunk}`);
}

function assertZipHeader(bytes, label) {
  assert.ok(bytes.length >= 22, `${label}: ZIP shorter than EOCD`);
  assert.equal(bytes[0], 0x50, `${label}: missing P`);
  assert.equal(bytes[1], 0x4b, `${label}: missing K`);
  assert.equal(bytes[2], 0x03, `${label}: missing \\x03`);
  assert.equal(bytes[3], 0x04, `${label}: missing \\x04`);
}

function verifyDistOutput(dir) {
  assert.ok(fs.existsSync(dir), `Demo directory missing: ${dir}`);

  const indexHtml = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const legacy = (indexHtml.match(/<script\b/g) || []).length === 2 &&
    indexHtml.includes('<script src="./app.js"></script>') && !indexHtml.includes('http.js');
  const requiredFiles = [
    '.gameshelf-demo-build',
    'index.html',
    'demo-runtime.js',
    'CNAME',
    '.nojekyll',
    'app.js',
    'styles.css',
    'gameshelf_icon.png',
    'placeholder.png'
  ];
  if (!legacy) requiredFiles.push(
    'http.js',
    'profiles.js',
    'access.js',
    'health.js',
    'library-view.js',
    'setup.js',
    'setup-covers.png',
    'setup-cover-tidebreaker.png',
    'profile-avatars/star-pilot.webp',
    'seasons.js',
    'themes.css'
  );
  for (const rel of requiredFiles) {
    assert.ok(fs.existsSync(path.join(dir, rel)), `Missing built file: ${dir}/${rel}`);
  }

  for (const name of fs.readdirSync(dir, { recursive: true })) {
    assert.ok(!name.endsWith('.go'), `Unexpected Go source in ${dir}: ${name}`);
  }

  assert.doesNotMatch(indexHtml, /\b(?:src|href)=["']\//i);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'styles.css'), 'utf8'), /url\(['"]?\//);
  const demoIdx = indexHtml.indexOf('src="./demo-runtime.js"');
  const firstScript = legacy ? 'app.js' : 'http.js';
  const firstIdx = indexHtml.indexOf(`<script src="./${firstScript}"></script>`);
  assert.ok(demoIdx !== -1 && demoIdx < firstIdx, `Inject demo-runtime.js before ${firstScript}`);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'demo-runtime.js')),
    fs.readFileSync(path.join(__dirname, 'demo-runtime.js')));

  const cname = fs.readFileSync(path.join(dir, 'CNAME'), 'utf8').trim();
  assert.equal(cname, 'gameshelf.shannonwetnight.com');

  const coverFiles = fs.readdirSync(path.join(dir, 'covers'));
  const covers = coverFiles.filter(f => f.endsWith('.webp'));
  assert.equal(coverFiles.length, covers.length, `Unexpected non-WebP cover files in ${dir}/covers`);
  assert.equal(covers.length, DEMO_CATALOG.length, `Expected ${DEMO_CATALOG.length} WebP covers, got ${covers.length}`);
  const expectedCovers = new Set(DEMO_CATALOG.map(g => `${g.id}.webp`));
  for (const cover of covers) {
    assert.ok(expectedCovers.has(cover), `Unexpected cover not in catalog.json: ${cover}`);
    const bytes = fs.readFileSync(path.join(dir, 'covers', cover));
    const { width, height } = readWebpDimensions(bytes, cover);
    assert.equal(width, 600, `Cover ${cover} expected width 600, got ${width}`);
    assert.equal(height, 900, `Cover ${cover} expected height 900, got ${height}`);
  }

  const avatars = legacy ? [] : fs.readdirSync(path.join(dir, 'profile-avatars')).filter(f => f.endsWith('.webp'));
  assert.equal(avatars.length, legacy ? 0 : 51, `Expected all 51 profile portraits, found ${avatars.length}`);

  console.log(`[PASS] ${dir}/ layout verified (${covers.length} WebP covers, ${avatars.length} profile portraits, CNAME=${cname})`);
}

function verifyOutputSafety() {
  execFileSync(PYTHON, ['-c', `
import runpy, tempfile
from pathlib import Path
builder = runpy.run_path('scripts/build-demo.py')
check = builder['checked_output']
with tempfile.TemporaryDirectory() as scratch:
    base = Path(scratch).resolve()
    repo = base / 'repo'
    repo.mkdir()
    def refused(target):
        try:
            check(target, repo)
        except ValueError:
            return
        raise AssertionError(target)
    for target in (repo, base, Path(base.anchor), repo / 'dist', repo / 'other'):
        refused(target)
    for name in 'cmd web connectors native images docs scripts tests .github .git'.split():
        owned = repo / name
        (owned / 'nested').mkdir(parents=True)
        (owned / builder['BUILD_MARKER']).touch()
        refused(owned)
        refused(owned / 'nested')
    for target in (repo / 'dist' / 'demo', base / 'external'):
        assert check(target, repo) == target
        target.mkdir(parents=True)
        assert check(target, repo) == target
        sentinel = target / 'keep'
        sentinel.touch()
        refused(target)
        assert sentinel.exists()
        (target / builder['BUILD_MARKER']).touch()
        assert check(target, repo) == target
`], { cwd: REPO_ROOT, stdio: 'inherit' });
  console.log('[PASS] Disposable output path and marker checks');
}

function verifyExternalBuild() {
  const scratch = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'gameshelf-demo-'));
  const sources = new Map();
  try {
    const web = path.join(scratch, 'source', 'web');
    const out = path.join(scratch, 'dist', 'demo');
    fs.cpSync(path.join(REPO_ROOT, 'web'), web, { recursive: true });
    fs.writeFileSync(path.join(web, 'external.js'), '// external');
    const args = [path.join(REPO_ROOT, 'scripts', 'build-demo.py'), '--web-dir', 'source/web', '--output'];
    const build = target => execFileSync(PYTHON, [...args, target], { cwd: scratch, stdio: 'pipe' });
    for (const rel of fs.readdirSync(web, { recursive: true })) {
      const file = path.join(web, rel);
      if (!fs.lstatSync(file).isFile()) continue;
      sources.set(file, fs.readFileSync(file));
      fs.chmodSync(file, 0o444);
    }
    for (let pass = 1; pass <= 2; pass++) {
      build('dist/demo');
      verifyDistOutput(out);
      const asset = path.join(out, 'external.js');
      assert.equal(fs.readFileSync(asset, 'utf8'), '// external');
      assert.ok(fs.statSync(asset).mode & 0o200, 'Copied asset must be writable');
      // Simulate output left by the previous builder.
      if (pass === 1) fs.chmodSync(asset, 0o444);
      for (const [file, original] of sources) {
        assert.equal(fs.statSync(file).mode & 0o222, 0, `Build ${pass} made ${file} writable`);
        assert.deepEqual(fs.readFileSync(file), original, `Build ${pass} changed ${file}`);
      }
    }
    const sub = path.join(web, 'sub');
    const refused = target => assert.throws(() => build(target), /Unsafe demo output path/);
    refused(sub);
    assert.ok(!fs.existsSync(sub));
    fs.mkdirSync(sub);
    fs.writeFileSync(path.join(sub, '.gameshelf-demo-build'), 'keep');
    const alias = path.join(scratch, 'alias');
    fs.symlinkSync(web, alias, 'junction');
    for (const target of [web, path.dirname(web), sub, path.join(alias, 'sub')]) refused(target);
    if (process.platform === 'win32') refused(path.join(scratch, 'SOURCE', 'WEB', 'sub'));
    assert.equal(fs.readFileSync(path.join(sub, '.gameshelf-demo-build'), 'utf8'), 'keep');
    console.log('[PASS] External frontend build and read-only output guards');
  } finally {
    for (const file of sources.keys()) fs.chmodSync(file, 0o644);
    fs.rmSync(scratch, { recursive: true, force: true });
  }
}

async function verifyHosting() {
  const index = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
  const assets = index.match(/data-assets="([^"]+)"/)[1].split(' ');
  for (const baseHref of ['https://demo.test/', 'https://demo.test/GameShelf/', 'file:///C:/demo/index.html']) {
    const seen = [];
    const demo = createDemoBackend({ baseHref, assets, storage: makeMemoryStorage(), passthrough(url) {
      seen.push(url);
      return new Response('');
    } });
    for (const url of ['https://example.com/leak', 'http://example.com/leak', 'file://remote/share/item', 'data:text/plain,no']) {
      assert.equal((await demo.fetch(url)).status, 403, url);
    }
    for (const url of ['../private.txt', '/profile-avatars/unknown.webp', '/other.js']) {
      assert.equal((await demo.fetch(url)).status, 404);
    }
    assert.deepEqual(seen, []);
    assert.equal((await demo.fetch('/api/games')).status, 200);
    for (const asset of [...assets, `covers/${SAMPLE_ADULT_ID}.webp`]) {
      const request = '/' + (asset.startsWith('covers/') ? asset.replace(/\.webp$/, '') : asset);
      assert.equal((await demo.fetch(request)).status, 200, request);
      assert.equal(seen.pop(), new URL(asset, baseHref).href);
      assert.ok(fs.existsSync(path.join(DIST_DIR, asset)));
    }
  }
  console.log('[PASS] Root, project subpath and file URL asset isolation');
}

async function verifyCoverPersistence() {
  const storage = makeMemoryStorage();
  const demo = createDemoBackend({ storage });
  const upload = body => demo.fetch(`/api/covers/${SAMPLE_ADULT_ID}`, { method: 'PUT', body });
  async function restore(data) {
    const grant = await demo.fetch('/api/access/unlock', {
      method: 'POST', body: JSON.stringify({ pin: DEFAULT_DEMO_PIN, actions: ['restore'] })
    });
    return demo.fetch('/api/library-restore?apply=1&covers=1', {
      method: 'POST', headers: { 'X-GameShelf-PIN': (await grant.json()).token },
      body: buildZip([{ name: `covers/${SAMPLE_ADULT_ID}.png`, data }])
    });
  }
  const reload = () => createDemoBackend({ storage }).getCoverDataUrl(SAMPLE_ADULT_ID);
  const first = new Uint8Array([1]);
  const limit = new Uint8Array(256 * 1024).fill(2);
  for (const save of [upload, restore]) {
    assert.equal((await save(first)).status, 200);
    assert.equal(reload(), 'data:image/png;base64,AQ==');
    assert.equal((await save(limit)).status, 200);
    const accepted = reload();
    assert.equal(accepted, 'data:image/png;base64,' + Buffer.from(limit).toString('base64'));
    const rejected = await save(new Uint8Array(limit.length + 1));
    assert.equal(rejected.status, 413);
    assert.match(await rejected.text(), /256 KiB/);
    const write = storage.setItem;
    storage.setItem = () => { throw new Error('Quota exceeded'); };
    assert.equal((await save(first)).status, 507);
    const reset = await demo.fetch(`/api/metadata-reset/${SAMPLE_ADULT_ID}`, {
      method: 'PUT', body: JSON.stringify({ cover: true })
    });
    assert.equal(reset.status, 507);
    storage.setItem = write;
    assert.equal(demo.getCoverDataUrl(SAMPLE_ADULT_ID), accepted);
    assert.equal(reload(), accepted);
  }
  demo.resetState();
  assert.equal(reload(), null);
  console.log('[PASS] Upload and restore size limits, replacement, quota failures, reload and reset');
}

async function verifyMockApi() {
  const storage = makeMemoryStorage();
  const demo = createDemoBackend({ storage, baseHref: 'https://gameshelf.shannonwetnight.com/' });
  const req = (url, init) => demo.fetch(url, init);

  // 1. External domain blocking
  const extRes = await req('https://example.com/leak');
  assert.equal(extRes.status, 403, 'External domain calls must be blocked');

  // 2. Version & Setup
  const version = await (await req('/api/version')).json();
  assert.equal(typeof version.version, 'string');
  assert.equal(typeof version.channel, 'string');

  const setup = await (await req('/api/setup')).json();
  assert.equal(setup.required, false, 'Demo should land directly on shelf without setup wall');
  assert.ok(setup.settings.rootDirs.includes('/library/living-room-pc'));
  assert.equal(setup.settings.sources[0].protocol, 'smb');

  // 3. Games, Stats, Libraries (verify exact 1:1 parity with catalog.json)
  const games = await (await req('/api/games')).json();
  const expectedLocal = DEMO_CATALOG.filter(g => g.libraryID === 'living-room-pc').length;
  const expectedNas = DEMO_CATALOG.filter(g => g.libraryID === 'nas-retro-archive').length;
  assert.equal(games.length, 100);
  assert.equal(games.length, DEMO_CATALOG.length);
  assert.deepEqual(games.map(g => g.id), DEMO_CATALOG.map(g => g.id));
  assert.deepEqual(games.map(g => g.name), DEMO_CATALOG.map(g => g.name));
  const localCount = games.filter(g => g.libraryID === 'living-room-pc').length;
  const nasCount = games.filter(g => g.libraryID === 'nas-retro-archive').length;
  assert.equal(localCount, expectedLocal);
  assert.equal(nasCount, expectedNas);

  const stats = await (await req('/api/stats')).json();
  assert.equal(stats.gameCount, 100);
  assert.equal(stats.coveredGameCount, 100);
  assert.ok(stats.totalSizeBytes > 0);

  const libs = await (await req('/api/libraries')).json();
  assert.equal(libs.length, 2);
  assert.deepEqual(libs.map(l => l.name), ['Living Room PC Library', 'NAS Retro Archive']);
  assert.ok(libs.every(l => l.state === 'healthy'));

  // 4. Server settings, Health, Source Status, Folders, Network Test, Logs, Revert
  const serverSettings = await (await req('/api/server-settings')).json();
  assert.equal(serverSettings.refreshInterval, '168h');
  const putSettings = await req('/api/server-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...serverSettings, refreshInterval: '24h' })
  });
  assert.equal(putSettings.status, 200);
  assert.equal((await putSettings.json()).settings.refreshInterval, '24h');

  const revertGet = await req('/api/server-settings/revert');
  assert.equal(revertGet.status, 200);
  const etag = revertGet.headers.get('ETag');
  assert.ok(etag, 'Revert GET must return ETag');
  const revertPost = await req('/api/server-settings/revert', { method: 'POST', headers: { 'If-Match': etag } });
  assert.equal(revertPost.status, 204);

  const health = await (await req('/api/health')).json();
  assert.equal(health.state, 'healthy');
  assert.equal(health.sources.length, 2);
  const healthCheck = await req('/api/health/check', { method: 'POST' });
  assert.equal(healthCheck.status, 202);

  const sourceStatus = await (await req('/api/source-status')).json();
  assert.equal(sourceStatus.busy, false);

  const folders = await (await req('/api/library-folders')).json();
  assert.ok(folders.folders.includes('/library/living-room-pc'));

  const sftpTrust = await (await req('/api/network-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ protocol: 'sftp', url: 'sftp://nas.home/games' })
  })).json();
  assert.equal(sftpTrust.requiresTrust, true);

  const smbOk = await (await req('/api/network-test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ protocol: 'smb', url: 'smb://nas.home/extra' })
  })).json();
  assert.equal(smbOk.folders, expectedNas);

  const logsText = await (await req('/api/logs')).text();
  assert.ok(logsText.includes('[system]') && logsText.includes('[library]') && logsText.includes('[health]'));

  // 5. Game Files, Metadata, Title, Favorite, Cover Fit, Cover Upload, Reset Metadata
  const firstId = games[0].id;
  const firstOriginalName = games[0].name;
  assert.equal(firstId, SAMPLE_ADULT_ID);
  const gameFiles = await (await req(`/api/game-files/${encodeURIComponent(firstId)}`)).json();
  assert.ok(gameFiles.files.length >= 4);

  const favToggle = await (await req(`/api/favorite/${encodeURIComponent(firstId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ favorite: false })
  })).json();
  assert.equal(favToggle.favorite, false);

  const titleRes = await (await req(`/api/game-title/${encodeURIComponent(firstId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'KOTOR: Director Cut' })
  })).json();
  assert.equal(titleRes.name, 'KOTOR: Director Cut');

  const fitRes = await (await req(`/api/cover-fit/${encodeURIComponent(firstId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stretch: true })
  })).json();
  assert.equal(fitRes.coverStretch, true);

  const tinyPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const coverPut = await req(`/api/covers/${encodeURIComponent(firstId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'image/png' },
    body: tinyPng
  });
  assert.equal(coverPut.status, 200);
  const coverGet = await req(`/covers/${encodeURIComponent(firstId)}`);
  assert.equal(coverGet.status, 200);
  assert.equal(coverGet.headers.get('Content-Type'), 'image/png');

  const metaReset = await (await req(`/api/metadata-reset/${encodeURIComponent(firstId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: true, cover: true })
  })).json();
  assert.equal(metaReset.name, firstOriginalName);

  // 6. Access PIN Guard, Unlock, Enter/Leave, Profiles & Switching
  const access = await (await req('/api/access')).json();
  assert.equal(access.configured, true);
  assert.equal(access.guardians[0].name, 'Alex');

  const deniedAdmin = await req('/api/access/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'admin' })
  });
  assert.equal(deniedAdmin.status, 423, 'Admin entry must require Guardian PIN');

  const wrongPin = await req('/api/access/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: '9999', actions: ['admin'], remember: false })
  });
  assert.equal(wrongPin.status, 401);

  const goodPin = await (await req('/api/access/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: DEFAULT_DEMO_PIN, actions: ['admin'], remember: false })
  })).json();
  assert.ok(goodPin.token);

  const entered = await (await req('/api/access/enter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-GameShelf-PIN': goodPin.token },
    body: JSON.stringify({ action: 'admin' })
  })).json();
  assert.ok(entered.lease);

  const profiles = await (await req('/api/profiles?manage=1')).json();
  assert.equal(profiles.enabled, true);
  assert.equal(profiles.active.id, 'alex');
  assert.equal(profiles.profiles.length, 6);
  assert.equal(new Set(profiles.profiles.map(profile => profile.id)).size, 6);
  for (const id of ['riley', 'jamie', 'casey']) {
    await req('/api/profiles/login', { method: 'POST', body: JSON.stringify({ id, pin: '' }) });
    const access = await (await req('/api/access')).json();
    assert.deepEqual(access.policy.rules.settings, { mode: 'disable', hidden: true }, id);
    assert.equal((await req('/api/server-settings', { method: 'PUT', body: '{}' })).status, 403, id);
  }

  // Switch to Child profile Riley and verify filtered game list + Child restrictions
  const loginRiley = await (await req('/api/profiles/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'riley', pin: '' })
  })).json();
  assert.equal(loginRiley.profile.nickname, 'Riley');
  const rileyGames = await (await req('/api/games')).json();
  assert.ok(rileyGames.length < 100 && rileyGames.length > 0, `Expected Riley to see kid-friendly subset, got ${rileyGames.length}`);

  assert.ok(!rileyGames.some(game => game.id === SAMPLE_ADULT_ID));
  const restricted = ['/download/', '/download-file/', '/api/game-files/', '/api/game-file/', '/covers/', '/api/cover-source/']
    .map(prefix => prefix + SAMPLE_ADULT_ID);
  for (const route of ['/download-playlist', '/download-cart']) {
    restricted.push(route + `?game=${SAMPLE_KID_ID}&game=${SAMPLE_ADULT_ID}`);
  }
  for (const url of restricted) {
    assert.equal((await req(url)).status, 403, url);
    const missing = url.replace(SAMPLE_ADULT_ID, 'nonexistent-game');
    assert.equal((await req(missing)).status, 404, missing);
  }
  assert.equal((await req(`/api/game-files/${SAMPLE_KID_ID}`)).status, 200);
  assert.equal((await req('/api/profiles/logout', { method: 'POST' })).status, 204);
  for (const url of ['/api/games', `/download/${SAMPLE_KID_ID}`, ...restricted]) {
    const denied = await req(url);
    assert.equal(denied.status, 401, url);
    assert.equal((await denied.json()).code, 'profile_required');
  }

  // Switch back to Alex with PIN 1234
  const loginAlex = await (await req('/api/profiles/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'alex', pin: DEFAULT_DEMO_PIN })
  })).json();
  assert.equal(loginAlex.profile.nickname, 'Alex');

  const selfOpen = await (await req('/api/profiles/self/open', { method: 'POST', body: '{}' })).json();
  assert.equal(selfOpen.profile.nickname, 'Alex');

  // 7. Downloads & Valid ZIP Generation (PK\x03\x04) + Backup/Restore Round-Trip
  const singleDl = await req(`/download/${encodeURIComponent(firstId)}`);
  assert.equal(singleDl.status, 200);
  assert.equal(singleDl.headers.get('Content-Type'), 'application/zip');
  const singleBytes = new Uint8Array(await singleDl.arrayBuffer());
  assertZipHeader(singleBytes, '/download/<id>');
  const singleEntries = parseZipEntries(singleBytes);
  assert.ok(singleEntries && singleEntries.some(e => e.name.endsWith('README-DEMO.txt')));

  const fileDl = await req(`/download-file/${encodeURIComponent(firstId)}?path=README.txt`);
  assert.equal(fileDl.status, 200);
  assert.ok((await fileDl.text()).includes('GameShelf Live Demo'));

  const playlistDl = await req(`/download-playlist?game=${SAMPLE_ADULT_ID}&game=${SAMPLE_KID_ID}`);
  assert.equal(playlistDl.status, 200);
  const playlistBytes = new Uint8Array(await playlistDl.arrayBuffer());
  assertZipHeader(playlistBytes, '/download-playlist');
  const playlistEntries = parseZipEntries(playlistBytes);
  assert.ok(playlistEntries && playlistEntries.some(e => e.name === 'PLAYLIST-README.txt'));
  assert.equal(playlistEntries.length, 3);

  // Backup + Restore preview round-trip
  const backupUnlock = await (await req('/api/access/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: DEFAULT_DEMO_PIN, actions: ['export'], remember: false })
  })).json();
  const backupRes = await req('/api/library-backup?select=1&state=1&settings=1&health=1&logs=1', {
    headers: { 'X-GameShelf-PIN': backupUnlock.token }
  });
  assert.equal(backupRes.status, 200);
  assert.equal(backupRes.headers.get('Content-Type'), 'application/zip');
  const backupBytes = new Uint8Array(await backupRes.arrayBuffer());
  assert.equal(Number(backupRes.headers.get('Content-Length')), backupBytes.length);
  assertZipHeader(backupBytes, '/api/library-backup');

  const restoreUnlock = await (await req('/api/access/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: DEFAULT_DEMO_PIN, actions: ['restore'], remember: false })
  })).json();
  const restorePreviewRes = await req('/api/library-restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/zip', 'X-GameShelf-PIN': restoreUnlock.token },
    body: backupBytes
  });
  assert.equal(restorePreviewRes.status, 200);
  const preview = await restorePreviewRes.json();
  assert.equal(preview.state, true);
  assert.equal(preview.settings, true);
  assert.equal(preview.health, true);
  assert.equal(preview.logsSkipped, true);
  assert.ok(preview.sha256);

  const applyGrant = await (await req('/api/access/unlock', {
    method: 'POST', body: JSON.stringify({ pin: DEFAULT_DEMO_PIN, actions: ['restore'] })
  })).json();
  const applied = await req('/api/library-restore?apply=1&state=1&settings=1&health=1', {
    method: 'POST', headers: { 'X-GameShelf-PIN': applyGrant.token, 'X-Preview-SHA256': preview.sha256 },
    body: backupBytes
  });
  assert.equal(applied.status, 200);
  assert.equal((await (await req('/api/games')).json()).length, 100);

  // Profile avatar route
  const avatarRes = await req('/profile-avatars/star-pilot.webp');
  assert.equal(avatarRes.status, 200);

  console.log('[PASS] All GameShelf demo API routes, PIN guards, profiles, ZIP downloads, and backup/restore verified');
}

(async () => {
  const tourStorage = makeMemoryStorage();
  prepareDemoTour(tourStorage);
  assert.equal(tourStorage.getItem('gameshelf:pending-tour'), 'true');
  tourStorage.removeItem('gameshelf:pending-tour');
  prepareDemoTour(tourStorage);
  assert.equal(tourStorage.getItem('gameshelf:pending-tour'), null, 'Reload must not offer the tour again');
  tourStorage.clear();
  prepareDemoTour(tourStorage);
  assert.equal(tourStorage.getItem('gameshelf:pending-tour'), 'true', 'Reset offers the tour again');

  const legacyStorage = makeMemoryStorage();
  const seed = createDemoBackend({ storage: legacyStorage }).getState();
  delete seed.seedRevision;
  seed.profiles.profiles = seed.profiles.profiles.slice(0, 3);
  seed.profiles.profiles[0].nickname = 'Visitor Guardian';
  seed.profiles.roles.child.rules.settings = { mode: 'allow', hidden: false };
  seed.profiles.roleDefaults.child.rules.settings = { mode: 'allow', hidden: false };
  legacyStorage.setItem('gameshelf-demo:state:v2', JSON.stringify(seed));
  const migrated = createDemoBackend({ storage: legacyStorage }).getState();
  assert.equal(migrated.profiles.profiles.length, 6);
  assert.equal(migrated.profiles.profiles[0].nickname, 'Visitor Guardian');
  assert.deepEqual(migrated.profiles.roles.child.rules.settings, { mode: 'disable', hidden: true });
  assert.deepEqual(migrated.profiles.roleDefaults.child.rules.settings, { mode: 'disable', hidden: true });
  assert.equal(createDemoBackend({ storage: legacyStorage }).getState().profiles.profiles.length, 6, 'Migration is idempotent');
  verifyOutputSafety();
  verifyDistOutput(DIST_DIR);
  verifyExternalBuild();
  await verifyHosting();
  await verifyCoverPersistence();
  await verifyMockApi();
  console.log('ALL DEMO VERIFICATION CHECKS PASSED');
})().catch(error => {
  console.error('DEMO VERIFICATION FAILED:', error);
  process.exit(1);
});
