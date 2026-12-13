#!/usr/bin/env node
'use strict';

/**
 * Reproducible GameShelf v2.2.0 showcase capture & encoder workflow.
 *
 * Launches an ephemeral local HTTP server serving the real `web/` frontend,
 * drives headless Chrome/Edge via Chrome DevTools Protocol (CDP), and encodes:
 *   - images/gameshelf_showcase.gif  (1280x720 animated walkthrough, < 6-8 MB)
 *   - images/showcase-profiles.png   ("Whose shelf?" Family Profiles picker)
 *   - images/showcase-library.png    (Library Grid, Favorites & Library View)
 *   - images/showcase-themes.png     (2x2 signature Theme Showcase quad)
 *   - images/showcase-winter.png     (Winter Frost snow, lights & Santa flyby)
 *
 * Usage:
 *   node scripts/capture-showcase.cjs
 *   node scripts/capture-showcase.cjs --library-dir "D:\\Games\\DRM-Free"
 *   node scripts/capture-showcase.cjs --library-dir "/mnt/nas/pc" --library-dir "/mnt/nas/indie"
 */

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT_DIR = path.resolve(__dirname, '..');
const WEB_DIR = path.join(ROOT_DIR, 'web');
const DEFAULT_OUTPUT_DIR = path.join(ROOT_DIR, 'images');

function printHelp() {
  process.stdout.write(
    [
      'Usage: node scripts/capture-showcase.cjs [options]',
      '',
      'Options:',
      '  --library-dir <path>   Scan a real local game folder (repeatable for multiple libraries).',
      '                         When omitted, generates 16 original stylized GameShelf Edition covers.',
      '  --output-dir <path>    Destination directory for showcase media (default: ./images).',
      '  --width <px>           Output width in pixels (default: 1280).',
      '  --height <px>          Output height in pixels (default: 720).',
      '  --scale <factor>       Supersampling deviceScaleFactor for CDP capture (default: 2).',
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
    width: 1280,
    height: 720,
    scale: 2,
    browser: process.env.CHROME_BIN || '',
    python: process.env.PYTHON_BIN || '',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-h' || arg === '--help') {
      printHelp();
      process.exit(0);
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
// Default 16-title original stylized DRM-free GameShelf Edition showcase data
// ---------------------------------------------------------------------------

const DEFAULT_SHOWCASE_GAMES = [
  {
    id: 'tidebreaker-chronicles',
    name: 'Tidebreaker Chronicles',
    libraryID: 'home-nas',
    favorite: true,
    sizeBytes: Math.round(6.8 * 1024 ** 3),
    addedDaysAgo: 2,
    artKind: 'tidebreaker',
    files: [
      ['setup_tidebreaker_chronicles_2.2.0.exe', 3.42 * 1024 ** 3],
      ['Tidebreaker_Chronicles_Linux_x86_64.sh', 2.86 * 1024 ** 3],
      ['Soundtrack_Original_Score_FLAC.zip', 432 * 1024 ** 2],
      ['Navigator_Field_Manual.pdf', 38 * 1024 ** 2],
      ['World_Archipelago_Chart.png', 14 * 1024 ** 2],
      ['cover.png', 1.8 * 1024 ** 2],
      ['readme_drm_free.txt', 6400],
    ],
  },
  {
    id: 'crown-of-embers',
    name: 'Crown of Embers',
    libraryID: 'home-nas',
    favorite: true,
    sizeBytes: Math.round(18.4 * 1024 ** 3),
    addedDaysAgo: 5,
    artKind: 'atlas',
    atlasCell: [0, 0],
    files: [
      ['setup_crown_of_embers_goty_part1.bin', 9.2 * 1024 ** 3],
      ['setup_crown_of_embers_goty_part2.bin', 8.5 * 1024 ** 3],
      ['setup_crown_of_embers_goty.exe', 124 * 1024 ** 2],
      ['Artbook_Obsidian_Citadel.pdf', 186 * 1024 ** 2],
      ['Orchestral_OST_FLAC.zip', 390 * 1024 ** 2],
      ['cover.png', 1.5 * 1024 ** 2],
    ],
  },
  {
    id: 'orbital-breach',
    name: 'Orbital Breach',
    libraryID: 'home-nas',
    favorite: true,
    sizeBytes: Math.round(24.2 * 1024 ** 3),
    addedDaysAgo: 9,
    artKind: 'atlas',
    atlasCell: [1, 0],
    files: [
      ['setup_orbital_breach_v1.8.4.exe', 148 * 1024 ** 2],
      ['orbital_breach_data_01.pak', 12.1 * 1024 ** 3],
      ['orbital_breach_data_02.pak', 11.4 * 1024 ** 3],
      ['Station_Tactical_Manual.pdf', 44 * 1024 ** 2],
      ['Synth_Soundtrack_WAV.zip', 512 * 1024 ** 2],
      ['cover.png', 1.6 * 1024 ** 2],
    ],
  },
  {
    id: 'sunmeadow-days',
    name: 'Sunmeadow Days',
    libraryID: 'indie-vault',
    favorite: true,
    sizeBytes: Math.round(3.6 * 1024 ** 3),
    addedDaysAgo: 3,
    artKind: 'atlas',
    atlasCell: [1, 1],
    files: [
      ['setup_sunmeadow_days_1.4.2.exe', 1.82 * 1024 ** 3],
      ['Sunmeadow_Days_macOS_Universal.dmg', 1.54 * 1024 ** 3],
      ['Almanac_and_Recipes.pdf', 29 * 1024 ** 2],
      ['Acoustic_Seasons_OST.zip', 215 * 1024 ** 2],
      ['cover.png', 1.4 * 1024 ** 2],
    ],
  },
  {
    id: 'abyssal-salvage',
    name: 'Abyssal Salvage: Trench 09',
    libraryID: 'indie-vault',
    favorite: false,
    sizeBytes: Math.round(8.5 * 1024 ** 3),
    addedDaysAgo: 11,
    artKind: 'poster',
    poster: {
      avatar: 'deep-diver.webp',
      eyebrow: 'DEEP-SEA EXPEDITION SIM',
      titleTop: 'ABYSSAL',
      titleBottom: 'SALVAGE',
      subtitle: 'TRENCH 09',
      rating: 'T · TEEN',
      skyTop: '#031525',
      skyMid: '#073b54',
      skyBot: '#02101c',
      accent: '#48f0d8',
      accentSoft: '#ffd166',
      titleGrad: ['#e8fffc', '#74f2e1', '#2bb3c0'],
      scene: 'ocean',
    },
    files: [
      ['setup_abyssal_salvage_2.0.exe', 4.6 * 1024 ** 3],
      ['Abyssal_Salvage_Linux.tar.gz', 3.7 * 1024 ** 3],
      ['Bathymetry_Dive_Logs.pdf', 24 * 1024 ** 2],
      ['cover.png', 1.3 * 1024 ** 2],
    ],
  },
  {
    id: 'codex-astralis',
    name: 'Codex Astralis',
    libraryID: 'indie-vault',
    favorite: false,
    sizeBytes: Math.round(4.1 * 1024 ** 3),
    addedDaysAgo: 4,
    artKind: 'poster',
    poster: {
      avatar: 'arcane-scholar.webp',
      eyebrow: 'ARCANE DECKBUILDING RPG',
      titleTop: 'CODEX',
      titleBottom: 'ASTRALIS',
      subtitle: 'STARLIGHT ARCHIVE',
      rating: 'E10+',
      skyTop: '#110b2e',
      skyMid: '#2b1e66',
      skyBot: '#0a071d',
      accent: '#b99aff',
      accentSoft: '#ffe08a',
      titleGrad: ['#fff8e6', '#f4cc7b', '#c7923e'],
      scene: 'arcane',
    },
    files: [
      ['setup_codex_astralis_1.3.0.exe', 2.1 * 1024 ** 3],
      ['Codex_Astralis_Linux.sh', 1.85 * 1024 ** 3],
      ['Grimoire_Compendium.pdf', 34 * 1024 ** 2],
      ['cover.png', 1.2 * 1024 ** 2],
    ],
  },
  {
    id: 'courtside-comets',
    name: 'Courtside Comets',
    libraryID: 'home-nas',
    favorite: false,
    sizeBytes: Math.round(7.9 * 1024 ** 3),
    addedDaysAgo: 18,
    artKind: 'atlas',
    atlasCell: [1, 2],
    files: [
      ['setup_courtside_comets_arcade.exe', 7.5 * 1024 ** 3],
      ['Arena_Soundtrack_MP3.zip', 310 * 1024 ** 2],
      ['Move_List_Poster.pdf', 18 * 1024 ** 2],
      ['cover.png', 1.4 * 1024 ** 2],
    ],
  },
  {
    id: 'dragonspire-peaks',
    name: 'Dragonspire Peaks',
    libraryID: 'indie-vault',
    favorite: false,
    sizeBytes: Math.round(5.7 * 1024 ** 3),
    addedDaysAgo: 6,
    artKind: 'poster',
    poster: {
      avatar: 'crystal-dragon.webp',
      eyebrow: 'SKYWARD ADVENTURE PLATFORMER',
      titleTop: 'DRAGONSPIRE',
      titleBottom: 'PEAKS',
      subtitle: 'CRYSTAL FLIGHT EDITION',
      rating: 'E · EVERYONE',
      skyTop: '#1d0d36',
      skyMid: '#4c1f6e',
      skyBot: '#101d30',
      accent: '#59f3d2',
      accentSoft: '#ff9de6',
      titleGrad: ['#e8fff9', '#7ef9dc', '#3dd1c8'],
      scene: 'crystal',
    },
    files: [
      ['setup_dragonspire_peaks_1.1.exe', 3.1 * 1024 ** 3],
      ['Dragonspire_Peaks_Linux.AppImage', 2.4 * 1024 ** 3],
      ['Explorer_Sticker_Sheet.pdf', 19 * 1024 ** 2],
      ['cover.png', 1.3 * 1024 ** 2],
    ],
  },
  {
    id: 'dunes-of-miraj',
    name: 'Dunes of Miraj',
    libraryID: 'home-nas',
    favorite: false,
    sizeBytes: Math.round(15.6 * 1024 ** 3),
    addedDaysAgo: 14,
    artKind: 'poster',
    poster: {
      avatar: 'desert-nomad.webp',
      eyebrow: 'OPEN-WORLD CARAVAN CHRONICLE',
      titleTop: 'DUNES OF',
      titleBottom: 'MIRAJ',
      subtitle: 'SUNKEN OBELISK EDITION',
      rating: 'T · TEEN',
      skyTop: '#3b150c',
      skyMid: '#943d18',
      skyBot: '#1f0d09',
      accent: '#ffbe55',
      accentSoft: '#ffdca8',
      titleGrad: ['#fff4d4', '#ffca63', '#d9822b'],
      scene: 'desert',
    },
    files: [
      ['setup_dunes_of_miraj_part1.bin', 8.1 * 1024 ** 3],
      ['setup_dunes_of_miraj_part2.bin', 7.1 * 1024 ** 3],
      ['setup_dunes_of_miraj.exe', 96 * 1024 ** 2],
      ['Caravan_Atlas.pdf', 52 * 1024 ** 2],
      ['cover.png', 1.4 * 1024 ** 2],
    ],
  },
  {
    id: 'ironbound-kingdoms',
    name: 'Ironbound Kingdoms',
    libraryID: 'home-nas',
    favorite: false,
    sizeBytes: Math.round(11.8 * 1024 ** 3),
    addedDaysAgo: 21,
    artKind: 'atlas',
    atlasCell: [2, 1],
    files: [
      ['setup_ironbound_kingdoms_royal.exe', 11.2 * 1024 ** 3],
      ['Tech_Tree_Wallchart.pdf', 41 * 1024 ** 2],
      ['Royal_Brass_OST.zip', 480 * 1024 ** 2],
      ['cover.png', 1.5 * 1024 ** 2],
    ],
  },
  {
    id: 'nocturne-baker-wharf',
    name: 'Nocturne on Baker Wharf',
    libraryID: 'indie-vault',
    favorite: false,
    sizeBytes: Math.round(6.1 * 1024 ** 3),
    addedDaysAgo: 7,
    artKind: 'poster',
    poster: {
      avatar: 'shadow-detective.webp',
      eyebrow: 'NARRATIVE MYSTERY THRILLER',
      titleTop: 'NOCTURNE',
      titleBottom: 'BAKER WHARF',
      subtitle: 'CASEBOOK COMPLETE',
      rating: 'T · TEEN',
      skyTop: '#08111e',
      skyMid: '#162b46',
      skyBot: '#070b12',
      accent: '#ffae42',
      accentSoft: '#8ecae6',
      titleGrad: ['#fff3dc', '#ffc46b', '#d98a2b'],
      scene: 'noir',
    },
    files: [
      ['setup_nocturne_baker_wharf.exe', 5.7 * 1024 ** 3],
      ['Inspector_Case_Notes.pdf', 27 * 1024 ** 2],
      ['Late_Night_Jazz_OST.zip', 340 * 1024 ** 2],
      ['cover.png', 1.3 * 1024 ** 2],
    ],
  },
  {
    id: 'prism-engine',
    name: 'Prism Engine',
    libraryID: 'indie-vault',
    favorite: false,
    sizeBytes: Math.round(2.4 * 1024 ** 3),
    addedDaysAgo: 15,
    artKind: 'prism-fix',
    atlasCell: [2, 2],
    files: [
      ['setup_prism_engine_1.6.exe', 1.3 * 1024 ** 3],
      ['Prism_Engine_Linux_x86_64.sh', 1.02 * 1024 ** 3],
      ['Optical_Blueprints.pdf', 16 * 1024 ** 2],
      ['cover.png', 1.2 * 1024 ** 2],
    ],
  },
  {
    id: 'redwake-corsairs',
    name: 'Redwake Corsairs',
    libraryID: 'home-nas',
    favorite: false,
    sizeBytes: Math.round(7.2 * 1024 ** 3),
    addedDaysAgo: 12,
    artKind: 'poster',
    poster: {
      avatar: 'pirate-captain.webp',
      eyebrow: 'SWASHBUCKLING TACTICAL RPG',
      titleTop: 'REDWAKE',
      titleBottom: 'CORSAIRS',
      subtitle: 'ARCHIPELAGO FLEET EDITION',
      rating: 'E10+',
      skyTop: '#073b5e',
      skyMid: '#1282a2',
      skyBot: '#062138',
      accent: '#ffd166',
      accentSoft: '#ff6b6b',
      titleGrad: ['#fff9e2', '#ffd269', '#e08e26'],
      scene: 'pirate',
    },
    files: [
      ['setup_redwake_corsairs_2.1.exe', 6.8 * 1024 ** 3],
      ['Sea_Shanties_OST.zip', 295 * 1024 ** 2],
      ['Shipwright_Guide.pdf', 22 * 1024 ** 2],
      ['cover.png', 1.4 * 1024 ** 2],
    ],
  },
  {
    id: 'skybound-courier',
    name: 'Skybound Courier',
    libraryID: 'home-nas',
    favorite: false,
    sizeBytes: Math.round(5.2 * 1024 ** 3),
    addedDaysAgo: 8,
    artKind: 'atlas',
    atlasCell: [0, 2],
    files: [
      ['setup_skybound_courier_1.5.exe', 4.9 * 1024 ** 3],
      ['Cloudpost_Artbook.pdf', 46 * 1024 ** 2],
      ['Windborne_OST.zip', 240 * 1024 ** 2],
      ['cover.png', 1.4 * 1024 ** 2],
    ],
  },
  {
    id: 'the-hollow-signal',
    name: 'The Hollow Signal',
    libraryID: 'home-nas',
    favorite: false,
    sizeBytes: Math.round(9.3 * 1024 ** 3),
    addedDaysAgo: 19,
    artKind: 'atlas',
    atlasCell: [0, 1],
    files: [
      ['setup_the_hollow_signal_1.2.exe', 8.9 * 1024 ** 3],
      ['Frequency_Logbook.pdf', 21 * 1024 ** 2],
      ['Broadcast_Ambient_OST.zip', 360 * 1024 ** 2],
      ['cover.png', 1.5 * 1024 ** 2],
    ],
  },
  {
    id: 'velocity-afterhours',
    name: 'Velocity Afterhours',
    libraryID: 'home-nas',
    favorite: false,
    sizeBytes: Math.round(14.7 * 1024 ** 3),
    addedDaysAgo: 1,
    artKind: 'atlas',
    atlasCell: [2, 0],
    files: [
      ['setup_velocity_afterhours_deluxe.exe', 14.1 * 1024 ** 3],
      ['Night_Circuit_Synthwave_FLAC.zip', 540 * 1024 ** 2],
      ['Tuning_Handbook.pdf', 31 * 1024 ** 2],
      ['cover.png', 1.5 * 1024 ** 2],
    ],
  },
];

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
// Original 600x900 cover synthesis (Pillow atlas slice + CDP HTML/SVG posters)
// ---------------------------------------------------------------------------

function sliceBaseCoversWithPython(pythonBin, tempCoverDir) {
  const scriptPath = path.join(tempCoverDir, '_slice_covers.py');
  const jobs = DEFAULT_SHOWCASE_GAMES.filter((g) => g.artKind === 'atlas' || g.artKind === 'tidebreaker' || g.artKind === 'prism-fix').map(
    (g) => ({
      id: g.id,
      kind: g.artKind,
      cell: g.atlasCell || null,
    })
  );

  const pyCode = `
import json, sys
from pathlib import Path
from PIL import Image, ImageFilter

web_dir = Path(sys.argv[1])
out_dir = Path(sys.argv[2])
jobs = json.loads(sys.argv[3])

atlas = Image.open(web_dir / 'setup-covers.png').convert('RGB')
tide = Image.open(web_dir / 'setup-cover-tidebreaker.png').convert('RGB')
aw, ah = atlas.size
cw, ch = aw / 3.0, ah / 3.0

for job in jobs:
    gid = job['id']
    kind = job['kind']
    if kind == 'tidebreaker':
        im = tide.resize((600, 900), Image.Resampling.LANCZOS)
        im.save(out_dir / f'{gid}.png', format='PNG')
    else:
        col, row = job['cell']
        # Trim 3px inward to avoid any adjacent cell seam bleed
        x0 = round(col * cw) + 3
        y0 = round(row * ch) + 3
        x1 = round((col + 1) * cw) - 3
        y1 = round((row + 1) * ch) - 3
        crop = atlas.crop((x0, y0, x1, y1)).resize((600, 900), Image.Resampling.LANCZOS)
        crop = crop.filter(ImageFilter.UnsharpMask(radius=1.35, percent=130, threshold=2))
        suffix = '_raw.png' if kind == 'prism-fix' else '.png'
        crop.save(out_dir / f'{gid}{suffix}', format='PNG')
`;
  fs.writeFileSync(scriptPath, pyCode, 'utf8');
  const res = spawnSync(pythonBin, [scriptPath, WEB_DIR, tempCoverDir, JSON.stringify(jobs)], {
    encoding: 'utf8',
    timeout: 30000,
  });
  if (res.status !== 0) {
    throw new Error(`Failed slicing base setup covers:\n${res.stderr || res.stdout}`);
  }
}

function sceneSvgBackdrop(scene, accent, accentSoft) {
  switch (scene) {
    case 'ocean':
      return `
        <g opacity="0.55">
          <polygon points="80,0 190,0 320,900 10,900" fill="url(#beam)"/>
          <polygon points="310,0 430,0 590,900 240,900" fill="url(#beam)"/>
          <circle cx="300" cy="470" r="230" fill="none" stroke="${accent}" stroke-opacity="0.22" stroke-width="1.5" stroke-dasharray="6 8"/>
          <circle cx="300" cy="470" r="175" fill="none" stroke="${accent}" stroke-opacity="0.3" stroke-width="1.5"/>
          <path d="M0 760 Q140 700 280 755 T600 730 L600 900 L0 900 Z" fill="#020b14" opacity="0.88"/>
          <path d="M40 790 L145 715 L255 745 L220 805 Z" fill="#082438" opacity="0.7"/>
          <circle cx="110" cy="310" r="3.5" fill="${accent}" opacity="0.7"/>
          <circle cx="485" cy="280" r="4.5" fill="${accent}" opacity="0.6"/>
          <circle cx="515" cy="365" r="2.5" fill="#fff" opacity="0.65"/>
          <circle cx="95" cy="610" r="4" fill="${accentSoft}" opacity="0.55"/>
        </g>`;
    case 'arcane':
      return `
        <g opacity="0.65">
          <circle cx="300" cy="455" r="245" fill="none" stroke="${accentSoft}" stroke-opacity="0.32" stroke-width="1.8"/>
          <circle cx="300" cy="455" r="210" fill="none" stroke="${accent}" stroke-opacity="0.28" stroke-width="1.2" stroke-dasharray="4 7"/>
          <polygon points="300,220 495,565 105,565" fill="none" stroke="${accentSoft}" stroke-opacity="0.22" stroke-width="1.4"/>
          <polygon points="300,690 495,345 105,345" fill="none" stroke="${accent}" stroke-opacity="0.2" stroke-width="1.4"/>
          <circle cx="92" cy="255" r="2.5" fill="#fff"/>
          <circle cx="512" cy="230" r="3" fill="${accentSoft}"/>
          <circle cx="470" cy="660" r="2.5" fill="${accent}"/>
          <circle cx="130" cy="675" r="3" fill="${accentSoft}"/>
          <path d="M0 785 Q300 725 600 785 L600 900 L0 900 Z" fill="#060414" opacity="0.9"/>
        </g>`;
    case 'crystal':
      return `
        <g opacity="0.7">
          <polygon points="0,780 120,520 245,780" fill="#231042"/>
          <polygon points="365,780 495,495 600,780" fill="#1d1845"/>
          <polygon points="75,690 112,565 148,695" fill="${accent}" opacity="0.28"/>
          <polygon points="455,685 492,545 530,690" fill="${accentSoft}" opacity="0.26"/>
          <path d="M40 240 Q300 150 560 255" fill="none" stroke="${accent}" stroke-opacity="0.3" stroke-width="22" filter="blur(12px)"/>
          <path d="M0 765 Q300 715 600 765 L600 900 L0 900 Z" fill="#090d1c" opacity="0.92"/>
        </g>`;
    case 'desert':
      return `
        <g opacity="0.75">
          <circle cx="465" cy="250" r="46" fill="${accentSoft}" opacity="0.28"/>
          <circle cx="135" cy="285" r="22" fill="${accent}" opacity="0.24"/>
          <polygon points="92,730 112,555 132,730" fill="#2b1109" opacity="0.75"/>
          <polygon points="478,735 496,580 515,735" fill="#2b1109" opacity="0.7"/>
          <path d="M0 735 Q180 675 350 730 T600 705 L600 900 L0 900 Z" fill="#3d180a"/>
          <path d="M0 785 Q260 735 600 790 L600 900 L0 900 Z" fill="#1a0905"/>
        </g>`;
    case 'noir':
      return `
        <g opacity="0.72">
          <rect x="45" y="520" width="65" height="260" fill="#091320"/>
          <rect x="495" y="490" width="75" height="290" fill="#091320"/>
          <circle cx="95" cy="505" r="48" fill="${accent}" opacity="0.24" filter="blur(10px)"/>
          <circle cx="95" cy="505" r="6" fill="#ffe6b3"/>
          <circle cx="505" cy="480" r="44" fill="${accent}" opacity="0.2" filter="blur(10px)"/>
          <line x1="120" y1="180" x2="75" y2="780" stroke="#9ec5e6" stroke-opacity="0.16" stroke-width="1.4"/>
          <line x1="250" y1="150" x2="205" y2="780" stroke="#9ec5e6" stroke-opacity="0.13" stroke-width="1.2"/>
          <line x1="430" y1="160" x2="385" y2="780" stroke="#9ec5e6" stroke-opacity="0.15" stroke-width="1.4"/>
          <line x1="530" y1="200" x2="485" y2="780" stroke="#9ec5e6" stroke-opacity="0.14" stroke-width="1.2"/>
          <path d="M0 770 L600 770 L600 900 L0 900 Z" fill="#05080e"/>
        </g>`;
    case 'pirate':
    default:
      return `
        <g opacity="0.72">
          <circle cx="300" cy="390" r="210" fill="${accent}" opacity="0.16" filter="blur(16px)"/>
          <path d="M85 735 L85 470 M85 490 L155 540 L85 565" stroke="#072235" stroke-width="4" fill="none" opacity="0.65"/>
          <path d="M515 735 L515 495 M515 510 L450 555 L515 580" stroke="#072235" stroke-width="4" fill="none" opacity="0.65"/>
          <path d="M0 735 Q150 695 300 735 T600 730 L600 900 L0 900 Z" fill="#063954"/>
          <path d="M0 780 Q180 745 360 780 T600 775 L600 900 L0 900 Z" fill="#041b2d"/>
        </g>`;
  }
}

function buildPosterHtml(game, avatarUrl) {
  const p = game.poster;
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 600px; height: 900px; overflow: hidden; background: ${p.skyBot}; font-family: 'Segoe UI', system-ui, sans-serif; }
  .cover {
    position: relative;
    width: 600px;
    height: 900px;
    background:
      radial-gradient(circle at 50% 48%, ${p.skyMid} 0%, ${p.skyTop} 56%, ${p.skyBot} 100%);
    overflow: hidden;
  }
  .backdrop-svg {
    position: absolute;
    inset: 0;
    width: 600px;
    height: 900px;
  }
  .hero-halo {
    position: absolute;
    left: 50%;
    top: 495px;
    width: 470px;
    height: 470px;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: radial-gradient(circle, ${p.accent}44 0%, ${p.skyMid}22 52%, transparent 74%);
    filter: blur(8px);
  }
  .hero-art {
    position: absolute;
    left: 50%;
    top: 505px;
    width: 452px;
    height: 452px;
    transform: translate(-50%, -50%);
    border-radius: 36px;
    overflow: hidden;
    -webkit-mask-image: radial-gradient(ellipse 76% 76% at 50% 50%, #000 58%, rgba(0,0,0,0.65) 75%, transparent 98%);
    mask-image: radial-gradient(ellipse 76% 76% at 50% 50%, #000 58%, rgba(0,0,0,0.65) 75%, transparent 98%);
    box-shadow: 0 24px 60px rgba(0,0,0,0.65);
  }
  .hero-art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    filter: contrast(1.06) saturate(1.1);
  }
  .vignette {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(180deg, rgba(4,7,15,0.82) 0%, rgba(4,7,15,0.28) 26%, rgba(4,7,15,0.0) 48%, rgba(4,7,15,0.45) 76%, rgba(3,5,12,0.92) 100%),
      radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(2,4,10,0.68) 100%);
  }
  .frame-border {
    position: absolute;
    inset: 14px;
    border: 1.5px solid rgba(255, 232, 185, 0.24);
    border-radius: 10px;
    pointer-events: none;
  }
  .top-block {
    position: absolute;
    top: 34px;
    left: 28px;
    right: 28px;
    text-align: center;
    z-index: 4;
  }
  .eyebrow {
    display: inline-block;
    padding: 4px 14px;
    border-radius: 999px;
    background: rgba(8, 13, 24, 0.62);
    border: 1px solid ${p.accent}66;
    color: ${p.accentSoft};
    font-size: 11.5px;
    font-weight: 700;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    margin-bottom: 14px;
  }
  .title-line {
    display: block;
    font-family: Georgia, 'Palatino Linotype', 'Book Antiqua', serif;
    font-weight: 900;
    letter-spacing: 0.05em;
    line-height: 0.96;
    background: linear-gradient(180deg, ${p.titleGrad[0]} 0%, ${p.titleGrad[1]} 55%, ${p.titleGrad[2]} 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(0 4px 12px rgba(0,0,0,0.85)) drop-shadow(0 1px 1px rgba(0,0,0,0.95));
  }
  .title-top { font-size: ${p.titleTop.length > 9 ? 46 : 56}px; }
  .title-bot { font-size: ${p.titleBottom.length > 9 ? 48 : 60}px; margin-top: 2px; }
  .subtitle-row {
    margin-top: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: #f6ead4;
    font-size: 13.5px;
    font-weight: 700;
    letter-spacing: 0.24em;
    text-shadow: 0 2px 6px rgba(0,0,0,0.9);
  }
  .subtitle-row::before, .subtitle-row::after {
    content: '';
    width: 34px;
    height: 1.5px;
    background: linear-gradient(90deg, transparent, ${p.accentSoft}, transparent);
  }
  .bottom-bar {
    position: absolute;
    left: 28px;
    right: 28px;
    bottom: 28px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    z-index: 4;
  }
  .rating-pill {
    padding: 5px 10px;
    border-radius: 6px;
    background: rgba(9, 13, 22, 0.78);
    border: 1px solid rgba(255,255,255,0.28);
    color: #f1f5f9;
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
  }
  .edition-crest {
    padding: 6px 18px;
    border-radius: 6px;
    background: rgba(10, 14, 24, 0.76);
    border: 1.5px solid #e3b869aa;
    color: #f8ecd1;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.22em;
    box-shadow: 0 4px 14px rgba(0,0,0,0.5);
  }
  .drm-pill {
    padding: 5px 10px;
    border-radius: 6px;
    background: rgba(9, 13, 22, 0.78);
    border: 1px solid ${p.accent}77;
    color: ${p.accent};
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.12em;
  }
</style>
</head>
<body>
  <div class="cover">
    <svg class="backdrop-svg" viewBox="0 0 600 900" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${p.accent}" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="${p.accent}" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${sceneSvgBackdrop(p.scene, p.accent, p.accentSoft)}
    </svg>
    <div class="hero-halo"></div>
    <div class="hero-art"><img id="hero-img" src="${avatarUrl}" alt=""></div>
    <div class="vignette"></div>
    <div class="frame-border"></div>
    <div class="top-block">
      <span class="eyebrow">${p.eyebrow}</span>
      <span class="title-line title-top">${p.titleTop}</span>
      <span class="title-line title-bot">${p.titleBottom}</span>
      <div class="subtitle-row">${p.subtitle}</div>
    </div>
    <div class="bottom-bar">
      <span class="rating-pill">${p.rating}</span>
      <span class="edition-crest">GAMESHELF EDITION</span>
      <span class="drm-pill">DRM-FREE</span>
    </div>
  </div>
</body>
</html>`;
}

function buildPrismFixHtml(rawBgUrl) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 600px; height: 900px; overflow: hidden; font-family: 'Segoe UI', system-ui, sans-serif; }
  .wrap { position: relative; width: 600px; height: 900px; }
  .bg { width: 600px; height: 900px; display: block; }
  /* Cleanly repaint only the top-right sky header where 'PRIM ENGINE' sat */
  .sky-patch {
    position: absolute;
    top: 0;
    right: 0;
    left: 155px;
    height: 222px;
    background: linear-gradient(165deg, #0d1d3a 0%, #192f54 48%, #3c486b 84%, rgba(92,92,122,0) 100%);
    -webkit-mask-image: linear-gradient(90deg, transparent 0%, #000 18%, #000 100%), linear-gradient(180deg, #000 74%, transparent 100%);
    -webkit-mask-composite: source-in;
    mask-composite: intersect;
  }
  .title-box {
    position: absolute;
    top: 38px;
    left: 195px;
    right: 22px;
    text-align: center;
  }
  .prism-word {
    font-size: 62px;
    font-weight: 900;
    letter-spacing: 0.12em;
    line-height: 1;
    background: linear-gradient(90deg, #ffffff 0%, #ffe3ec 35%, #7ef4ff 68%, #ff7ad9 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    filter: drop-shadow(0 4px 12px rgba(5,10,24,0.8));
  }
  .engine-word {
    margin-top: 6px;
    font-size: 31px;
    font-weight: 500;
    letter-spacing: 0.36em;
    color: #f4f7ff;
    text-shadow: 0 2px 8px rgba(5,10,24,0.85);
    padding-left: 0.36em;
  }
  .edition-line {
    margin-top: 10px;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.22em;
    color: #dbe6ff;
    opacity: 0.92;
  }
</style>
</head>
<body>
  <div class="wrap">
    <img id="hero-img" class="bg" src="${rawBgUrl}" alt="">
    <div class="sky-patch"></div>
    <div class="title-box">
      <div class="prism-word">PRISM</div>
      <div class="engine-word">ENGINE</div>
      <div class="edition-line">— GAMESHELF EDITION —</div>
    </div>
  </div>
</body>
</html>`;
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
    await this.send(
      'Emulation.setDeviceMetricsOverride',
      {
        width,
        height,
        deviceScaleFactor: scale,
        mobile: false,
        screenWidth: 1920,
        screenHeight: 1080,
      },
      sessionId
    );
    return { browserContextId, targetId, sessionId };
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

async function renderCustomPosters(cdp, tempCoverDir) {
  const page = await cdp.newPage({ width: 600, height: 900, scale: 1 });
  try {
    for (const game of DEFAULT_SHOWCASE_GAMES) {
      if (game.artKind !== 'poster' && game.artKind !== 'prism-fix') continue;
      const htmlPath = path.join(tempCoverDir, `_render_${game.id}.html`);
      const outPng = path.join(tempCoverDir, `${game.id}.png`);
      if (game.artKind === 'prism-fix') {
        const rawUrl = pathToFileURL(path.join(tempCoverDir, `${game.id}_raw.png`)).href;
        fs.writeFileSync(htmlPath, buildPrismFixHtml(rawUrl), 'utf8');
      } else {
        const avatarUrl = pathToFileURL(path.join(WEB_DIR, 'profile-avatars', game.poster.avatar)).href;
        fs.writeFileSync(htmlPath, buildPosterHtml(game, avatarUrl), 'utf8');
      }
      await cdp.send('Page.navigate', { url: pathToFileURL(htmlPath).href }, page.sessionId);
      await delay(80);
      await cdp.waitFor(
        page.sessionId,
        `(() => {
          if (document.readyState !== 'complete') return false;
          const img = document.getElementById('hero-img');
          return !img || (img.complete && img.naturalWidth > 0);
        })()`,
        `poster ${game.id}`
      );
      await delay(50);
      await cdp.screenshot(page.sessionId, outPng);
    }
  } finally {
    await cdp.closePage(page);
  }
}

function buildDefaultShowcaseModel(tempCoverDir) {
  const now = Date.now();
  const libraries = [
    {
      id: 'home-nas',
      name: 'Home NAS',
      location: 'smb://nas.home/games',
      state: 'healthy',
      games: DEFAULT_SHOWCASE_GAMES.filter((g) => g.libraryID === 'home-nas').length,
    },
    {
      id: 'indie-vault',
      name: 'Indie Vault',
      location: 'nfs://vault.home/export/indie',
      state: 'healthy',
      games: DEFAULT_SHOWCASE_GAMES.filter((g) => g.libraryID === 'indie-vault').length,
    },
  ];

  const games = DEFAULT_SHOWCASE_GAMES.map((g) => {
    const lib = libraries.find((l) => l.id === g.libraryID);
    const coverFilePath = path.join(tempCoverDir, `${g.id}.png`);
    const files = g.files.map(([relPath, bytes]) => ({
      path: relPath,
      sizeBytes: Math.round(bytes),
      absPath: relPath.endsWith('.png') ? coverFilePath : null,
    }));
    return {
      id: g.id,
      libraryID: g.libraryID,
      idPersisted: true,
      name: g.name,
      sizeBytes: g.sizeBytes,
      hasCover: true,
      coverSource: 'folder',
      coverFilePath,
      path: `${lib.location}/${g.name}`,
      location: lib.name,
      fileCount: Math.max(files.length, 8),
      addedAt: new Date(now - g.addedDaysAgo * 86400000).toISOString(),
      favorite: g.favorite,
      files,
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

  const profiles = [
    {
      id: 'shannon',
      nickname: 'Shannon',
      avatar: 'builtin:ember-knight',
      guardianID: 'guardian-1',
      usesGuardianPIN: true,
      pinRequired: true,
      hasSavedPIN: true,
      roles: ['administrator'],
      allLibraries: true,
      libraries: [],
      allGames: true,
      games: [],
        preferences: {
        theme: 'classic',
        'favorites-first': 'true',
        'favorite-stars-only': 'true',
        'show-list-images': 'true',
        'playlist-enabled': 'true',
        'card-depth': 'true',
        'dynamic-scale': 'false',
        'ui-scale': '0.8',
      },
      favorites: Object.fromEntries(games.filter((g) => g.favorite).map((g) => [g.id, true])),
    },
    {
      id: 'maya',
      nickname: 'Maya',
      avatar: 'builtin:cosmic-fox',
      pinRequired: false,
      roles: ['adult'],
      allLibraries: true,
      libraries: [],
      allGames: true,
      games: [],
      preferences: { theme: 'neon' },
      favorites: {},
    },
    {
      id: 'leo',
      nickname: 'Leo',
      avatar: 'builtin:frost-guardian',
      pinRequired: false,
      roles: ['child'],
      allLibraries: false,
      libraries: [libraries[libraries.length - 1].id],
      allGames: true,
      games: [],
      preferences: { theme: 'winter' },
      favorites: {},
    },
    {
      id: 'elena',
      nickname: 'Elena',
      avatar: 'builtin:retro-astronaut',
      pinRequired: true,
      hasSavedPIN: true,
      roles: ['adult'],
      allLibraries: true,
      libraries: [],
      allGames: true,
      games: [],
      preferences: { theme: 'retro' },
      favorites: {},
    },
  ];

  let activeProfile = profiles[0];
  let serverSettings = {
    rootDir: '/library',
    rootDirs: ['/library'],
    dataDir: '/data',
    refreshInterval: '168h',
    setupCompleted: true,
    setupStatus: 'completed',
    health: { enabled: true, intervalSeconds: 300 },
    sources: libraries.map((l) => ({
      id: l.id,
      name: l.name,
      protocol: l.location.startsWith('nfs://') ? 'nfs' : 'smb',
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
      return sendJson(res, { required: false, mounts: ['/library'], port: 8080, settings: serverSettings });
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
        guardians: [{ id: 'guardian-1', name: 'Shannon' }],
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
        active: activeProfile,
        guardians: [{ id: 'guardian-1', name: 'Shannon' }],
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
  if (games.some((g) => g.id === 'tidebreaker-chronicles')) return 'co';
  const candidates = ['co', 'st', 'ar', 'an', 're', 'da', 'ch', 'ma', 'in', 'or'];
  for (const cand of candidates) {
    const hits = games.filter((g) => g.name.toLowerCase().includes(cand)).length;
    if (hits >= 3 && hits <= 7) return cand;
  }
  const sample = (games[0]?.name || 'ga').replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toLowerCase();
  return sample || 'a';
}

// ---------------------------------------------------------------------------
// Storyboard capture across real GameShelf v2.2.0 UI flows
// ---------------------------------------------------------------------------

async function captureShowcaseFrames(cdp, baseUrl, model, rawDir, opts) {
  const page = await cdp.newPage({ width: opts.width, height: opts.height, scale: opts.scale });
  const frames = [];
  const stills = {};
  const themeQuadFrames = {};
  let frameIndex = 0;

  async function snap(scene, durationMs, tag = null) {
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

  async function hideTransientBanner() {
    await cdp.eval(
      page.sessionId,
      `(() => {
        const b = document.getElementById('notification-banner');
        if (b) { try { b.hidePopover?.(); } catch {} b.hidden = true; }
      })()`
    );
  }

  try {
    const heroGame =
      model.games.find((g) => g.id === 'tidebreaker-chronicles') ||
      model.games.find((g) => g.hasCover) ||
      model.games[0];
    const playlistIds = model.games.slice(0, Math.min(3, model.games.length)).map((g) => g.id);
    const searchTerm = chooseSearchQuery(model.games);

    // Pre-seed localStorage before app scripts execute on load
    await cdp.send(
      'Page.addScriptToEvaluateOnNewDocument',
      {
        source: `
          if (!sessionStorage.getItem('gs_showcase_seeded')) {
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

    await cdp.send('Page.navigate', { url: baseUrl + '/' }, page.sessionId);
    await delay(150);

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
    await hideTransientBanner();

    // -----------------------------------------------------------------------
    // SCENE 1: "Whose shelf?" Family Profiles Picker with GameShelf portraits
    // -----------------------------------------------------------------------
    await cdp.eval(
      page.sessionId,
      `(() => {
        document.getElementById('profile-switcher').click();
        document.getElementById('profile-menu-switch')?.click();
      })()`
    );
    await delay(280);
    await cdp.eval(
      page.sessionId,
      `Promise.all([...document.querySelectorAll('#profile-picker img')].map(img =>
        img.complete ? (img.decode ? img.decode().catch(() => {}) : Promise.resolve())
                     : new Promise(r => { img.onload = r; img.onerror = r; })
      ))`
    );
    await cdp.moveMouse(page.sessionId, 40, 40);
    await delay(120);
    await snap('profiles', 1350, 'profiles');

    const firstTile = await centerOf('#profile-picker-list .gs-profile-tile');
    if (firstTile) {
      await cdp.moveMouse(page.sessionId, firstTile.x, firstTile.y);
      await delay(140);
      await snap('profiles', 550);
    }
    await cdp.eval(page.sessionId, `document.getElementById('profile-picker').close()`);
    await cdp.moveMouse(page.sessionId, 20, 200);
    await delay(220);
    await hideTransientBanner();

    // -----------------------------------------------------------------------
    // SCENE 2: Library Grid + Favorites Pinned + Library View + Health Badge
    // -----------------------------------------------------------------------
    const classicFullFile = await snap('library-grid', 1150);
    themeQuadFrames.classic = classicFullFile;

    const heroCardPos = await centerOf(`.gs-card[data-id="${heroGame.id}"]`);
    if (heroCardPos) {
      await cdp.moveMouse(page.sessionId, heroCardPos.x, heroCardPos.y);
      await delay(180);
      await snap('library-grid', 700);
    }

    // Open Sort & Library View selector showing cached online health per library
    const hasMultiLibrary = await cdp.eval(
      page.sessionId,
      `(() => {
        const sortBtn = document.getElementById('sort-button');
        sortBtn.click();
        const libTrigger = document.getElementById('library-view');
        if (libTrigger && !libTrigger.hidden) {
          libTrigger.click();
          return true;
        }
        return false;
      })()`
    );
    await cdp.moveMouse(page.sessionId, 20, 200);
    await delay(200);
    await snap('library-menu', 1300, 'library');

    // Close Sort menu and open Library Health status dialog showing green health badges
    await cdp.eval(
      page.sessionId,
      `(() => {
        document.getElementById('sort-menu')?.classList.add('hidden');
        document.getElementById('sort-button')?.setAttribute('aria-expanded', 'false');
        document.getElementById('open-library-health')?.click();
      })()`
    );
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
    await hideTransientBanner();

    // -----------------------------------------------------------------------
    // SCENE 4: Animated Dice Card Shuffle picking Hero Game
    // -----------------------------------------------------------------------
    await cdp.eval(
      page.sessionId,
      `(() => {
        // Temporarily slow animationSpeed so CDP screenshot latency captures 8-9 smooth deck-riffle frames
        const speedInput = document.getElementById('animation-speed');
        if (speedInput) {
          speedInput.value = '0.24';
          speedInput.dispatchEvent(new Event('input', { bubbles: true }));
          speedInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const origRandom = Math.random;
        window.__restoreRandom = () => {
          Math.random = origRandom;
          if (speedInput) {
            speedInput.value = '1';
            speedInput.dispatchEvent(new Event('input', { bubbles: true }));
            speedInput.dispatchEvent(new Event('change', { bubbles: true }));
          }
        };
        const idx = gamesCache.findIndex(g => g.id === ${JSON.stringify(heroGame.id)});
        let firstCall = true;
        Math.random = () => {
          if (firstCall && idx >= 0 && gamesCache.length > 0) {
            firstCall = false;
            return (idx + 0.1) / gamesCache.length;
          }
          return origRandom();
        };
        document.getElementById('random-game').click();
      })()`
    );
    await hideTransientBanner();

    // Capture real-time shuffle deck frames while isShuffling is active
    for (let step = 0; step < 12; step++) {
      await delay(70);
      const shuffling = await cdp.eval(page.sessionId, `Boolean(typeof isShuffling !== 'undefined' && isShuffling)`);
      await snap('dice-shuffle', shuffling ? 80 : 1150);
      if (!shuffling) break;
    }
    const stillShuffling = await cdp.eval(page.sessionId, `Boolean(typeof isShuffling !== 'undefined' && isShuffling)`);
    if (stillShuffling) {
      await cdp.waitFor(page.sessionId, `!(typeof isShuffling !== 'undefined' && isShuffling)`, 'dice shuffle settle', 6000);
      await delay(120);
      await snap('dice-shuffle', 1150);
    }
    await cdp.eval(page.sessionId, `window.__restoreRandom?.()`);
    await hideTransientBanner();

    // -----------------------------------------------------------------------
    // SCENE 5: Game Details + Cover Image Editor + Download Playlist
    // -----------------------------------------------------------------------
    await cdp.eval(page.sessionId, `document.getElementById('spotlight-info').click()`);
    await delay(260);
    await snap('details-editor', 1150);

    await cdp.eval(page.sessionId, `document.getElementById('edit-game-cover').click()`);
    await cdp.eval(
      page.sessionId,
      `new Promise(resolve => {
        const deadline = performance.now() + 3000;
        const wait = () => {
          const saveBtn = document.getElementById('cover-editor-save');
          if (!saveBtn?.disabled || performance.now() > deadline) setTimeout(resolve, 120);
          else setTimeout(wait, 40);
        };
        wait();
      })`
    );
    await snap('details-editor', 500);

    // Smoothly adjust Cover Editor Zoom & Tilt so crop grid & live canvas respond
    for (const [zoomVal, tiltVal, holdMs] of [
      ['1.09', '-2', 200],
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
    await hideTransientBanner();

    // -----------------------------------------------------------------------
    // SCENE 6: Theme Showcase (Classic -> Retro Arcade -> Neon Mirage + Deep Space for quad)
    // -----------------------------------------------------------------------
    await snap('theme-classic', 800);

    async function switchThemeClean(themeId) {
      await cdp.eval(
        page.sessionId,
        `(() => {
          const sel = document.getElementById('theme-select');
          sel.value = ${JSON.stringify(themeId)};
          sel.dispatchEvent(new Event('change', { bubbles: true }));
        })()`
      );
      await delay(320);
      await hideTransientBanner();
    }

    // Retro Arcade with pointer-lit dazzling stars
    await switchThemeClean('retro');
    const retroPositions = [
      [340, 260],
      [640, 290],
      [16, 220],
    ];
    for (let i = 0; i < retroPositions.length; i++) {
      await cdp.moveMouse(page.sessionId, retroPositions[i][0], retroPositions[i][1]);
      await delay(130);
      const f = await snap('theme-retro', i === retroPositions.length - 1 ? 950 : 160);
      if (i === retroPositions.length - 1) themeQuadFrames.retro = f;
    }

    // Neon Mirage with perspective vaporwave grid & CRT glow
    await cdp.moveMouse(page.sessionId, 24, 220);
    await switchThemeClean('neon');
    for (let i = 0; i < 3; i++) {
      await delay(130);
      const f = await snap('theme-neon', i === 2 ? 950 : 140);
      if (i === 2) themeQuadFrames.neon = f;
    }

    // Capture Deep Space frame solely for the 4-panel static showcase-themes.png quad
    await switchThemeClean('cosmos');
    await delay(220);
    const cosmosFile = path.join(rawDir, 'theme_quad_cosmos.png');
    await cdp.screenshot(page.sessionId, cosmosFile);
    themeQuadFrames.cosmos = cosmosFile;

    // -----------------------------------------------------------------------
    // SCENE 7: Winter Frost Finale (Falling Snow, String Lights, Ornaments & Santa Flyby)
    // -----------------------------------------------------------------------
    await cdp.eval(
      page.sessionId,
      `(() => {
        // Temporarily boost animation speed to 2.6x so snow hills rise & Santa reaches the tree smoothly
        const speedInput = document.getElementById('animation-speed');
        if (speedInput) {
          speedInput.value = '2.6';
          speedInput.dispatchEvent(new Event('input', { bubbles: true }));
          speedInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`
    );
    await switchThemeClean('winter');
    await delay(180);
    await cdp.eval(page.sessionId, `window.GameShelfSeasons?.triggerSantaFlyby?.()`);
    // Warm up ~1.35s wall-clock (~3.5s seasonal elapsed) so Santa + 9 reindeer + Rudolph enter over the tree
    await delay(1350);
    await hideTransientBanner();

    // Reset speed to 1.35x during capture for graceful snowfall & sleigh glide
    await cdp.eval(
      page.sessionId,
      `(() => {
        const speedInput = document.getElementById('animation-speed');
        if (speedInput) {
          speedInput.value = '1.35';
          speedInput.dispatchEvent(new Event('input', { bubbles: true }));
          speedInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()`
    );
    await hideTransientBanner();

    const winterFrameCount = 14;
    for (let i = 0; i < winterFrameCount; i++) {
      await delay(115);
      const tag = i === 5 ? 'winter' : null;
      await snap('theme-winter', i === winterFrameCount - 1 ? 1250 : 110, tag);
    }

    return { frames, stills, themeQuadFrames, hasMultiLibrary };
  } finally {
    await cdp.closePage(page);
  }
}

// ---------------------------------------------------------------------------
// High-craft Pillow GIF + PNG Encoder (per-scene k-means palettes & temporal lock)
// ---------------------------------------------------------------------------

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
import json, os, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageChops

manifest = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
W, H = manifest['width'], manifest['height']
out_dir = Path(manifest['outputDir'])

def load_resized(path_str):
    im = Image.open(path_str).convert('RGB')
    if im.size != (W, H):
        im = im.resize((W, H), Image.Resampling.LANCZOS)
    return im

def build_accent_seeded_palette(im, kmeans_iters=4, colors=256):
    # Seed GameShelf semantic UI badge colors so tiny badges (healthy green, Child green,
    # Guardian gold, Adult blue, Rudolph red) never lose chroma during 256-color quantization.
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
    sample = im.copy()
    draw = ImageDraw.Draw(sample)
    box = 28
    for idx, rgb in enumerate(accents):
        x0 = idx * box
        draw.rectangle([x0, 0, x0 + box - 1, box - 1], fill=rgb)
    return sample.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, kmeans=kmeans_iters, dither=Image.Dither.NONE)

def save_lean_png(im, dest, max_bytes=395000):
    im.save(dest, format='PNG', optimize=True, compress_level=9)
    if dest.stat().st_size <= max_bytes:
        return
    # Progressively tighten gradient-dither threshold / palette size until strictly under max_bytes
    for dither_thresh, num_colors in [(8, 256), (14, 256), (24, 256), (999, 256), (999, 216)]:
        pal = build_accent_seeded_palette(im, kmeans_iters=6, colors=num_colors)
        q_nodither = im.quantize(palette=pal, dither=Image.Dither.NONE)
        if dither_thresh >= 255:
            final_q = q_nodither
        else:
            q_dither = im.quantize(palette=pal, dither=Image.Dither.FLOYDSTEINBERG)
            diff = ImageChops.difference(im, q_nodither.convert('RGB')).convert('L')
            mask = diff.point(lambda v, t=dither_thresh: 255 if v >= t else 0)
            blended = Image.composite(q_dither.convert('RGB'), q_nodither.convert('RGB'), mask)
            final_q = blended.quantize(palette=pal, dither=Image.Dither.NONE)
        final_q.save(dest, format='PNG', optimize=True, compress_level=9)
        if dest.stat().st_size <= max_bytes:
            return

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
if all(k in quad for k in ('classic', 'retro', 'neon', 'cosmos')):
    canvas = Image.new('RGB', (W, H), (10, 14, 23))
    hw, hh = W // 2, H // 2
    placements = [
        ('classic', 0, 0),
        ('retro', hw, 0),
        ('neon', 0, hh),
        ('cosmos', hw, hh),
    ]
    for name, x, y in placements:
        tile = Image.open(quad[name]).convert('RGB').resize((hw, hh), Image.Resampling.LANCZOS)
        canvas.paste(tile, (x, y))
    draw = ImageDraw.Draw(canvas)
    draw.line([(hw, 0), (hw, H)], fill=(34, 46, 68), width=2)
    draw.line([(0, hh), (W, hh)], fill=(34, 46, 68), width=2)
    save_lean_png(canvas, out_dir / 'showcase-themes.png')

# 3. Encode smooth, palette-optimized animated GIF (images/gameshelf_showcase.gif)
raw_frames = []
scenes = []
durations = []
for entry in manifest['frames']:
    raw_frames.append(load_resized(entry['file']))
    scenes.append(entry['scene'])
    durations.append(int(entry['duration']))

def encode_gif(snap_threshold, gif_path):
    # Group frames by contiguous scene so each scene gets an optimal 256-color k-means palette
    scene_palettes = {}
    idx = 0
    n = len(raw_frames)
    quantized_frames = []
    prev_rgb = None
    prev_scene = None

    while idx < n:
        sc = scenes[idx]
        end = idx + 1
        while end < n and scenes[end] == sc:
            end += 1
        # Pick representative mid-scene frame to build the scene's 256-color palette
        rep_frame = raw_frames[idx + (end - 1 - idx) // 2]
        pal_img = build_accent_seeded_palette(rep_frame, kmeans_iters=4)

        for k in range(idx, end):
            cur = raw_frames[k]
            if prev_rgb is not None and prev_scene == sc and snap_threshold > 0:
                # Temporal stabilization: lock pixels whose per-channel difference <= snap_threshold
                diff = ImageChops.difference(cur, prev_rgb).convert('L')
                change_mask = diff.point(lambda v: 255 if v > snap_threshold else 0)
                cur = Image.composite(cur, prev_rgb, change_mask)
            prev_rgb = cur
            prev_scene = sc

            # Hybrid quantization: flat UI stays tack-sharp (no dither), steep cover gradients get clean dither
            q_clean = cur.quantize(palette=pal_img, dither=Image.Dither.NONE)
            q_dith = cur.quantize(palette=pal_img, dither=Image.Dither.FLOYDSTEINBERG)
            q_err = ImageChops.difference(cur, q_clean.convert('RGB')).convert('L')
            art_mask = q_err.point(lambda v: 255 if v >= 9 else 0)
            merged_rgb = Image.composite(q_dith.convert('RGB'), q_clean.convert('RGB'), art_mask)
            q_final = merged_rgb.quantize(palette=pal_img, dither=Image.Dither.NONE)
            quantized_frames.append(q_final)

        idx = end

    quantized_frames[0].save(
        gif_path,
        format='GIF',
        save_all=True,
        append_images=quantized_frames[1:],
        duration=durations,
        loop=0,
        optimize=True,
    )

gif_dest = out_dir / 'gameshelf_showcase.gif'
encode_gif(snap_threshold=3, gif_path=gif_dest)
if gif_dest.stat().st_size > 7.4 * 1024 * 1024:
    encode_gif(snap_threshold=6, gif_path=gif_dest)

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
    timeout: 180000,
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
  const coverDir = path.join(workDir, 'covers');
  const rawDir = path.join(workDir, 'frames');
  let cdp;
  let httpSrv;

  try {
    fs.mkdirSync(coverDir, { recursive: true });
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
      process.stdout.write('Generating 16 original stylized GameShelf Edition 600x900 covers...\n');
      sliceBaseCoversWithPython(pythonBin, coverDir);
      await renderCustomPosters(cdp, coverDir);
      model = buildDefaultShowcaseModel(coverDir);
    }

    httpSrv = await startShowcaseServer(model);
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
