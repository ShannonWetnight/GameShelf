#!/usr/bin/env node
'use strict';

/**
 * Reproducible GameShelf v2.2.0 showcase capture & encoder workflow.
 *
 * Launches an ephemeral local HTTP server serving the real `web/` frontend,
 * drives headless Chrome/Edge via Chrome DevTools Protocol (CDP), and encodes:
 *   - images/gameshelf_showcase.gif  (1920x1080 animated walkthrough)
 *   - images/showcase-profiles.png   ("Whose shelf?" Family Profiles picker)
 *   - images/showcase-library.png    (Library Grid, Favorites & Library View)
 *   - images/showcase-themes.png     (preview of all theme options)
 *   - images/showcase-winter.png     (Winter Frost snow, lights & Santa flyby)
 *   - images/showcase-setup.png      (Classic first-time setup)
 *   - images/showcase-dice.png       (Classic Star Wars spotlight)
 *   - images/themes/*.webp          (all theme selector options)
 *
 * Full HD requirements: Chrome or Edge, Python with Pillow, and Gifsicle
 * (python -m pip install Pillow gifsicle-bin). Set GIFSICLE_BIN to override.
 *
 * Usage:
 *   node scripts/capture-showcase.cjs
 *   node scripts/capture-showcase.cjs --readme-stills
 *   node scripts/capture-showcase.cjs --library-dir "D:\\Games\\DRM-Free"
 *   node scripts/capture-showcase.cjs --library-dir "/mnt/nas/pc" --library-dir "/mnt/nas/indie"
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const WEB_DIR = path.join(ROOT_DIR, 'web');
const DEFAULT_OUTPUT_DIR = path.join(ROOT_DIR, 'images');

function printHelp() {
  process.stdout.write(
    [
      'Usage: node scripts/capture-showcase.cjs [options]',
      '',
      'Full HD requires Gifsicle on PATH or GIFSICLE_BIN (pip install gifsicle-bin).',
      'Options:',
      '  --library-dir <path>   Scan a real local game folder (repeatable for multiple libraries).',
      '                         When omitted, uses the bundled 100-game demo catalog and WebP covers.',
      '  --output-dir <path>    Destination directory for showcase media (default: ./images).',
      '  --readme-stills        Capture setup, profiles, dice, and all theme options without rebuilding the GIF.',
      '  --onboarding-stills    Refresh only the setup and Family Profiles screenshots.',
      '  --width <px>           Output width in pixels (default: 1920).',
      '  --height <px>          Output height in pixels (default: 1080).',
      '  --scale <factor>       Supersampling deviceScaleFactor for CDP capture (default: 1.5).',
      '  --browser <path>       Explicit Chrome/Chromium/Edge binary path.',
      '  --python <bin>         Explicit Python 3 executable with Pillow installed.',
      '  -h, --help             Show this help message.',
      '',
    ].join('\n')
  );
}

function parseArgs(argv) {
  const opts = {
    libraryDirs: [],
    outputDir: DEFAULT_OUTPUT_DIR,
    width: 1920,
    height: 1080,
    scale: 1.5,
    browser: process.env.CHROME_BIN || '',
    python: process.env.PYTHON_BIN || '',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      printHelp();
      process.exit(0);
    } else if (arg === '--readme-stills') {
      opts.readmeStills = true;
    } else if (arg === '--onboarding-stills') {
      opts.readmeStills = true;
      opts.onboardingOnly = true;
    } else if (/^--(library|output)-dir(?:=|$)/.test(arg)) {
      const [flag] = arg.split('=', 1);
      const value = arg === flag ? argv[++i] : arg.slice(flag.length + 1);
      if (!value?.trim() || value.startsWith('--')) {
        throw new Error(`${flag} requires a directory path`);
      }
      if (flag === '--library-dir') opts.libraryDirs.push(path.resolve(value));
      else opts.outputDir = path.resolve(value);
    } else if (arg === '--width') {
      opts.width = Number(argv[++i]);
    } else if (arg.startsWith('--width=')) {
      opts.width = Number(arg.slice('--width='.length));
    } else if (arg === '--height') {
      opts.height = Number(argv[++i]);
    } else if (arg.startsWith('--height=')) {
      opts.height = Number(arg.slice('--height='.length));
    } else if (arg === '--scale') {
      opts.scale = Number(argv[++i]);
    } else if (arg.startsWith('--scale=')) {
      opts.scale = Number(arg.slice('--scale='.length));
    } else if (arg === '--browser') {
      opts.browser = argv[++i] || '';
    } else if (arg.startsWith('--browser=')) {
      opts.browser = arg.slice('--browser='.length);
    } else if (arg === '--python') {
      opts.python = argv[++i] || '';
    } else if (arg.startsWith('--python=')) {
      opts.python = arg.slice('--python='.length);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!Number.isInteger(opts.width) || opts.width < 640 || opts.width > 3840) {
    throw new Error(`Invalid --width: ${opts.width}`);
  }
  if (!Number.isInteger(opts.height) || opts.height < 480 || opts.height > 2160) {
    throw new Error(`Invalid --height: ${opts.height}`);
  }
  if (!Number.isFinite(opts.scale) || opts.scale < 1 || opts.scale > 3) {
    throw new Error(`Invalid --scale: ${opts.scale}`);
  }
  return opts;
}

function findBrowser(explicit) {
  const candidates = explicit
    ? [explicit]
    : process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            'google-chrome',
            'chromium',
          ]
        : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'msedge'];

  for (const candidate of candidates) {
    if (path.isAbsolute(candidate)) {
      if (fs.existsSync(candidate)) return candidate;
    } else {
      const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8', timeout: 5000 });
      if (probe.status === 0) return candidate;
    }
  }
  throw new Error(
    'Missing headless browser binary. Install Google Chrome or Microsoft Edge, or pass --browser <path> / CHROME_BIN.'
  );
}

function findPythonWithPillow(explicit) {
  const candidates = explicit
    ? [explicit]
    : process.platform === 'win32'
      ? ['python', 'py', 'python3']
      : ['python3', 'python'];
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['-c', 'import PIL; from PIL import Image; print(PIL.__version__)'], {
      encoding: 'utf8',
      timeout: 8000,
    });
    if (probe.status === 0) return bin;
  }
  throw new Error(
    'Missing Python 3 with Pillow (PIL). Install Pillow (`pip install Pillow`) or pass --python <path>.'
  );
}


// ---------------------------------------------------------------------------
// Real local --library-dir scanner
// ---------------------------------------------------------------------------

function resolveOutputPath(dir) {
  const missing = [];
  while (true) {
    try {
      return path.join(fs.realpathSync(dir), ...missing);
    } catch (err) {
      const parent = path.dirname(dir);
      if (err.code !== 'ENOENT' || parent === dir) throw err;
      missing.unshift(path.basename(dir));
      dir = parent;
    }
  }
}

function validateOutputDir({ libraryDirs, outputDir }) {
  if (!libraryDirs.length) return;
  const output = resolveOutputPath(outputDir);
  for (const dir of libraryDirs) {
    // path.relative compares Windows paths case-insensitively.
    const relative = path.relative(fs.realpathSync(dir), output);
    if (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep)) {
      throw new Error(`--output-dir must be outside --library-dir: ${dir}`);
    }
  }
}

function slugify(value) {
  return (
    String(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'game'
  );
}

function walkGameDirectory(gameDir, maxFiles = 250) {
  let sizeBytes = 0;
  let fileCount = 0;
  let latestMtimeMs = 0;
  const files = [];
  let coverPath = null;
  let coverRank = 0;
  const stack = [''];

  while (stack.length > 0) {
    const relDir = stack.pop();
    const absDir = relDir ? path.join(gameDir, relDir) : gameDir;
    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const relPath = relDir ? `${relDir}/${entry.name}` : entry.name;
      const absPath = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        stack.push(relPath);
      } else if (entry.isFile()) {
        try {
          const st = fs.statSync(absPath);
          sizeBytes += st.size;
          fileCount += 1;
          if (st.mtimeMs > latestMtimeMs) latestMtimeMs = st.mtimeMs;
          if (/\.(png|jpe?g|webp|gif)$/i.test(entry.name)) {
            const named = /^(cover|folder)\.[^.]+$/i.test(entry.name);
            const rank = named ? (relDir ? 2 : 3) : 1;
            if (rank > coverRank) {
              coverRank = rank;
              coverPath = absPath;
            }
          }
          if (files.length < maxFiles) {
            files.push({ path: relPath, sizeBytes: st.size, absPath });
          }
        } catch {
          // Ignore unreadable individual file
        }
      }
    }
  }
  return { sizeBytes, fileCount, latestMtimeMs, files, coverPath };
}

function scanRealLibraryDirs(libraryDirs) {
  const libraries = [];
  const games = [];
  const usedIds = new Set();

  for (let idx = 0; idx < libraryDirs.length; idx++) {
    const dir = libraryDirs[idx];
    if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
      throw new Error(`--library-dir does not exist or is not a directory: ${dir}`);
    }
    const libName = path.basename(dir) || `Library ${idx + 1}`;
    const libId = `${slugify(libName)}-${idx + 1}`;
    const entries = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
      .sort((a, b) => a.name.localeCompare(b.name));

    let countForLib = 0;
    for (const entry of entries) {
      const gameDir = path.join(dir, entry.name);
      const baseId = slugify(entry.name);
      let id = baseId;
      let suffix = 2;
      while (usedIds.has(id)) id = `${baseId}-${suffix++}`;
      usedIds.add(id);

      const stats = walkGameDirectory(gameDir);
      const { coverPath } = stats;

      games.push({
        id,
        libraryID: libId,
        idPersisted: true,
        name: entry.name,
        sizeBytes: stats.sizeBytes,
        hasCover: Boolean(coverPath),
        coverSource: coverPath ? 'folder' : '',
        coverFilePath: coverPath,
        path: `/library/${libName}/${entry.name}`,
        location: libName,
        fileCount: stats.fileCount,
        addedAt: new Date(stats.latestMtimeMs || Date.now()).toISOString(),
        favorite: false,
        files: stats.files,
      });
      countForLib += 1;
    }

    libraries.push({
      id: libId,
      name: libName,
      location: dir.replace(/\\/g, '/'),
      state: 'healthy',
      games: countForLib,
    });
  }

  if (games.length === 0) {
    throw new Error(
      `No game subfolders found inside ${libraryDirs.join(', ')}. Point --library-dir at a folder containing one subfolder per game.`
    );
  }

  // Mark up to 4 covered games as favorites for the showcase
  let favs = 0;
  for (const g of games) {
    if (g.hasCover && favs < 4) {
      g.favorite = true;
      favs += 1;
    }
  }
  if (favs === 0) {
    for (const g of games.slice(0, Math.min(3, games.length))) g.favorite = true;
  }

  return { libraries, games };
}

// ---------------------------------------------------------------------------
// Minimal CDP Browser Controller (uses --remote-debugging-pipe like live-browser.cjs)
// ---------------------------------------------------------------------------

class CdpSession {
  constructor(browserBin, profileDir) {
    this.proc = spawn(
      browserBin,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--hide-scrollbars',
        '--mute-audio',
        '--remote-debugging-pipe',
        `--user-data-dir=${profileDir}`,
        'about:blank',
      ],
      {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'],
      }
    );
    this.pending = new Map();
    this.proc.on('error', (err) => this._fail(err));
    this.exited = new Promise((resolve) => {
      const onExit = (code, signal) => {
        this._fail(new Error(`Browser exited (${signal || code})`));
        resolve();
      };
      this.proc.once('exit', onExit);
      this.proc.once('close', onExit);
    });
    for (const pipe of [this.proc.stdio[3], this.proc.stdio[4]]) {
      pipe.on('error', (err) => this._fail(err));
      pipe.on('close', () => this._fail(new Error('CDP pipe closed')));
    }
    this.nextId = 0;
    this.buffer = '';
    this.proc.stdio[4].on('data', (chunk) => {
      this.buffer += chunk.toString('utf8');
      let end;
      while ((end = this.buffer.indexOf('\0')) >= 0) {
        const raw = this.buffer.slice(0, end);
        this.buffer = this.buffer.slice(end + 1);
        if (raw) this._onMessage(raw);
      }
    });
  }

  _fail(err) {
    if (this.failure) return;
    this.failure = err;
    for (const req of this.pending.values()) {
      clearTimeout(req.timer);
      req.reject(err);
    }
    this.pending.clear();
  }

  _onMessage(raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (msg.id && this.pending.has(msg.id)) {
      const req = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      clearTimeout(req.timer);
      if (msg.error) req.reject(new Error(`${req.method}: ${JSON.stringify(msg.error)}`));
      else req.resolve(msg.result);
    }
  }

  send(method, params = {}, sessionId = undefined) {
    return new Promise((resolve, reject) => {
      if (this.failure) return reject(this.failure);
      const id = ++this.nextId;
      const payload = JSON.stringify({ id, method, params, sessionId });
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP request timed out after 30s: ${method}`));
      }, 30000);
      this.pending.set(id, { resolve, reject, method, timer });
      try {
        this.proc.stdio[3].write(payload + '\0', (err) => {
          if (err) this._fail(err);
        });
      } catch (err) {
        this._fail(err);
      }
    });
  }

  async newPage({ width, height, scale = 2 }) {
    const { browserContextId } = await this.send('Target.createBrowserContext', { disposeOnDetach: true });
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    await this.send('Page.enable', {}, sessionId);
    await this.send('Runtime.enable', {}, sessionId);
    const page = { browserContextId, targetId, sessionId };
    await this.setViewport(page, { width, height, scale });
    return page;
  }

  async setViewport(page, { width, height, scale }) {
    // Match the actual window to the emulated viewport. Onboarding uses their
    // ratio to account for browser zoom; Chrome's default 780px window distorts it.
    const { windowId } = await this.send('Browser.getWindowForTarget', { targetId: page.targetId });
    await this.send('Browser.setWindowBounds', { windowId, bounds: { width, height } });
    await this.send(
      'Emulation.setDeviceMetricsOverride',
      {
        width,
        height,
        deviceScaleFactor: scale,
        mobile: false,
        screenWidth: width,
        screenHeight: height,
      },
      page.sessionId
    );
  }

  async eval(sessionId, expression) {
    const res = await this.send(
      'Runtime.evaluate',
      {
        expression,
        awaitPromise: true,
        returnByValue: true,
      },
      sessionId
    );
    if (res.exceptionDetails) {
      throw new Error(`Browser eval failed: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(sessionId, predicateExpr, label = 'condition', timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        const ok = await this.eval(sessionId, predicateExpr);
        if (ok) return ok;
      } catch {
        if (this.failure) throw this.failure;
        // Ignore transient execution-context teardown during Page.navigate commit
      }
      await delay(60);
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  async moveMouse(sessionId, x, y) {
    await this.send(
      'Input.dispatchMouseEvent',
      {
        type: 'mouseMoved',
        x: Math.round(x),
        y: Math.round(y),
      },
      sessionId
    );
  }

  async screenshot(sessionId, outFile) {
    const { data } = await this.send(
      'Page.captureScreenshot',
      {
        format: 'png',
        optimizeForSpeed: true,
        captureBeyondViewport: false,
      },
      sessionId
    );
    fs.writeFileSync(outFile, Buffer.from(data, 'base64'));
  }

  async closePage(page) {
    if (page?.browserContextId) {
      await this.send('Target.disposeBrowserContext', { browserContextId: page.browserContextId }).catch(() => {});
    }
  }

  async close() {
    this._fail(new Error('CDP session closed'));
    if (!this.proc.pid || this.proc.exitCode !== null || this.proc.signalCode !== null) return;
    this.proc.kill('SIGTERM');
    const force = setTimeout(() => this.proc.kill('SIGKILL'), 2000);
    let deadline;
    try {
      await Promise.race([
        this.exited,
        new Promise((_, reject) => {
          deadline = setTimeout(() => reject(new Error('Browser did not exit after SIGKILL')), 5000);
        }),
      ]);
    } finally {
      clearTimeout(force);
      clearTimeout(deadline);
    }
  }
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function buildDefaultShowcaseModel() {
  const catalog = require('./demo/catalog.json');
  const libraries = [];
  const now = Date.now();
  const games = catalog.map((game) => {
    const { id, name, libraryID, libraryName, folder, sizeBytes, daysAgo, favorite, kidFriendly } = game;
    let library = libraries.find((item) => item.id === libraryID);
    if (!library) {
      library = { id: libraryID, name: libraryName, location: folder.slice(0, folder.lastIndexOf('/')),
        state: 'healthy', games: 0 };
      libraries.push(library);
    }
    library.games++;
    const coverFilePath = path.join(__dirname, 'demo', 'covers', id + '.webp');
    fs.accessSync(coverFilePath, fs.constants.R_OK);
    const files = game.files.map(([file, bytes]) => ({
      path: file, sizeBytes: bytes, absPath: file === 'cover.webp' ? coverFilePath : null,
    }));
    return {
      id, name, libraryID, idPersisted: true, path: folder, location: libraryName,
      sizeBytes, files, fileCount: files.length, favorite, kidFriendly,
      hasCover: true, coverSource: 'folder', coverFilePath,
      addedAt: new Date(now - daysAgo * 86400000).toISOString(),
    };
  });
  return { libraries, games };
}

// ---------------------------------------------------------------------------
// Ephemeral local GameShelf HTTP server serving real `web/` + API endpoints
// ---------------------------------------------------------------------------

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function startShowcaseServer(model) {
  const { libraries, games } = model;
  const editedCovers = new Map();
  const checkedAt = new Date(Date.now() - 42000).toISOString();

  const guardians = ['Shannon', 'Alex'].map((name, i) => ({ id: 'guardian-' + (i + 1), name }));
  const profiles = guardians.map(({ id, name }) => ({
    id: name.toLowerCase(), nickname: name,
    avatar: id === 'guardian-1' ? 'builtin:ember-knight' : 'builtin:frost-guardian',
    guardianID: id, usesGuardianPIN: true, pinRequired: true, hasSavedPIN: true,
    roles: ['administrator'], allLibraries: true, libraries: [], allGames: true, games: [],
    preferences: {
      theme: 'classic', 'favorites-first': 'true', 'favorite-stars-only': 'true',
      'show-list-images': 'true', 'playlist-enabled': 'true', 'card-depth': 'true',
      'dynamic-scale': 'false', 'ui-scale': '0.8',
    },
    favorites: Object.fromEntries(games.filter(g => g.favorite).map(g => [g.id, true])),
  }));
  const children = [
    ['Maya', 'kid-dragon-friend', 'spring'],
    ['Leo', 'kid-robot-builder', 'retro'],
    ['Elena', 'kid-cosmic-cat', 'cosmos'],
    ['Finn', 'kid-snow-fox', 'winter'],
  ];
  children.forEach(([nickname, portrait, theme], index) => {
    const library = libraries[index % libraries.length];
    const allowed = games.filter(g => g.kidFriendly && g.libraryID === library.id);
    profiles.push({
      id: nickname.toLowerCase(), nickname, avatar: 'builtin:' + portrait, roles: ['child'],
      pinRequired: false, allLibraries: false, libraries: [library.id],
      allGames: false, games: allowed.map(g => g.id), preferences: { theme }, favorites: {},
    });
  });

  let activeProfile = null;
  let serverSettings = {
    rootDir: '/library',
    rootDirs: ['/library'],
    dataDir: '/data',
    refreshInterval: '168h',
    setupCompleted: true,
    setupStatus: 'completed',
    health: { enabled: true, intervalSeconds: 300 },
    sources: libraries.filter(l => l.location.startsWith('smb://')).map((l) => ({
      id: l.id,
      name: l.name,
      protocol: 'smb',
      url: l.location,
      boundaryConfirmed: true,
    })),
  };

  function sendJson(res, data, status = 200) {
    const body = Buffer.from(JSON.stringify(data));
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
    });
    res.end(body);
  }

  function readBody(req) {
    return new Promise((resolve) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks)));
    });
  }

  const server = http.createServer(async (req, res) => {
    const parsed = new URL(req.url, 'http://127.0.0.1');
    const pathname = parsed.pathname;

    if (pathname === '/api/version') {
      return sendJson(res, { channel: 'stable', version: 'v2.2.0' });
    }
    if (pathname === '/api/setup') {
      const setup = model.showSetup === true;
      return sendJson(res, { required: setup, mounts: ['/library'], port: 8080,
        settings: setup ? { ...serverSettings, setupCompleted: false, setupStatus: 'pending', rootDir: '', rootDirs: [], sources: [] } : serverSettings });
    }
    if (pathname === '/api/source-status') {
      return sendJson(res, { busy: false, sources: [] });
    }
    if (pathname === '/api/settings-events') {
      await readBody(req);
      return sendJson(res, { saved: true });
    }
    if (pathname === '/api/access') {
      return sendJson(res, {
        configured: true,
        guardians,
        policy: { rules: {}, remember: { enabled: true, minutes: 15 } },
        levels: { theme: 'basic', admin: 'basic', libraryManager: 'basic', logs: 'basic' },
        groups: {
          theme: 'Appearance',
          admin: 'Shelf Management',
          libraryManager: 'Shelf Management',
          settings: 'Settings access',
        },
        actions: {
          admin: 'Family Controls',
          settings: 'Settings menu',
          libraryManager: 'Library Manager',
          theme: 'Theme',
          covers: 'Edit covers',
          health: 'Configure health monitoring',
          healthView: 'View Library Health',
        },
        grants: {},
      });
    }
    if (pathname === '/api/access/enter') {
      await readBody(req);
      return sendJson(res, {
        lease: 'showcase-lease',
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
        gates: { settings: true, advanced: true, libraryManager: true, admin: true, health: true, healthView: true },
      });
    }
    if (pathname === '/api/access/leave') {
      await readBody(req);
      res.writeHead(204);
      return res.end();
    }
    if (pathname === '/api/profiles') {
      return sendJson(res, {
        enabled: true,
        needsProfile: !activeProfile,
        active: activeProfile && model.readmeOnboarding ? { ...activeProfile,
          preferences: { ...activeProfile.preferences, 'ui-scale': '1' } } : activeProfile,
        guardians,
        profiles,
        roleNames: { administrator: 'Guardian', adult: 'Adult', child: 'Child' },
        roleColors: { administrator: '#ffc34f', adult: '#70b8ff', child: '#65d98c' },
        roles: {
          administrator: { id: 'administrator', name: 'Guardian', rules: {} },
          adult: { id: 'adult', name: 'Adult', rules: {} },
          child: { id: 'child', name: 'Child', rules: {} },
        },
        libraries: libraries.map((l) => ({ id: l.id, name: l.name, location: l.location })),
      });
    }
    if (pathname === '/api/profiles/login' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const found = profiles.find((p) => p.id === body.id) || profiles[0];
      activeProfile = found;
      return sendJson(res, { profile: found, changeRequired: false, showTour: false });
    }
    if (pathname === '/api/profiles/logout' && req.method === 'POST') {
      activeProfile = null;
      res.writeHead(204);
      return res.end();
    }
    if (pathname === '/api/profiles/catalog') {
      return sendJson(
        res,
        games.map((g) => ({ id: g.id, name: g.name, library: g.libraryID }))
      );
    }
    if (pathname === '/api/server-settings') {
      if (req.method === 'PUT') {
        serverSettings = { ...serverSettings, ...JSON.parse((await readBody(req)).toString('utf8') || '{}') };
        return sendJson(res, { settings: serverSettings });
      }
      return sendJson(res, serverSettings);
    }
    if (pathname === '/api/libraries') {
      return sendJson(
        res,
        libraries.map((l) => ({ id: l.id, name: l.name, state: l.state, games: l.games }))
      );
    }
    if (pathname === '/api/health') {
      return sendJson(res, {
        state: 'healthy',
        checking: false,
        options: serverSettings.health,
        sources: libraries.map((l) => ({
          id: l.id,
          name: l.name,
          location: l.location,
          state: l.state,
          message: 'Location is readable',
          games: l.games,
          lastChecked: checkedAt,
          lastSuccess: checkedAt,
        })),
        events: libraries.map((l) => ({
          id: l.id,
          name: l.name,
          state: l.state,
          message: 'Location is readable',
          at: checkedAt,
        })),
      });
    }
    if (pathname === '/api/health/check') {
      return sendJson(res, { checking: false }, 202);
    }
    if (pathname === '/api/games') {
      return sendJson(
        res,
        games.map(({ coverFilePath, files, ...publicGame }) => publicGame)
      );
    }
    if (pathname === '/api/stats') {
      return sendJson(res, {
        gameCount: games.length,
        fileCount: games.reduce((sum, g) => sum + g.fileCount, 0),
        totalSizeBytes: games.reduce((sum, g) => sum + g.sizeBytes, 0),
        coveredGameCount: games.filter((g) => g.hasCover).length,
        lastIndexedAt: checkedAt,
      });
    }
    if (pathname.startsWith('/api/game-files/')) {
      const id = decodeURIComponent(pathname.slice('/api/game-files/'.length));
      const game = games.find((g) => g.id === id);
      if (!game) return sendJson(res, { message: 'Not found' }, 404);
      return sendJson(res, {
        files: game.files.map((f) => ({ path: f.path, sizeBytes: f.sizeBytes })),
        truncated: false,
      });
    }
    if (pathname.startsWith('/api/favorite/') && req.method === 'POST') {
      const id = decodeURIComponent(pathname.slice('/api/favorite/'.length));
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const game = games.find((g) => g.id === id);
      if (game) game.favorite = Boolean(body.favorite);
      return sendJson(res, { id, favorite: Boolean(game?.favorite) });
    }
    if (pathname.startsWith('/api/cover-fit/') && req.method === 'POST') {
      const id = decodeURIComponent(pathname.slice('/api/cover-fit/'.length));
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      return sendJson(res, { id, coverStretch: body.stretch });
    }
    if (pathname.startsWith('/api/covers/') && req.method === 'POST') {
      const id = decodeURIComponent(pathname.slice('/api/covers/'.length));
      const buf = await readBody(req);
      if (buf.length > 0) editedCovers.set(id, buf);
      return sendJson(res, { saved: true, id });
    }
    if (pathname.startsWith('/api/cover-source/')) {
      const id = decodeURIComponent(pathname.slice('/api/cover-source/'.length));
      const game = games.find((g) => g.id === id);
      const reqRel = parsed.searchParams.get('path') || '';
      const foundFile = game?.files.find((f) => f.path === reqRel && f.absPath) || null;
      const fileToSend = foundFile?.absPath || game?.coverFilePath;
      if (fileToSend && fs.existsSync(fileToSend)) {
        const ext = path.extname(fileToSend).toLowerCase();
        const data = fs.readFileSync(fileToSend);
        res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'image/png', 'Content-Length': data.length });
        return res.end(data);
      }
      res.writeHead(404);
      return res.end();
    }
    if (pathname.startsWith('/covers/')) {
      const id = decodeURIComponent(pathname.slice('/covers/'.length));
      if (editedCovers.has(id)) {
        const buf = editedCovers.get(id);
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': buf.length });
        return res.end(buf);
      }
      const game = games.find((g) => g.id === id);
      if (game?.coverFilePath && fs.existsSync(game.coverFilePath)) {
        const ext = path.extname(game.coverFilePath).toLowerCase();
        const buf = fs.readFileSync(game.coverFilePath);
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'image/png',
          'Content-Length': buf.length,
          'Cache-Control': 'public, max-age=300',
        });
        return res.end(buf);
      }
      const fallback = fs.readFileSync(path.join(WEB_DIR, 'placeholder.png'));
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': fallback.length });
      return res.end(fallback);
    }

    // Serve real static frontend assets from web/
    const relAsset = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const safePath = path.resolve(WEB_DIR, relAsset);
    if (!safePath.startsWith(WEB_DIR + path.sep) && safePath !== path.join(WEB_DIR, 'index.html')) {
      res.writeHead(403);
      return res.end();
    }
    if (!fs.existsSync(safePath) || !fs.statSync(safePath).isFile() || safePath.endsWith('.go')) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const ext = path.extname(safePath).toLowerCase();
    const content = fs.readFileSync(safePath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': content.length,
    });
    return res.end(content);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

// ---------------------------------------------------------------------------
// Choose smart search query that matches 3-6 titles in any library
// ---------------------------------------------------------------------------

function chooseSearchQuery(games) {
  if (games.some(g => g.id === 'star-wars-jedi-survivor')) return 'jedi';
  const candidates = ['co', 'st', 'ar', 'an', 're', 'da', 'ch', 'ma', 'in', 'or'];
  for (const cand of candidates) {
    const hits = games.filter((g) => g.name.toLowerCase().includes(cand)).length;
    if (hits >= 3 && hits <= 7) return cand;
  }
  const sample = (games[0]?.name || 'ga').replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toLowerCase();
  return sample || 'a';
}

function chooseShowcaseHero(games) {
  const preferred = ['star-wars-knights-of-the-old-republic', 'star-wars-knights-of-the-old-republic-ii',
    'star-wars-battlefront-ii-2005', 'star-wars-battlefront-2004'];
  const hero = preferred.map(id => games.find(game => game.id === id && game.hasCover)).find(Boolean)
    || games.find(game => /star wars/i.test(game.name) && game.hasCover);
  if (!hero) throw Error('Single-game showcase media requires a covered Star Wars title, preferably KOTOR or classic Battlefront.');
  return hero;
}

// ---------------------------------------------------------------------------
// Storyboard capture across real GameShelf v2.2.0 UI flows
// ---------------------------------------------------------------------------

async function captureShowcaseFrames(cdp, baseUrl, model, rawDir, opts) {
  // Keep the six-column shelf and six portraits at the same visual scale.
  // Chrome rasterizes the UI at 2304x1296 before the final 1080p downsample.
  const width = Math.min(opts.width, 1536);
  const height = Math.round(width * opts.height / opts.width);
  const page = await cdp.newPage({ width, height, scale: Math.max(opts.scale, opts.width / width) });
  const frames = [];
  const stills = {};
  const themeQuadFrames = {};
  let frameIndex = 0;

  const run = expression => cdp.eval(page.sessionId, expression);
  async function click(id) {
    await run(`document.getElementById(${JSON.stringify(id)}).click()`);
    await delay(350);
  }

  async function snap(scene, durationMs, tag = null) {
    if (frames.at(-1)?.scene !== scene) process.stdout.write(`Capturing ${scene}\n`);
    const file = path.join(rawDir, `frame_${String(frameIndex++).padStart(4, '0')}.png`);
    await cdp.screenshot(page.sessionId, file);
    frames.push({ file, scene, duration: durationMs });
    if (tag) stills[tag] = file;
    return file;
  }

  async function centerOf(selector) {
    return cdp.eval(
      page.sessionId,
      `(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
      })()`
    );
  }

  try {
    const heroGame = chooseShowcaseHero(model.games);
    const playlistIds = model.games.slice(0, Math.min(3, model.games.length)).map((g) => g.id);
    const searchTerm = chooseSearchQuery(model.games);

    // Pre-seed localStorage before app scripts execute on load
    await cdp.send(
      'Page.addScriptToEvaluateOnNewDocument',
      {
        source: `
          if (sessionStorage.getItem('gs_showcase_login') && !sessionStorage.getItem('gs_showcase_seeded')) {
            localStorage.clear();
            localStorage.setItem('gameshelf:active-profile', 'shannon');
            localStorage.setItem('gameshelf:theme', 'classic');
            localStorage.setItem('gameshelf:favorites-first', 'true');
            localStorage.setItem('gameshelf:favorites-order-decided', 'true');
            localStorage.setItem('gameshelf:favorite-stars-only', 'true');
            localStorage.setItem('gameshelf:show-list-images', 'true');
            localStorage.setItem('gameshelf:playlist-enabled', 'true');
            localStorage.setItem('gameshelf:animate-tiles', 'false');
            localStorage.setItem('gameshelf:animation-speed', '1');
            localStorage.setItem('gameshelf:dynamic-scale', 'false');
            localStorage.setItem('gameshelf:ui-scale', '0.8');
            localStorage.setItem('gameshelf:cart', ${JSON.stringify(JSON.stringify(playlistIds))});
            localStorage.setItem('gameshelf:playlist-profile:shannon', ${JSON.stringify(JSON.stringify(playlistIds))});
            sessionStorage.setItem('gameshelf:profile-context', 'shannon');
            sessionStorage.setItem('gs_showcase_seeded', '1');
          }
        `,
      },
      page.sessionId
    );

    // Use the README icon against the Classic navy and amber palette.
    const icon = fs.readFileSync(path.join(DEFAULT_OUTPUT_DIR, 'gameshelf_icon.png')).toString('base64');
    await run(`(async () => {
      document.body.innerHTML = '<img width="176"><h1>GameShelf <span>v2.2</span></h1><div>Your games. Your shelf.</div>';
      const style = document.createElement('style');
      style.textContent = 'body{margin:0;height:100vh;display:grid;place-content:center;justify-items:center;background:radial-gradient(ellipse at 50% 42%,#1c2b45,#0b1220 72%);color:#edf3ff;font:30px system-ui}h1{margin:18px 0 6px;font-size:76px;letter-spacing:-2px}span{color:#ffbf48}div{color:#c2cfe2;letter-spacing:1px}';
      document.head.append(style);
      document.images[0].src = 'data:image/png;base64,${icon}';
      await document.images[0].decode();
    })()`);
    await snap('intro', 1900);
    await cdp.send('Page.navigate', { url: baseUrl + '/' }, page.sessionId);
    await cdp.waitFor(page.sessionId, `document.readyState === 'complete' && location.protocol === 'http:'`, 'sign-in page');
    // The signed-out wallpaper has its own decorative cases. Keep only its glow.
    await run(`document.head.appendChild(document.createElement('style')).textContent =
      '.gs-onboarding-ambient i,#app-tooltip,#notification-banner{display:none!important}'`);

    // Capture the initial sign-in screen before any shelf data is requested.
    await cdp.waitFor(page.sessionId, `document.querySelector('#profile-picker[open]') &&
      document.querySelectorAll('#profile-picker-list .gs-profile-tile').length === 6`, 'signed-out picker');
    await delay(400);
    await run(`(async () => {
      const tiles = [...document.querySelectorAll('#profile-picker-list .gs-profile-tile')];
      if (document.querySelector('.gs-card') || !document.querySelector('#profile-picker-close').hidden)
        throw Error('Expected a signed-out picker without shelf cards');
      if (new Set(tiles.map(tile => tile.querySelector('img').src)).size !== 6)
        throw Error('Expected six distinct portraits');
      await Promise.all(tiles.map(tile => tile.querySelector('img').decode()));
      if (innerWidth >= 1280 && new Set(tiles.map(tile => tile.offsetTop)).size !== 1)
        throw Error('Family portraits wrapped');
    })()`);
    await cdp.moveMouse(page.sessionId, 40, 40);
    await delay(120);
    await snap('profiles', 1800, 'profiles');

    const firstTile = await centerOf('#profile-picker-list .gs-profile-tile');
    if (firstTile) {
      await cdp.moveMouse(page.sessionId, firstTile.x, firstTile.y);
      await delay(140);
      await snap('profiles', 550);
    }
    // Sign in through the fixture endpoint and boot a fresh Guardian shelf.
    await cdp.moveMouse(page.sessionId, 20, 200);
    await run(`(async () => {
      const response = await fetch('/api/profiles/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'shannon' }),
      });
      if (!response.ok) throw Error('Showcase login failed');
      sessionStorage.setItem('gs_showcase_login', '1');
    })()`);
    await cdp.send('Page.reload', {}, page.sessionId);
    await delay(200);
    // Wait for boot screen dismissal, cards decoded, and profile switcher avatar ready
    await cdp.waitFor(
      page.sessionId,
      `(() => {
        if (document.readyState !== 'complete') return false;
        if (document.body.classList.contains('gs-booting')) return false;
        const covers = [...document.querySelectorAll('.gs-card .gs-cover-image')];
        if (!covers.length) return false;
        for (const img of covers) {
          if (img.loading === 'lazy') img.loading = 'eager';
        }
        const imgs = [...covers, document.getElementById('gs-logo-icon'), ...document.querySelectorAll('#profile-switcher img')].filter(Boolean);
        return imgs.every(img => img.complete && img.naturalWidth > 0);
      })()`,
      'GameShelf shelf boot',
      20000
    );
    await cdp.eval(page.sessionId, `window.GameShelfLibraryView?.refresh ? window.GameShelfLibraryView.refresh() : null`);
    await delay(300);

    await run(`document.head.appendChild(document.createElement('style')).textContent =
      '#app-tooltip,#notification-banner{display:none!important}'`);

    // SCENE 2: Library Grid + Favorites Pinned + Library View + Health Badge
    if (width === 1536 && !opts.libraryDirs.length) {
      const columns = await run(`getComputedStyle(document.querySelector('.gs-grid')).gridTemplateColumns.split(' ').length`);
      if (columns !== 6) throw Error('Expected six shelf columns, got ' + columns);
    }
    const classicFullFile = await snap('library-grid', 1500);
    themeQuadFrames.classic = classicFullFile;

    const heroCardPos = await centerOf(`.gs-card[data-id="${heroGame.id}"]`);
    if (heroCardPos) {
      await cdp.moveMouse(page.sessionId, heroCardPos.x, heroCardPos.y);
      await delay(180);
      await snap('library-grid', 700);
    }

    await cdp.moveMouse(page.sessionId, 16, 220);
    // Open Sort & Library View selector showing cached online health per library
    await click('sort-button');
    await snap('library-grid', 950);
    if (model.libraries.length > 1) {
      // Edge labels cached status as text. Pair it with the same status dot
      // used by Library Health, including when the menu rebuilds after a click.
      await run(`(() => {
        const list = document.querySelector('#library-view-select');
        function showHealth() {
          for (const label of list.querySelectorAll('small')) {
            if (!label.textContent.startsWith('Online')) continue;
            label.classList.add('gs-health-badge');
            label.style.display = 'flex';
            label.dataset.state = 'healthy';
          }
        }
        new MutationObserver(showHealth).observe(list, { childList: true });
        showHealth();
      })()`);
      await click('library-view');
      await snap('library-grid', 1300, 'library');
      for (const index of [1, 2]) {
        await run(`document.querySelector('#library-view-select').children[${index}].click()`);
        await delay(350);
        await cdp.waitFor(page.sessionId, `!document.querySelector('#library-menu').hidden`, 'open library menu');
        await snap('library-grid', 900);
      }
      await run(`document.querySelector('#library-view-select').firstElementChild.click()`);
    } else {
      stills.library = classicFullFile;
    }

    // Close Sort menu and open Library Health status dialog showing green health badges
    await click('sort-button');
    await click('open-library-health');
    await cdp.waitFor(
      page.sessionId,
      `document.querySelectorAll('#health-sources .gs-health-badge[data-state]').length > 0`,
      'Library Health badges',
      5000
    );
    await delay(140);
    await snap('library-health', 1250);
    await cdp.eval(page.sessionId, `document.getElementById('health-dialog')?.close()`);
    await delay(200);

    // -----------------------------------------------------------------------
    // SCENE 3: List View (with Cover Thumbnails) & Live Search
    // -----------------------------------------------------------------------
    await cdp.eval(page.sessionId, `document.getElementById('view-toggle').click()`);
    await delay(260);
    await cdp.waitFor(
      page.sessionId,
      `(() => {
        const covers = [...document.querySelectorAll('.gs-card .gs-cover-image')];
        for (const img of covers) {
          if (img.loading === 'lazy') img.loading = 'eager';
        }
        return covers.every(img => img.complete && img.naturalWidth > 0);
      })()`,
      'List view cover thumbnails',
      8000
    );
    const firstListRow = await centerOf('.gs-grid.list-view .gs-card');
    if (firstListRow) {
      await cdp.moveMouse(page.sessionId, firstListRow.x, firstListRow.y);
      await delay(140);
    }
    await snap('list-view', 950);

    for (let i = 1; i <= searchTerm.length; i++) {
      const partial = searchTerm.slice(0, i);
      await cdp.eval(
        page.sessionId,
        `(() => {
          const input = document.getElementById('search-input');
          input.focus();
          input.value = ${JSON.stringify(partial)};
          input.dispatchEvent(new Event('input', { bubbles: true }));
        })()`
      );
      await delay(150);
      const topVisibleRow = await cdp.eval(
        page.sessionId,
        `(() => {
          const card = [...document.querySelectorAll('.gs-grid.list-view .gs-card')].find(el => el.style.display !== 'none');
          if (!card) return null;
          const r = card.getBoundingClientRect();
          return { x: r.left + r.width * 0.45, y: r.top + r.height / 2 };
        })()`
      );
      if (topVisibleRow) {
        await cdp.moveMouse(page.sessionId, topVisibleRow.x, topVisibleRow.y);
        await delay(90);
      }
      await snap('list-view', i === searchTerm.length ? 1150 : 320);
    }

    // Clear search and return to Grid View
    await cdp.moveMouse(page.sessionId, 16, 220);
    await cdp.eval(
      page.sessionId,
      `(() => {
        document.getElementById('clear-search')?.click();
        document.getElementById('search-input').blur();
        document.getElementById('view-toggle').click();
      })()`
    );
    await delay(260);

    // -----------------------------------------------------------------------
    // SCENE 4: Animated Dice Card Shuffle picking Hero Game
    // -----------------------------------------------------------------------
    // Scrub the real CSS keyframes independently of screenshot latency. Hold the
    // deck's completion callback until the final cut, then let the app settle.
    await run(`(() => {
      const random = Math.random, timer = window.setTimeout;
      const pool = rollPools().all;
      const index = pool.findIndex(g => g.id === ${JSON.stringify(heroGame.id)});
      const picks = [(index + .5) / pool.length, .45];
      Math.random = () => picks.shift() ?? random();
      window.setTimeout = (callback, ms, ...args) => {
        if (callback.name !== 'showFinalGame') return timer(callback, ms, ...args);
        window.finishShuffle = callback;
      };
      try { document.getElementById('random-game').click(); }
      finally { Math.random = random; window.setTimeout = timer; }
      window.deckMotion = [...document.querySelectorAll('.gs-shuffle-face,#random-game')]
        .flatMap(el => el.getAnimations());
      for (const animation of deckMotion) animation.pause();
    })()`);
    if (model.games.length > 1) {
      await run(`Promise.all([...document.querySelectorAll('.gs-shuffle-face img')].map(img => img.decode().then(() => true)))`);
      for (let step = 0; step < 18; step++) {
        await run(`for (const a of deckMotion) a.currentTime = a.effect.getTiming().duration * ${step / 18}`);
        await snap('dice-shuffle', 80);
      }
      await run('window.finishShuffle()');
    }
    await delay(400);
    await snap('dice-shuffle', 1200);
    await click('roll-options');
    await snap('dice-shuffle', 1450);
    await run("document.querySelector('#roll-panel').hidePopover()");

    // SCENE 5: Game Details + Cover Image Editor + Download Playlist
    // -----------------------------------------------------------------------
    await cdp.eval(page.sessionId, `document.getElementById('spotlight-info').click()`);
    await delay(260);
    await snap('details', 1400);
    await click('game-details-download-summary');
    if (heroGame.files.length) await cdp.waitFor(page.sessionId, `!!document.querySelector('#game-files-list a')`, 'file downloads');
    const download = await centerOf('#game-files-list a');
    if (download) {
      await cdp.moveMouse(page.sessionId, download.x, download.y);
      await delay(200);
    }
    await snap('details', 1450);
    await cdp.moveMouse(page.sessionId, 16, 220);
    await click('game-files-close');

    if (heroGame.hasCover) {
      await click('edit-game-cover');
      await cdp.waitFor(page.sessionId, `!document.getElementById('cover-editor-save').disabled`, 'cover preview');
      await snap('details-editor', 500);

      // Smoothly adjust Cover Editor Zoom & Tilt so crop grid & live canvas respond
      for (const [zoomVal, tiltVal, holdMs] of [
        ['1.03', '-1', 90],
        ['1.06', '-2', 90],
        ['1.10', '-3', 90],
        ['1.14', '-4', 90],
        ['1.18', '-5', 1100],
      ]) {
        await cdp.eval(
          page.sessionId,
          `(() => {
            const z = document.getElementById('cover-zoom');
            const t = document.getElementById('cover-tilt');
            z.value = ${JSON.stringify(zoomVal)};
            z.dispatchEvent(new Event('input', { bubbles: true }));
            t.value = ${JSON.stringify(tiltVal)};
            t.dispatchEvent(new Event('input', { bubbles: true }));
          })()`
        );
        await delay(90);
        await snap('details-editor', holdMs);
      }
    }

    // Close Cover Editor & Game Details, return to full shelf, and open Playlist
    await cdp.eval(
      page.sessionId,
      `(() => {
        document.getElementById('cover-editor-dialog')?.close();
        document.getElementById('game-details-dialog')?.close();
        document.getElementById('return-library')?.click();
      })()`
    );
    await delay(220);
    await cdp.eval(page.sessionId, `document.getElementById('open-cart').click()`);
    await delay(240);
    await snap('playlist', 1250);

    await cdp.eval(page.sessionId, `document.getElementById('cart-dialog')?.close()`);
    await cdp.moveMouse(page.sessionId, 16, 220);
    await delay(220);

    // -----------------------------------------------------------------------
    // SCENE 6: Guardian tools and settings.
    await click('profile-switcher');
    await snap('profile-menu', 1300);
    await click('profile-menu-settings');
    await snap('settings-basic', 1400);
    await click('settings-advanced');
    await snap('settings', 1400);
    await click('open-library-manager');
    await snap('management', 1400);
    await click('library-manager-close');
    await click('open-family-controls');
    await snap('management', 1400);
    await click('family-open-profiles');
    await snap('profile-manager', 1600);
    await run("for (const dialog of [...document.querySelectorAll('dialog[open]')].reverse()) dialog.close()");
    await delay(400);

    async function switchThemeClean(themeId) {
      await cdp.eval(
        page.sessionId,
        `(() => {
          const sel = document.getElementById('theme-select');
          sel.value = ${JSON.stringify(themeId)};
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        })()`
      );
      await delay(450);
    }

    // SCENE 7: Day, night, then a Winter Frost delivery.
    async function filterDemo(query) {
      if (opts.libraryDirs.length) return;
      await run(`(() => {
        const input = document.querySelector('#search-input');
        input.value = ${JSON.stringify(query)};
        input.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await delay(500);
    }
    await filterDemo('');
    for (const theme of ['light', 'dark']) {
      await switchThemeClean(theme);
      themeQuadFrames[theme] = await snap('theme-' + theme, 1500);
    }

    // Keep the full shelf visible while showing seasonal effects.
    // Step only the seasonal canvas clock. Warm up the snow before launching
    // the team from the right, so gifts are falling as Rudolph crosses center.
    await run(`(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => {
        if (callback.name !== 'tick') return raf(callback);
        window.seasonTick = callback;
        return -1;
      };
    })()`);
    await switchThemeClean('winter');
    await run(`(() => {
      let time = performance.now();
      window.advanceWinter = ms => window.seasonTick(time += ms);
      animationSpeed = 3;
      for (let i = 0; i < 130; i++) advanceWinter(80);
      animationSpeed = 1;
      const random = Math.random;
      Math.random = () => .1;
      try {
        if (!GameShelfSeasons.triggerSantaFlyby()) throw Error('Santa failed to launch');
      } finally { Math.random = random; }
    })()`);
    // Let the complete flight play over the populated shelf.
    let state;
    for (let i = 0; i < 92; i++) {
      state = await run('advanceWinter(165); GameShelfSeasons.winterState');
      const tag = i === 26 ? 'winter' : null;
      if (tag && width === 1536 && height === 864 &&
          (!state.falling || !state.santa?.rudolph || state.santa.reindeer !== 9))
        throw Error('Missed the gift drop: ' + JSON.stringify(state));
      const file = await snap('theme-winter', 90, tag);
      if (tag) themeQuadFrames.winter = file;
    }
    if (state.santa || state.falling || state.gifts.length !== 8)
      throw Error('Incomplete Winter Frost delivery: ' + JSON.stringify(state));

    return { frames, stills, themeQuadFrames };
  } finally {
    await cdp.closePage(page);
  }
}

// ---------------------------------------------------------------------------
// Pillow GIF and PNG encoder
// ---------------------------------------------------------------------------

async function captureReadmeStills(cdp, baseUrl, model, rawDir, pythonBin, opts) {
  const page = await cdp.newPage({ width: 1280, height: 800, scale: 1.5 });
  model.readmeOnboarding = true;
  const run = expression => cdp.eval(page.sessionId, expression);
  const captures = [];
  async function snap(id, title) {
    if (id === 'setup' || id === 'profiles') {
      const geometry = await run(`({outer:outerWidth,inner:innerWidth,scale:uiScale,widths:[...document.querySelectorAll('.gs-onboarding-ambient i')].map(tile=>Math.round(tile.getBoundingClientRect().width))})`);
      if (Math.abs(geometry.outer - geometry.inner) > 1 || geometry.scale !== 1 || geometry.widths.some(width => width < 70 || width > 200))
        throw Error('Distorted onboarding capture: ' + JSON.stringify(geometry));
      process.stdout.write(`${id} geometry: ${JSON.stringify(geometry)}\n`);
    }
    await run(`Promise.all([...document.images].filter(img => img.getBoundingClientRect().bottom > 0 && img.getBoundingClientRect().top < innerHeight).map(img => img.decode().catch(() => {})))`);
    await cdp.moveMouse(page.sessionId, 8, 420);
    const file = path.join(rawDir, id + '.png');
    await cdp.screenshot(page.sessionId, file);
    captures.push({ id, title, file, theme: await run('document.body.dataset.theme') });
    process.stdout.write(`Captured ${title}\n`);
  }
  async function ready(predicate, label) {
    await cdp.waitFor(page.sessionId, `document.readyState === 'complete' && !document.body.classList.contains('gs-booting') && (${predicate})`, label);
    await delay(650);
  }
  try {
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `
      localStorage.setItem('gameshelf:theme', 'classic');
      localStorage.setItem('gameshelf:dynamic-scale', 'false');
      if (localStorage.getItem('gameshelf:ui-scale') === null) localStorage.setItem('gameshelf:ui-scale', '1');
      localStorage.setItem('gameshelf:animate-tiles', 'false');
      localStorage.setItem('gameshelf:animation-speed', '1');
    ` }, page.sessionId);
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] }, page.sessionId);
    // Full walkthrough capture leaves the fixture signed in; start portraits signed out.
    const logout = await fetch(baseUrl + '/api/profiles/logout', { method: 'POST' });
    if (!logout.ok) throw Error('Could not reset the showcase profile');
    await cdp.send('Page.navigate', { url: baseUrl }, page.sessionId);
    await cdp.waitFor(page.sessionId, `document.querySelectorAll('#profile-picker[open] .gs-profile-tile').length === 6`, 'Family Profiles');
    await delay(650);
    await snap('profiles', 'Family Profiles');
    await run(`fetch('/api/profiles/login', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'shannon'})})`);
    model.showSetup = true;
    await cdp.send('Page.reload', {}, page.sessionId);
    await ready(`document.body.classList.contains('gs-needs-setup')`, 'first-time setup');
    await snap('setup', 'First-Time Setup');
    if (!opts.onboardingOnly) {
      model.showSetup = false;
      model.readmeOnboarding = false;
      await cdp.setViewport(page, { width: 1536, height: 864, scale: 1.25 });
      await cdp.send('Page.reload', {}, page.sessionId);
      await ready(`document.querySelectorAll('.gs-card').length > 0`, 'Classic shelf');
      const themes = await run(`[...document.querySelector('#theme-select').options].map(option => ({id:option.value,title:option.textContent}))`);
      themes.sort((a, b) => (a.id === 'classic' ? -1 : b.id === 'classic' ? 1 : 0));
      for (const theme of themes) {
        await run(`GameShelfTheme.commit(${JSON.stringify(theme.id)})`);
        await delay(1100);
        const visibleGames = await run(`[...document.querySelectorAll('.gs-card')].filter(card => {const box=card.getBoundingClientRect();return box.width>0 && box.top<innerHeight && box.bottom>0;}).length`);
        if (visibleGames < 6) throw Error(`${theme.title} showcase needs at least six visible games, got ${visibleGames}`);
        await snap('theme-' + theme.id, theme.title);
      }
      await run(`GameShelfTheme.commit('classic')`);
      await run(`document.querySelector('#clear-search').click()`);
      // Select a reproducible demo title while using the real shuffle and controls.
      const hero = chooseShowcaseHero(model.games);
      await run(`(() => {const original=Math.random;const pool=rollPools().all;const index=pool.findIndex(game=>game.id===${JSON.stringify(hero.id)});if(index<0)throw Error('Dice showcase is missing its Star Wars title');Math.random=()=>(index+.5)/pool.length;try{document.querySelector('#random-game').click();}finally{Math.random=original;}})()`);
      await ready(`!isShuffling && suggestedGameId && document.querySelector('.gs-random-selected')`, 'Dice Shuffle result');
      if (await run('suggestedGameId') !== hero.id) throw Error('Dice showcase selected an unexpected game');
      await snap('dice', 'Dice Shuffle: ' + hero.name);
    }
    for (const capture of captures.filter(item => !item.id.startsWith('theme-'))) {
      if (capture.theme !== 'classic') throw Error(`${capture.id} must use Classic, got ${capture.theme}`);
    }
    const manifest = path.join(rawDir, 'readme-stills.json');
    fs.writeFileSync(manifest, JSON.stringify(captures, null, 2));
    const encoder = `
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
captures=json.loads(Path(sys.argv[1]).read_text())
out=Path(sys.argv[2]); (out/'themes').mkdir(parents=True,exist_ok=True)
def save(image, target):
    image.convert('RGB').save(target,optimize=True,**({'quality':92,'method':4} if target.suffix=='.webp' else {}))
themes=[item for item in captures if item['id'].startswith('theme-')]
for item in captures:
    image=Image.open(item['file']).convert('RGB')
    if item['id'].startswith('theme-'):
        target=out/'themes'/(item['id'][6:]+'.webp'); size=(960,540)
    else:
        target=out/('showcase-'+item['id']+'.png'); size=(1600,1000) if item['id'] in ('setup','profiles') else (1600,900)
    save(image.resize(size,Image.Resampling.LANCZOS),target)
if themes:
    canvas=Image.new('RGB',(1920,1080),'#0b1220'); draw=ImageDraw.Draw(canvas)
    try: font=ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf',22)
    except OSError: font=ImageFont.load_default(size=22)
    for i,item in enumerate(themes):
        x,y=(i%5)*384,(i//5)*270
        image=Image.open(item['file']).convert('RGB').resize((376,222),Image.Resampling.LANCZOS)
        canvas.paste(image,(x+4,y+4)); draw.text((x+12,y+237),item['title'],font=font,fill='#ffcc70')
    draw.text((4*384+25,3*270+105),'Explore All 19 Options',font=font,fill='#ffcc70')
    save(canvas,out/'showcase-themes.png')
print('Saved '+str(len(captures))+' screenshots ('+str(len(themes))+' theme options).')
`;
    const result = spawnSync(pythonBin, ['-c', encoder, manifest, opts.outputDir], { encoding: 'utf8', timeout: 60000 });
    if (result.status !== 0) throw Error(result.stderr || 'README encoder failed');
    process.stdout.write(result.stdout);
  } finally {
    model.showSetup = false;
    model.readmeOnboarding = false;
    await cdp.closePage(page);
  }
}

function encodeShowcaseOutputs(pythonBin, rawDir, captureResult, opts) {
  fs.mkdirSync(opts.outputDir, { recursive: true });
  const manifestPath = path.join(rawDir, 'manifest.json');
  const encoderPath = path.join(rawDir, '_encode_showcase.py');

  const manifest = {
    width: opts.width,
    height: opts.height,
    outputDir: opts.outputDir,
    frames: captureResult.frames,
    stills: captureResult.stills,
    themeQuad: captureResult.themeQuadFrames,
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  const pyEncoder = `
import json, os, shutil, subprocess, sys, sysconfig
from math import pi, sin
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops, ImageFont, ImageFilter

manifest = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
W, H = manifest['width'], manifest['height']
out_dir = Path(manifest['outputDir'])

def load_resized(path_str):
    im = Image.open(path_str).convert('RGB')
    if im.size != (W, H):
        im = im.resize((W, H), Image.Resampling.LANCZOS)
    return im

def build_accent_seeded_palette(im, colors=255):
    # Keep small status dots and profile badges vivid beside detailed artwork.
    accents = [
        (102, 197, 138),  # #66c58a healthy green dot
        (101, 217, 140),  # #65d98c Child role badge
        (255, 195, 79),   # #ffc34f Guardian gold
        (112, 184, 255),  # #70b8ff Adult blue
        (245, 158, 11),   # #f59e0b GameShelf amber
        (237, 183, 72),   # #edb748 degraded yellow
        (230, 107, 112),  # #e66b70 critical red
        (255, 35, 54),    # #ff2336 Rudolph nose / ribbon red
        (120, 239, 251),  # #78effb winter/neon cyan bulb
    ]
    # Reserve actual palette entries rather than relying on the cluster centers.
    sample = im.copy()
    sample.thumbnail((480, 270), Image.Resampling.BOX)
    count = colors - len(accents)
    pal = sample.quantize(colors=count, kmeans=1)
    pal.putpalette(pal.getpalette()[:3 * count] + [c for color in accents for c in color])
    return pal

def selective_dither(im, pal, threshold=12):
    clean = im.quantize(palette=pal, dither=Image.Dither.NONE)
    error = ImageChops.difference(im, clean.convert('RGB')).convert('L')
    art = error.point(lambda v: 255 if v >= threshold else 0)
    textured = im.quantize(palette=pal, dither=Image.Dither.FLOYDSTEINBERG)
    clean.paste(textured, mask=art)
    return clean

def save_lean_png(im, dest):
    for colors in (256, 255, 216, 160, 128, 96, 80, 64):
        pal = build_accent_seeded_palette(im, colors)
        result = selective_dither(im, pal, 4) if colors == 256 else im.quantize(palette=pal, dither=0)
        result.save(dest, format='PNG', optimize=True)
        if dest.stat().st_size < 500000:
            return
    raise ValueError('PNG exceeds showcase budget: ' + str(dest))

# 1. Save crisp static showcase stills
for key, filename in [
    ('profiles', 'showcase-profiles.png'),
    ('library', 'showcase-library.png'),
    ('winter', 'showcase-winter.png'),
]:
    src = manifest['stills'].get(key)
    if src:
        save_lean_png(load_resized(src), out_dir / filename)

# 2. Assemble 2x2 real-screenshot Theme Showcase quad (showcase-themes.png)
quad = manifest['themeQuad']
canvas = Image.new('RGB', (W, H), '#0b1220')
draw = ImageDraw.Draw(canvas)
hw, hh = W // 2, H // 2
for face in ('segoeuib.ttf', 'DejaVuSans-Bold.ttf', 'Arial Bold.ttf'):
    try:
        font = ImageFont.truetype(face, max(12, H // 45))
        break
    except OSError:
        font = ImageFont.load_default()
for i, (name, title) in enumerate([
    ('classic', 'GameShelf Classic'), ('light', 'Light'),
    ('dark', 'Dark'), ('winter', 'Winter Frost'),
]):
    x, y = i % 2 * hw, i // 2 * hh
    tile = load_resized(quad[name]).resize((hw - 6, hh - 6), Image.Resampling.LANCZOS)
    canvas.paste(tile, (x + 3, y + 3))
    left, bottom = x + 24, y + hh - 24
    right = left + draw.textlength(title, font=font) + 42
    draw.rounded_rectangle((left, bottom - 48, right, bottom), 24, fill='#101b2e', outline='#52617a')
    draw.text((left + 21, bottom - 26), title, font=font, anchor='lm', fill='#ffcc70')
save_lean_png(canvas, out_dir / 'showcase-themes.png')

# The shelf stays edge to edge. Cut closer for actions that otherwise occupy
# a small part of the screen. Anchors are fractions of the available crop.
def stage(entry):
    scene = entry['scene']
    scale, x, y = {
        'intro': (1.23, .5, .5),
        'library-health': (1.55, .5, .5),
        'dice-shuffle': (1.42, .5, .23),
        'details': (2, .5, .5),
        'details-editor': (1.39, .5, .5),
        'playlist': (1.76, .5, .5),
        'profile-menu': (2.1, 1, 0),
        'settings-basic': (1.41, .5, .5),
        'settings': (1.07, .5, .5),
        'management': (2.1, .5, .5),
    }.get(scene, (1, .5, .5))
    art = Image.open(entry['file']).convert('RGB')
    dx, dy = (1-1/scale)*art.width, (1-1/scale)*art.height
    box = (x*dx, y*dy, art.width-(1-x)*dx, art.height-(1-y)*dy)
    return art.resize((W,H), Image.Resampling.LANCZOS, box=box)

# The wipe writes each strip once. A full dissolve would re-encode every
# detailed cover on every step. Use local palettes and keep unchanged pixels.
def encode_gif(dest):
    from PIL import GifImagePlugin
    with dest.open('wb') as stream:
        def write(tile, x, y, ms, first=False):
            if first:
                stream.writelines(GifImagePlugin.getheader(tile, info={'loop': 0})[0])
            stream.writelines(GifImagePlugin.getdata(tile, (x, y), duration=ms,
                disposal=1, transparency=255, include_color_table=not first))

        previous = previous_scene = None
        entries = manifest['frames']
        winter_start = next(i for i,e in enumerate(entries) if e['scene'] == 'theme-winter')
        for index, entry in enumerate(entries):
            scene, duration = entry['scene'], entry['duration']
            image = stage(entry)
            change = scene != previous_scene
            if change or scene in ('dice-shuffle', 'management', 'details'):
                colors = 96 if scene in ('library-grid', 'profile-menu', 'dice-shuffle') else 144
                palette = build_accent_seeded_palette(image, colors)
            if previous is None:
                write(image.quantize(palette=palette, dither=0), 0, 0, duration, True)
            else:
                delta = ImageChops.difference(image, previous)
                r, g, b = delta.split()
                # Tolerate tiny variations only while cards and flakes move.
                # Compare all channels on the resting UI to prevent ghosting.
                threshold = 0
                if scene == 'dice-shuffle' and not change and duration <= 100:
                    threshold = 14
                flying = scene in ('theme-winter', 'landscape')
                clearing = flying and 35 <= index-winter_start <= 43
                if flying and not change:
                    threshold = 12 if clearing else 41
                distance = ImageChops.lighter(r, ImageChops.lighter(g, b))
                changed = distance.point(lambda v: 255 if v > threshold else 0)
                # The antialiased antlers and reins leave faint trails if they
                # use the same change threshold as distant snow.
                if flying and not change:
                    flight = (0, round(.20*H), W, round(.43*H))
                    changed.paste(distance.crop(flight).point(lambda v: 255 if v > 7 else 0), flight)
                # Sample the full sky at a lower cadence than the moving team.
                # Flashing lights, snow and the landscape need fewer updates.
                if flying and not change and not clearing and (index-winter_start) % 4:
                    focus = Image.new('L', (W,H))
                    pen = ImageDraw.Draw(focus)
                    pen.rectangle((0, .20*H, W, .43*H), fill=255)
                    if scene == 'theme-winter' and index-winter_start >= 20:
                        pen.rectangle((.76*W, .43*H, W, H), fill=255)
                    changed = ImageChops.multiply(changed, focus)
                bounds = changed.getbbox()
                if not bounds:
                    pause = Image.new('P', (1, 1), 255)
                    pause.putpalette(palette.getpalette())
                    write(pause, 0, 0, duration)
                    continue
                x, y, right, bottom = bounds
                crop = image.crop(bounds)
                tile = crop.quantize(palette=palette, dither=0)
                tile.paste(255, mask=ImageChops.invert(changed.crop(bounds)))
                # Let the sleigh keep moving as the shelf clears.
                reveal = (change and scene != 'landscape') or scene in ('library-grid', 'management', 'settings', 'details')
                if reveal:
                    steps = 16 if change or scene != 'library-grid' else 10
                    start = 0
                    for step in range(1, steps + 1):
                        t = step / steps
                        end = round(tile.width * t * t * (3 - 2 * t))
                        if end > start:
                            write(tile.crop((start, 0, end, tile.height)), x + start, y,
                                  duration if step == steps else 30)
                            start = end
                else:
                    write(tile, x, y, duration)
                image = Image.composite(image, previous, changed)
            previous, previous_scene = image, scene
        # Leave space for the snow to settle before the closing dissolve.
        hold = Image.new('P', (1, 1), 255)
        hold.putpalette(palette.getpalette())
        write(hold, 0, 0, 650)
        # Defocus the lights after the team exits, then bring the opening
        # title back into focus, matching the first frame of the loop.
        logo = stage(entries[0])
        for i in range(1, 11):
            t = i / 11
            alpha = t*t*(3-2*t)
            radius = 10 * sin(pi*t)**2
            panel = Image.blend(previous, logo, alpha).filter(ImageFilter.GaussianBlur(radius))
            pal = build_accent_seeded_palette(panel, 40)
            q = panel.quantize(palette=pal, dither=0)
            write(q, 0, 0, 110)
        write(logo.quantize(palette=build_accent_seeded_palette(logo, 144), dither=0), 0, 0, 350)
        stream.write(b';')

# Only replace the published GIF once a complete encode fits the budget.
scratch = Path(sys.argv[1]).parent
source = scratch / 'full.gif'
encode_gif(source)
result = source
if source.stat().st_size > 9500000:
    binary = os.environ.get('GIFSICLE_BIN') or shutil.which('gifsicle')
    if not binary:
        for scheme in (sysconfig.get_default_scheme(), sysconfig.get_preferred_scheme('user')):
            candidate = Path(sysconfig.get_path('scripts', scheme=scheme)) / ('gifsicle.exe' if os.name == 'nt' else 'gifsicle')
            if candidate.is_file():
                binary = str(candidate)
                break
    if not binary:
        raise RuntimeError('Full HD compression needs Gifsicle. Install gifsicle-bin or set GIFSICLE_BIN.')
    result = scratch / 'inline.gif'
    for loss in (35, 55, 80):
        subprocess.run([binary, '--lossy=' + str(loss), '-o', str(result), str(source)], check=True)
        if result.stat().st_size <= 9500000:
            break
if result.stat().st_size >= 10000000:
    raise ValueError('GIF exceeds GitHub inline budget')
shutil.copyfile(result, out_dir / 'gameshelf_showcase.gif')

summary = {}
for name in [
    'gameshelf_showcase.gif',
    'showcase-profiles.png',
    'showcase-library.png',
    'showcase-themes.png',
    'showcase-winter.png',
]:
    p = out_dir / name
    if p.is_file():
        im = Image.open(p)
        summary[name] = {
            'bytes': p.stat().st_size,
            'size': list(im.size),
            'frames': getattr(im, 'n_frames', 1),
        }
print(json.dumps(summary, indent=2))
`;

  fs.writeFileSync(encoderPath, pyEncoder, 'utf8');
  const run = spawnSync(pythonBin, [encoderPath, manifestPath], {
    encoding: 'utf8',
    timeout: 600000,
  });
  if (run.status !== 0) {
    throw new Error(`Pillow showcase encoder failed:\n${run.stderr || run.stdout}`);
  }
  return JSON.parse(run.stdout);
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
    validateOutputDir(opts);
  } catch (err) {
    process.stderr.write(`Usage error: ${err.message}\nRun with --help for usage.\n`);
    process.exitCode = 2;
    return;
  }
  const browserBin = findBrowser(opts.browser);
  const pythonBin = findPythonWithPillow(opts.python);

  process.stdout.write(`Using headless browser: ${browserBin}\n`);
  process.stdout.write(`Using Python + Pillow:  ${pythonBin}\n`);

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-showcase-work-'));
  const rawDir = path.join(workDir, 'frames');
  let cdp;
  let httpSrv;

  try {
    fs.mkdirSync(rawDir, { recursive: true });
    cdp = new CdpSession(browserBin, path.join(workDir, 'profile'));
    let model;
    if (opts.libraryDirs.length > 0) {
      process.stdout.write(`Scanning local library folder(s): ${opts.libraryDirs.join(', ')}\n`);
      model = scanRealLibraryDirs(opts.libraryDirs);
      process.stdout.write(
        `Loaded ${model.games.length} real games across ${model.libraries.length} library location(s).\n`
      );
    } else {
      model = buildDefaultShowcaseModel();
    }

    httpSrv = await startShowcaseServer(model);
    if (opts.readmeStills) {
      fs.mkdirSync(opts.outputDir, { recursive: true });
      await captureReadmeStills(cdp, httpSrv.baseUrl, model, rawDir, pythonBin, opts);
      return;
    }
    process.stdout.write(`Capturing real GameShelf v2.2.0 UI at ${opts.width}x${opts.height} (@${opts.scale}x)...\n`);
    const captureResult = await captureShowcaseFrames(cdp, httpSrv.baseUrl, model, rawDir, opts);
    process.stdout.write(`Captured ${captureResult.frames.length} raw frames. Encoding GIF and PNG stills...\n`);

    const summary = encodeShowcaseOutputs(pythonBin, rawDir, captureResult, opts);
    process.stdout.write('\nShowcase generation complete:\n');
    for (const [file, info] of Object.entries(summary)) {
      const kb = (info.bytes / 1024).toFixed(1);
      const mb = (info.bytes / (1024 * 1024)).toFixed(2);
      const sizeLabel = info.bytes >= 1024 * 1024 ? `${mb} MB` : `${kb} KB`;
      process.stdout.write(
        `  - ${path.join(opts.outputDir, file)} (${info.size[0]}x${info.size[1]}, ${info.frames} frame(s), ${sizeLabel})\n`
      );
    }
    // The current README uses the full gallery, rather than the legacy GIF quad.
    await captureReadmeStills(cdp, httpSrv.baseUrl, model, rawDir, pythonBin, opts);
  } finally {
    if (httpSrv) await httpSrv.close().catch(() => {});
    try {
      await cdp?.close();
    } catch (err) {
      process.stderr.write(`Browser shutdown unconfirmed. Preserved work directory: ${workDir}\n`);
      throw err;
    }
    await fs.promises.rm(workDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  }
}

main().catch((err) => {
  process.stderr.write(`${err.stack || err.message}\n`);
  process.exitCode = 1;
});
