/* GameShelf Static Live Demo Runtime
 * Zero-backend in-browser GameShelf API sandbox stored per-visitor in localStorage.
 * Loaded before /http.js so GameShelfHTTP wraps this mock transport seamlessly.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'gameshelf-demo:state:v1';
  const BANNER_STATE_KEY = 'gameshelf-demo:banner:v1';
  const DEFAULT_DEMO_PIN = '1234';
  const DAY_MS = 24 * 60 * 60 * 1000;

  /* =============================
     Pure-JS Store-Mode ZIP Builder & Reader
     ============================= */
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function toBytes(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    return new TextEncoder().encode(String(value ?? ''));
  }

  function dosDateTime(date = new Date()) {
    const year = Math.max(1980, date.getFullYear());
    const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    return { dosDate, dosTime };
  }

  function buildZip(entries) {
    const encoder = new TextEncoder();
    const now = dosDateTime();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encoder.encode(String(entry.name).replace(/^\/+/, ''));
      const dataBytes = toBytes(entry.data);
      const crc = crc32(dataBytes);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); // Local file header signature (PK\x03\x04)
      lv.setUint16(4, 20, true);         // Version needed
      lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
      lv.setUint16(8, 0, true);          // Method 0: STORE
      lv.setUint16(10, now.dosTime, true);
      lv.setUint16(12, now.dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      localParts.push(local, dataBytes);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true); // Central directory signature
      cv.setUint16(4, 20, true);         // Version made by
      cv.setUint16(6, 20, true);         // Version needed
      cv.setUint16(8, 0x0800, true);     // UTF-8 flag
      cv.setUint16(10, 0, true);         // STORE
      cv.setUint16(12, now.dosTime, true);
      cv.setUint16(14, now.dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      centralParts.push(central);
      offset += local.length + dataBytes.length;
    }

    const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true); // End of central directory signature
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const total = offset + centralSize + eocd.length;
    const output = new Uint8Array(total);
    let cursor = 0;
    for (const part of localParts) { output.set(part, cursor); cursor += part.length; }
    for (const part of centralParts) { output.set(part, cursor); cursor += part.length; }
    output.set(eocd, cursor);
    return output;
  }

  function parseZipEntries(bytes) {
    const data = toBytes(bytes);
    if (data.length < 22) return null;
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let eocdPos = -1;
    const minPos = Math.max(0, data.length - 65557);
    for (let i = data.length - 22; i >= minPos; i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocdPos = i; break; }
    }
    if (eocdPos < 0) return null;

    const count = view.getUint16(eocdPos + 10, true);
    const cdOffset = view.getUint32(eocdPos + 16, true);
    const decoder = new TextDecoder();
    const entries = [];
    let pos = cdOffset;
    for (let i = 0; i < count; i++) {
      if (pos + 46 > data.length || view.getUint32(pos, true) !== 0x02014b50) return null;
      const method = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const uncompSize = view.getUint32(pos + 24, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localOffset = view.getUint32(pos + 42, true);
      const name = decoder.decode(data.subarray(pos + 46, pos + 46 + nameLen));
      let payload = null;
      if (method === 0 && localOffset + 30 <= data.length && view.getUint32(localOffset, true) === 0x04034b50) {
        const lNameLen = view.getUint16(localOffset + 26, true);
        const lExtraLen = view.getUint16(localOffset + 28, true);
        const start = localOffset + 30 + lNameLen + lExtraLen;
        if (start + compSize <= data.length) {
          payload = data.slice(start, start + compSize);
        }
      }
      entries.push({ name, method, compressedSize: compSize, size: uncompSize, data: payload });
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
  }

  async function sha256Hex(bytes) {
    const data = toBytes(bytes);
    if (globalThis.crypto?.subtle?.digest) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
      return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h1 = 0xdeadbeef ^ data.length;
    let h2 = 0x41c6ce57 ^ data.length;
    for (let i = 0; i < data.length; i++) {
      h1 = Math.imul(h1 ^ data[i], 2654435761);
      h2 = Math.imul(h2 ^ data[i], 1597334677);
    }
    return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).repeat(4);
  }

  /* =============================
     Authoritative Access Metadata (matches cmd/gameshelf/access.go)
     ============================= */
  const ACCESS_ACTIONS = {
    admin: 'Family Controls',
    settings: 'Settings menu',
    advanced: 'Advanced settings tab',
    libraryManager: 'Library Manager',
    sources: 'Library Sources',
    storage: 'Saved data location',
    refresh: 'Refresh Interval',
    logging: 'Logging configuration',
    logs: 'View and export logs',
    health: 'Configure health monitoring',
    healthView: 'View Library Health',
    export: 'Export Data',
    restore: 'Restore Data',
    wipe: 'Wipe GameShelf',
    setup: 'First-Time Setup',
    covers: 'Edit covers and fit',
    titles: 'Edit game titles',
    favoriteAdd: 'Add favorites',
    favoriteRemove: 'Remove favorites',
    metadata: 'Reset Metadata',
    playlistAdd: 'Add to Playlist',
    playlistRemove: 'Remove or clear Playlist',
    downloads: 'Downloads',
    theme: 'Theme',
    motion: 'Animation speed',
    uiScale: 'UI scale',
    tileAnimation: 'Loaded tile animation',
    buttonHints: 'Button hints',
    staticTitles: 'Static game titles',
    placeholderArt: 'Placeholder artwork',
    cardDepth: 'Card depth',
    playlistFeature: 'Enable Playlist downloads',
    listImages: 'List cover images',
    favoritesFirst: 'Favorites first',
    pinnedStars: 'Pinned favorite stars',
    hoverNames: 'Hover game names',
    listOpacity: 'List tile opacity',
    recentRange: 'Recently Added range',
    imageExpand: 'List image expansion',
    stretchDefault: 'Default cover stretching'
  };

  const ACCESS_LEVELS = {
    theme: 'basic', buttonHints: 'basic', staticTitles: 'basic', placeholderArt: 'basic',
    playlistFeature: 'basic', listImages: 'basic', favoritesFirst: 'basic', pinnedStars: 'basic',
    export: 'basic', restore: 'basic', logs: 'basic', setup: 'basic',
    uiScale: 'advanced', motion: 'advanced', tileAnimation: 'advanced', cardDepth: 'advanced',
    stretchDefault: 'advanced', hoverNames: 'advanced', listOpacity: 'advanced', recentRange: 'advanced',
    imageExpand: 'advanced', libraryManager: 'advanced', logging: 'advanced', wipe: 'advanced', admin: 'advanced'
  };

  const GUARDIAN_MANAGED_ACTIONS = [
    'admin', 'wipe', 'export', 'restore', 'revert',
    'libraryManager', 'sources', 'storage', 'refresh',
    'health', 'healthView', 'logging', 'logs', 'setup'
  ];

  const ACCESS_GROUPS = {};
  for (const action of Object.keys(ACCESS_ACTIONS)) {
    if (['settings', 'advanced'].includes(action)) ACCESS_GROUPS[action] = 'Settings access';
    else if (['theme', 'uiScale', 'motion', 'tileAnimation', 'buttonHints', 'staticTitles', 'placeholderArt', 'cardDepth'].includes(action)) ACCESS_GROUPS[action] = 'Appearance';
    else if (['stretchDefault', 'playlistFeature', 'listImages', 'favoritesFirst', 'pinnedStars', 'hoverNames', 'listOpacity', 'recentRange', 'imageExpand'].includes(action)) ACCESS_GROUPS[action] = 'Library View';
    else if (['libraryManager', 'sources', 'storage', 'refresh', 'health', 'healthView'].includes(action)) ACCESS_GROUPS[action] = 'Library Manager';
    else if (['export', 'restore', 'logging', 'logs', 'setup', 'wipe', 'admin'].includes(action)) ACCESS_GROUPS[action] = 'Data and Diagnostics';
    else ACCESS_GROUPS[action] = 'Game actions';
  }

  const BUILTIN_ROLES = {
    administrator: {
      id: 'administrator',
      name: 'Guardian',
      rules: { wipe: { mode: 'guardian', hidden: false } }
    },
    adult: {
      id: 'adult',
      name: 'Adult',
      rules: {
        admin: { mode: 'guardian', hidden: false },
        libraryManager: { mode: 'guardian', hidden: false },
        sources: { mode: 'guardian', hidden: false },
        storage: { mode: 'guardian', hidden: false },
        refresh: { mode: 'guardian', hidden: false },
        logging: { mode: 'guardian', hidden: false },
        logs: { mode: 'guardian', hidden: false },
        health: { mode: 'guardian', hidden: false },
        healthView: { mode: 'guardian', hidden: false },
        export: { mode: 'guardian', hidden: false },
        restore: { mode: 'guardian', hidden: false },
        wipe: { mode: 'guardian', hidden: false },
        setup: { mode: 'guardian', hidden: false },
        covers: { mode: 'guardian', hidden: false },
        titles: { mode: 'guardian', hidden: false },
        metadata: { mode: 'guardian', hidden: false }
      }
    },
    child: {
      id: 'child',
      name: 'Child',
      rules: {
        settings: { mode: 'allow', hidden: false },
        advanced: { mode: 'disable', hidden: true },
        admin: { mode: 'disable', hidden: true },
        libraryManager: { mode: 'disable', hidden: true },
        sources: { mode: 'disable', hidden: true },
        storage: { mode: 'disable', hidden: true },
        refresh: { mode: 'disable', hidden: true },
        logging: { mode: 'disable', hidden: true },
        logs: { mode: 'disable', hidden: true },
        health: { mode: 'disable', hidden: true },
        healthView: { mode: 'disable', hidden: true },
        export: { mode: 'disable', hidden: true },
        restore: { mode: 'disable', hidden: true },
        wipe: { mode: 'guardian', hidden: true },
        setup: { mode: 'disable', hidden: true },
        covers: { mode: 'disable', hidden: false },
        titles: { mode: 'disable', hidden: false },
        metadata: { mode: 'disable', hidden: false }
      }
    }
  };

  /* =============================
     Default Seed Catalog (matches scripts/demo/covers.py)
     ============================= */
  function createSeedGames(nowMs) {
    const fromGlobal = Array.isArray(globalThis.__GAMESHELF_DEMO_GAMES__) ? globalThis.__GAMESHELF_DEMO_GAMES__ : null;
    const raw = fromGlobal || [
      { id: 'astral-drifter', name: 'Astral Drifter', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Astral Drifter', sizeBytes: 15891378995, daysAgo: 2, favorite: true, kidFriendly: false, files: [['AstralDrifter.exe', 142606336], ['Data/starfields.pak', 8421104640], ['Data/audio_orchestra.pak', 4187593113], ['Data/vessels.pak', 3138925000], ['cover.png', 684032], ['README.txt', 4812], ['Manual/FlightGuide.pdf', 461062]] },
      { id: 'cinder-citadel', name: 'Cinder Citadel', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Cinder Citadel', sizeBytes: 30494267801, daysAgo: 18, favorite: true, kidFriendly: false, files: [['CinderCitadel.exe', 198180864], ['Packs/world_fortress.pak', 16857746636], ['Packs/textures_hd.pak', 10200547328], ['Packs/soundtrack.pak', 3236920000], ['cover.png', 868352], ['README.txt', 4621]] },
      { id: 'neon-slipstream', name: 'Neon Slipstream', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Neon Slipstream', sizeBytes: 10307921510, daysAgo: 4, favorite: false, kidFriendly: true, files: [['NeonSlipstream.exe', 95420416], ['Tracks/city_expressway.pak', 5905580032], ['Tracks/synth_radio.pak', 4306200000], ['cover.png', 716800], ['README.txt', 4262]] },
      { id: 'meadow-alchemist', name: 'Meadow Alchemist', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Meadow Alchemist', sizeBytes: 2576980377, daysAgo: 3, favorite: true, kidFriendly: true, files: [['MeadowAlchemist.exe', 62914560], ['Assets/botanicals.pak', 1610612736], ['Assets/cottage_audio.pak', 902824000], ['cover.png', 624640], ['README.txt', 4441]] },
      { id: 'frostpeak-expedition', name: 'Frostpeak Expedition', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Frostpeak Expedition', sizeBytes: 12025908428, daysAgo: 34, favorite: false, kidFriendly: false, files: [['Frostpeak.exe', 118489088], ['Content/glacier_terrain.pak', 7516192768], ['Content/weather_audio.pak', 4390500000], ['cover.png', 721920], ['README.txt', 4652]] },
      { id: 'clockwork-harbor', name: 'Clockwork Harbor', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Clockwork Harbor', sizeBytes: 7194070220, daysAgo: 12, favorite: false, kidFriendly: true, files: [['ClockworkHarbor.exe', 84934656], ['Data/harbor_blueprints.pak', 4831838208], ['Data/brass_score.pak', 2276600000], ['cover.png', 692224], ['README.txt', 5132]] },
      { id: 'echoes-of-solis', name: 'Echoes of Solis', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Echoes of Solis', sizeBytes: 4402341478, daysAgo: 1, favorite: false, kidFriendly: true, files: [['EchoesOfSolis.exe', 71303168], ['Data/temples.pak', 3113851289], ['Data/ambient_synth.pak', 1216520000], ['cover.png', 662528], ['README.txt', 4493]] },
      { id: 'ironclad-vanguard', name: 'Ironclad Vanguard', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Ironclad Vanguard', sizeBytes: 20937965568, daysAgo: 45, favorite: false, kidFriendly: false, files: [['IroncladVanguard.exe', 156237824], ['Campaign/mechs.pak', 12884901888], ['Campaign/maps.pak', 7896050000], ['cover.png', 770048], ['README.txt', 5808]] },
      { id: 'deepwater-signal', name: 'Deepwater Signal', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Deepwater Signal', sizeBytes: 8482560409, daysAgo: 26, favorite: false, kidFriendly: false, files: [['DeepwaterSignal.exe', 92274688], ['Ocean/sonar_world.pak', 5690831667], ['Ocean/hydrophone_sfx.pak', 2698800000], ['cover.png', 649216], ['README.txt', 4838]] },
      { id: 'lantern-express', name: 'Lantern Express', libraryID: 'living-room-pc', libraryName: 'Living Room PC Library', folder: '/library/living-room-pc/Lantern Express', sizeBytes: 3543348019, daysAgo: 5, favorite: false, kidFriendly: true, files: [['LanternExpress.exe', 68157440], ['Carriages/story_assets.pak', 2469606195], ['Carriages/piano_score.pak', 1004950000], ['cover.png', 629760], ['README.txt', 4624]] },
      { id: 'starlight-bomber-dx', name: 'Starlight Bomber DX', libraryID: 'nas-retro-archive', libraryName: 'NAS Retro Archive', folder: 'smb://nas.home/retro-archive/Starlight Bomber DX', sizeBytes: 440401920, daysAgo: 62, favorite: true, kidFriendly: true, files: [['StarlightBomberDX.rom', 33554432], ['Soundtrack/chiptune_ost.flac', 406323200], ['cover.png', 520192], ['README.txt', 4096]] },
      { id: 'pixel-kingdom-chronicles', name: 'Pixel Kingdom Chronicles', libraryID: 'nas-retro-archive', libraryName: 'NAS Retro Archive', folder: 'smb://nas.home/retro-archive/Pixel Kingdom Chronicles', sizeBytes: 713031680, daysAgo: 84, favorite: false, kidFriendly: true, files: [['PixelKingdom.iso', 698351616], ['Manual/WorldMap.png', 14155776], ['cover.png', 520192], ['README.txt', 4096]] },
      { id: 'turbo-circuit-94', name: "Turbo Circuit '94", libraryID: 'nas-retro-archive', libraryName: 'NAS Retro Archive', folder: 'smb://nas.home/retro-archive/Turbo Circuit 94', sizeBytes: 325058560, daysAgo: 95, favorite: false, kidFriendly: true, files: [['TurboCircuit94.bin', 324534272], ['cover.png', 520192], ['README.txt', 4096]] },
      { id: 'cavern-delver-ii', name: 'Cavern Delver II', libraryID: 'nas-retro-archive', libraryName: 'NAS Retro Archive', folder: 'smb://nas.home/retro-archive/Cavern Delver II', sizeBytes: 566231040, daysAgo: 6, favorite: false, kidFriendly: false, files: [['CavernDelver2.iso', 565706752], ['cover.png', 520192], ['README.txt', 4096]] },
      { id: 'cyber-pinball-ultra', name: 'Cyber Pinball Ultra', libraryID: 'nas-retro-archive', libraryName: 'NAS Retro Archive', folder: 'smb://nas.home/retro-archive/Cyber Pinball Ultra', sizeBytes: 193986560, daysAgo: 110, favorite: false, kidFriendly: true, files: [['CyberPinballUltra.bin', 193462272], ['cover.png', 520192], ['README.txt', 4096]] },
      { id: 'sky-pirate-armada', name: 'Sky Pirate Armada', libraryID: 'nas-retro-archive', libraryName: 'NAS Retro Archive', folder: 'smb://nas.home/retro-archive/Sky Pirate Armada', sizeBytes: 933232640, daysAgo: 52, favorite: false, kidFriendly: true, files: [['SkyPirateArmada.iso', 932708352], ['cover.png', 520192], ['README.txt', 4096]] },
      { id: 'block-cascade-remix', name: 'Block Cascade Remix', libraryID: 'nas-retro-archive', libraryName: 'NAS Retro Archive', folder: 'smb://nas.home/retro-archive/Block Cascade Remix', sizeBytes: 99614720, daysAgo: 75, favorite: false, kidFriendly: true, files: [['BlockCascadeRemix.rom', 99090432], ['cover.png', 520192], ['README.txt', 4096]] },
      { id: 'shadow-labyrinth-zero', name: 'Shadow Labyrinth Zero', libraryID: 'nas-retro-archive', libraryName: 'NAS Retro Archive', folder: 'smb://nas.home/retro-archive/Shadow Labyrinth Zero', sizeBytes: 796917760, daysAgo: 19, favorite: false, kidFriendly: false, files: [['ShadowLabyrinthZero.iso', 796393472], ['cover.png', 520192], ['README.txt', 4096]] }
    ];

    return raw.map(item => ({
      id: item.id,
      name: item.name,
      originalName: item.name,
      libraryID: item.libraryID,
      libraryName: item.libraryName,
      path: item.folder,
      sizeBytes: item.sizeBytes,
      fileCount: item.files.length,
      hasCover: true,
      coverSource: 'folder',
      coverStretch: undefined,
      favorite: !!item.favorite,
      kidFriendly: !!item.kidFriendly,
      addedAt: new Date(nowMs - item.daysAgo * DAY_MS).toISOString(),
      unavailable: false,
      files: item.files.map(([path, sizeBytes]) => ({ path, sizeBytes }))
    }));
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function buildInitialState(nowMs = Date.now()) {
    const games = createSeedGames(nowMs);
    const kidGames = games.filter(g => g.kidFriendly).map(g => g.id);
    const alexFavorites = {};
    for (const g of games) if (g.favorite) alexFavorites[g.id] = true;
    const nowIso = new Date(nowMs).toISOString();
    const earlierIso = new Date(nowMs - 4 * 60 * 1000).toISOString();
    const startupIso = new Date(nowMs - 12 * 60 * 1000).toISOString();

    const defaultLogOptions = {
      system: true, library: true, errors: true, health: true, profile: true,
      requests: false, scans: false, downloads: false,
      overrideDays: false, days: 0, overrideSize: false, sizeMB: 10
    };
    const defaultHealth = { enabled: true, intervalSeconds: 300 };

    return {
      version: 1,
      setupRequired: false,
      lastIndexedAt: nowIso,
      games,
      customCovers: {},
      serverSettings: {
        rootDir: '/library/living-room-pc',
        rootDirs: ['/library/living-room-pc'],
        dataDir: '/data',
        refreshInterval: '168h',
        verbose: false,
        logOptions: clone(defaultLogOptions),
        health: clone(defaultHealth),
        sources: [
          {
            id: 'nas-retro-archive',
            name: 'NAS Retro Archive',
            protocol: 'smb',
            url: 'smb://nas.home/retro-archive',
            username: 'gameshelf-ro',
            hasPassword: true,
            domain: 'WORKGROUP'
          }
        ],
        preferences: {},
        setupCompleted: true,
        setupStatus: 'complete'
      },
      onboardingDefaults: {
        refreshInterval: '168h',
        verbose: false,
        logOptions: clone(defaultLogOptions),
        health: clone(defaultHealth),
        preferences: {
          theme: 'classic',
          'show-hover-text': 'true',
          'show-list-images': 'true',
          'playlist-enabled': 'true',
          'recent-days': '7'
        }
      },
      access: {
        configured: true,
        guardians: [{ id: 'guardian-1', name: 'Alex' }],
        guardianPins: { 'guardian-1': DEFAULT_DEMO_PIN },
        policy: {
          rules: {
            wipe: { mode: 'guardian', hidden: false },
            export: { mode: 'guardian', hidden: false },
            restore: { mode: 'guardian', hidden: false }
          },
          remember: { enabled: true, minutes: 5 }
        },
        grants: {}
      },
      profiles: {
        enabled: true,
        activeId: 'alex',
        activeSessionPIN: true,
        roles: clone(BUILTIN_ROLES),
        roleDefaults: clone(BUILTIN_ROLES),
        profiles: [
          {
            id: 'alex',
            nickname: 'Alex',
            avatar: 'builtin:ember-knight',
            usesGuardianPIN: true,
            guardianID: 'guardian-1',
            pinRequired: true,
            hasSavedPIN: true,
            hidden: false,
            forcePINChange: false,
            tourPending: false,
            roles: ['administrator'],
            allLibraries: true,
            libraries: [],
            allGames: true,
            games: [],
            preferences: { theme: 'classic' },
            favorites: alexFavorites
          },
          {
            id: 'sam',
            nickname: 'Sam',
            avatar: 'builtin:star-pilot',
            usesGuardianPIN: false,
            guardianID: '',
            pinRequired: false,
            hasSavedPIN: false,
            hidden: false,
            forcePINChange: false,
            tourPending: false,
            roles: ['adult'],
            allLibraries: true,
            libraries: [],
            allGames: true,
            games: [],
            preferences: { theme: 'midnight' },
            favorites: { 'astral-drifter': true, 'neon-slipstream': true, 'ironclad-vanguard': true }
          },
          {
            id: 'riley',
            nickname: 'Riley',
            avatar: 'builtin:kid-dragon-friend',
            usesGuardianPIN: false,
            guardianID: '',
            pinRequired: false,
            hasSavedPIN: false,
            hidden: false,
            forcePINChange: false,
            tourPending: false,
            roles: ['child'],
            allLibraries: true,
            libraries: [],
            allGames: false,
            games: kidGames,
            preferences: { theme: 'spring' },
            favorites: { 'meadow-alchemist': true, 'block-cascade-remix': true, 'sky-pirate-armada': true }
          }
        ],
        profilePins: {}
      },
      healthEvents: [
        { name: 'Living Room PC Library', state: 'healthy', message: 'Local folder is readable (read-only)', at: earlierIso },
        { name: 'NAS Retro Archive', state: 'healthy', message: 'SMB share smb://nas.home/retro-archive is readable', at: earlierIso },
        { name: 'Living Room PC Library', state: 'healthy', message: 'Location is readable', at: nowIso },
        { name: 'NAS Retro Archive', state: 'healthy', message: 'Location is readable', at: nowIso }
      ],
      logs: [
        `${startupIso} [system] GameShelf Live Demo Sandbox initialized (read-only browser simulation)`,
        `${startupIso} [library] Indexed 10 games from Living Room PC Library (/library/living-room-pc)`,
        `${startupIso} [library] Indexed 8 games from NAS Retro Archive (smb://nas.home/retro-archive)`,
        `${earlierIso} [health] Living Room PC Library · Healthy — Local folder is readable`,
        `${earlierIso} [health] NAS Retro Archive · Healthy — SMB share is readable`,
        `${nowIso} [profile] Demo session ready as Alex (Guardian · demo PIN 1234)`
      ]
    };
  }

  /* =============================
     Demo Backend Engine
     ============================= */
  function createDemoBackend(options = {}) {
    const storage = options.storage !== undefined ? options.storage : (typeof localStorage !== 'undefined' ? localStorage : null);
    const baseHref = options.baseHref || (typeof location !== 'undefined' ? location.href : 'https://gameshelf.shannonwetnight.com/');
    const passthrough = typeof options.passthrough === 'function' ? options.passthrough : null;
    const base = new URL('.', baseHref);
    const bundledAssets = new Set(options.assets || [
      'profile-avatars/star-pilot.webp', 'placeholder.png', 'gameshelf_icon.png',
      'setup-covers.png', 'setup-cover-tidebreaker.png'
    ]);
    const coverLimit = 256 * 1024;

    let state = loadState();
    let permits = {};
    let permitSeq = 0;
    let menuLease = null;
    let healthChecking = false;

    function loadState() {
      if (storage) {
        try {
          const raw = storage.getItem(STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.version === 1 && Array.isArray(parsed.games) && parsed.serverSettings && parsed.profiles) {
              return parsed;
            }
          }
        } catch { /* fall through to seed */ }
      }
      const seeded = buildInitialState();
      saveState(seeded);
      return seeded;
    }

    function saveState(next = state) {
      if (!storage) return false;
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(next));
        return true;
      } catch {
        return false;
      }
    }

    function stageCover(next, id, bytes, contentType) {
      if (bytes.length > coverLimit) return textResponse('Demo covers must be 256 KiB or smaller. Choose a smaller image.', 413);
      const game = next.games.find(g => g.id === id);
      if (!game) return textResponse('Game not found.', 404);
      next.customCovers[id] = 'data:' + contentType + ';base64,' + bytesToBase64(bytes);
      game.hasCover = true;
      game.coverSource = 'uploaded';
    }

    function commitChanges(next) {
      if (!saveState(next)) return textResponse('Could not save demo changes. Free browser storage or choose smaller images.', 507);
      state = next;
    }

    function resetState() {
      permits = {};
      menuLease = null;
      state = buildInitialState();
      saveState(state);
      return state;
    }

    function appendLog(source, message) {
      state.logs.push(`${new Date().toISOString()} [${source}] ${message}`);
      if (state.logs.length > 250) state.logs = state.logs.slice(-250);
      saveState();
    }

    function jsonResponse(data, status = 200, extraHeaders = {}) {
      return new Response(typeof data === 'string' ? data : JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extraHeaders }
      });
    }

    function textResponse(text, status = 200, contentType = 'text/plain; charset=utf-8', extraHeaders = {}) {
      return new Response(text, {
        status,
        headers: { 'Content-Type': contentType, 'Cache-Control': 'no-store', ...extraHeaders }
      });
    }

    function binaryResponse(bytes, contentType, filename, extraHeaders = {}) {
      const data = toBytes(bytes);
      const headers = {
        'Content-Type': contentType,
        'Content-Length': String(data.byteLength),
        'Cache-Control': 'no-store',
        ...extraHeaders
      };
      if (filename) {
        headers['Content-Disposition'] = `attachment; filename="${filename.replace(/"/g, '')}"`;
      }
      return new Response(data, { status: 200, headers });
    }

    function getActiveProfile(source = state) {
      if (!source.profiles.enabled || !source.profiles.activeId) return null;
      return source.profiles.profiles.find(p => p.id === source.profiles.activeId) || null;
    }

    function getLibrariesSummary() {
      const libs = [];
      const rootDirs = state.serverSettings.rootDirs?.length
        ? state.serverSettings.rootDirs
        : (state.serverSettings.rootDir ? [state.serverSettings.rootDir] : []);

      for (const dir of rootDirs) {
        const isDefault = dir === '/library/living-room-pc';
        const id = isDefault ? 'living-room-pc' : ('local-' + dir.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase());
        const name = isDefault ? 'Living Room PC Library' : (dir.split('/').filter(Boolean).pop() || dir);
        const count = state.games.filter(g => g.libraryID === id).length;
        libs.push({ id, name, location: dir, kind: 'local', state: 'healthy', games: count });
      }
      for (const src of (state.serverSettings.sources || [])) {
        const id = src.id || ('net-' + src.url.replace(/[^a-z0-9]+/gi, '-').toLowerCase());
        const count = state.games.filter(g => g.libraryID === id).length;
        libs.push({
          id,
          name: src.name || src.url,
          location: src.url,
          kind: src.protocol || 'smb',
          state: 'healthy',
          games: count
        });
      }
      return libs;
    }

    function publicGuardiansSummary() {
      return (state.access.guardians || []).slice(0, 2).map(g => {
        const linked = state.profiles.profiles.find(p => p.usesGuardianPIN && (p.guardianID || 'guardian-1') === g.id);
        return {
          id: g.id,
          name: linked?.nickname || g.name || (g.id === 'guardian-2' ? 'Guardian 2' : 'Guardian 1'),
          avatar: linked ? (linked.avatar || '') : 'builtin:ember-knight',
          profileID: linked?.id || '',
          standalone: !linked
        };
      });
    }

    function enforceGuardianManagedDemoRules(roleId, rules) {
      if (roleId === 'administrator' || !rules) return;
      for (const action of GUARDIAN_MANAGED_ACTIONS) {
        if (!Object.hasOwn(ACCESS_ACTIONS, action)) continue;
        const rule = { ...(rules[action] || {}) };
        if (action === 'wipe') rule.mode = 'guardian';
        else if (rule.mode !== 'disable') rule.mode = 'guardian';
        rules[action] = rule;
      }
    }

    function effectiveRulesForActive() {
      if (!state.profiles.enabled) return {};
      const shared = clone(state.access.policy?.rules || {});
      const active = getActiveProfile();
      if (!active) return shared;
      const roleId = active.roles?.[0];
      if (active.usesGuardianPIN || roleId === 'administrator') {
        return { wipe: { mode: 'guardian', hidden: false } };
      }
      const role = state.profiles.roles[roleId];
      const merged = clone(shared);
      if (role?.rules) {
        for (const [action, rule] of Object.entries(role.rules)) {
          merged[action] = { ...(merged[action] || {}), ...rule };
        }
      }
      enforceGuardianManagedDemoRules(roleId, merged);
      return merged;
    }

    function profileAllowsGame(profile, game) {
      if (!state.profiles.enabled) return true;
      if (!profile) return false;
      if (profile.usesGuardianPIN || profile.roles?.[0] === 'administrator') {
        return true;
      }
      if (!profile.allLibraries && !(profile.libraries || []).includes(game.libraryID)) {
        return false;
      }
      if (!profile.allGames && !(profile.games || []).includes(game.id)) {
        return false;
      }
      return true;
    }

    function isGameVisibleToActiveProfile(id) {
      const game = state.games.find(g => g.id === id);
      return game && profileAllowsGame(getActiveProfile(), game) &&
        getLibrariesSummary().some(lib => lib.id === game.libraryID);
    }

    function guardGameAccess(id) {
      if (isGameVisibleToActiveProfile(id)) return null;
      return state.games.some(game => game.id === id)
        ? textResponse('Game access denied.', 403)
        : textResponse('Game not found.', 404);
    }

    function visibleGames() {
      const active = getActiveProfile();
      const libs = new Set(getLibrariesSummary().map(l => l.id));
      return state.games
        .filter(g => libs.has(g.libraryID) && profileAllowsGame(active, g))
        .map(g => {
          const fav = active ? Boolean(active.favorites?.[g.id]) : Boolean(g.favorite);
          return {
            id: g.id,
            name: g.name,
            sizeBytes: g.sizeBytes,
            fileCount: g.fileCount,
            hasCover: g.hasCover,
            coverSource: g.coverSource,
            ...(typeof g.coverStretch === 'boolean' ? { coverStretch: g.coverStretch } : {}),
            favorite: fav,
            addedAt: g.addedAt,
            path: g.path,
            libraryID: g.libraryID,
            libraryName: g.libraryName,
            unavailable: Boolean(g.unavailable)
          };
        });
    }

    function sanitizeProfile(profile) {
      const roleId = profile.roles?.[0] || 'adult';
      return {
        id: profile.id,
        nickname: profile.nickname,
        avatar: profile.avatar || '',
        guardianID: profile.guardianID || '',
        hidden: Boolean(profile.hidden),
        forcePINChange: Boolean(profile.forcePINChange),
        usesGuardianPIN: Boolean(profile.usesGuardianPIN),
        tourPending: Boolean(profile.tourPending),
        pinRequired: profile.usesGuardianPIN ? true : profile.pinRequired !== false,
        hasSavedPIN: Boolean(profile.usesGuardianPIN || profile.hasSavedPIN || state.profiles.profilePins[profile.id]),
        roles: [roleId],
        effectiveRoles: [roleId],
        unprotectedAdmin: Boolean(profile.unprotectedAdmin),
        allLibraries: profile.allLibraries !== false,
        libraries: [...(profile.libraries || [])],
        allGames: profile.allGames !== false,
        games: [...(profile.games || [])],
        preferences: { ...(profile.preferences || {}) },
        favorites: { ...(profile.favorites || {}) }
      };
    }

    function buildAccessPayload(manage = false) {
      const active = getActiveProfile();
      const rules = manage ? clone(state.access.policy?.rules || {}) : effectiveRulesForActive();
      const isGuardian = Boolean(active?.usesGuardianPIN);
      return {
        configured: state.access.configured,
        profilesEnabled: state.profiles.enabled,
        guardianManagedActions: GUARDIAN_MANAGED_ACTIONS,
        guardians: publicGuardiansSummary(),
        policy: {
          rules,
          remember: clone(state.access.policy?.remember || { enabled: true, minutes: 5 })
        },
        actions: ACCESS_ACTIONS,
        groups: ACCESS_GROUPS,
        levels: ACCESS_LEVELS,
        grants: clone(state.access.grants || {}),
        sessionPIN: Boolean(state.profiles.enabled && active && state.profiles.activeSessionPIN),
        guardianProfile: isGuardian,
        personalPIN: Boolean(active && !isGuardian && active.pinRequired !== false)
      };
    }

    function buildProfilesPayload(manage = false) {
      const active = getActiveProfile();
      const libs = getLibrariesSummary().map(l => ({ id: l.id, name: l.name, location: l.location }));
      const roleNames = {};
      const roleColors = {};
      for (const role of Object.values(state.profiles.roles)) {
        roleNames[role.id] = role.name;
        if (role.color) roleColors[role.id] = role.color;
      }
      const list = state.profiles.profiles
        .filter(p => manage || !p.hidden)
        .map(sanitizeProfile);

      const base = {
        enabled: state.profiles.enabled,
        needsProfile: Boolean(state.profiles.enabled && !active),
        active: active ? sanitizeProfile(active) : null,
        profiles: list,
        guardians: publicGuardiansSummary(),
        guardianConfigured: state.access.configured,
        roleNames,
        roleColors,
        hasProfileData: state.profiles.profiles.length > 0,
        backupRequiresPassphrase: state.profiles.enabled
      };
      if (manage) {
        base.roles = clone(state.profiles.roles);
        base.roleDefaults = clone(state.profiles.roleDefaults);
        base.libraries = libs;
        base.actions = ACCESS_ACTIONS;
        base.groups = ACCESS_GROUPS;
        base.levels = ACCESS_LEVELS;
        base.pinProtectedActions = ['settings', 'advanced', 'admin', 'libraryManager', 'sources', 'storage', 'refresh', 'logging', 'logs', 'health', 'healthView', 'covers', 'titles', 'metadata'];
        base.guardianManagedActions = GUARDIAN_MANAGED_ACTIONS;
      }
      return base;
    }

    function actionMode(action) {
      if (action === 'admin') return state.access.configured ? 'guardian' : 'allow';
      if (!state.profiles.enabled && state.access.configured) return 'allow';
      const rules = effectiveRulesForActive();
      const m = rules[action]?.mode || 'allow';
      if (action === 'wipe') return m === 'disable' ? 'disable' : (state.access.configured && state.profiles.enabled ? 'guardian' : 'allow');
      if ((action === 'export' || action === 'restore') && !state.profiles.enabled && m === 'guardian') return 'allow';
      return m;
    }

    function guardActions(actions, headers, { requireFresh = false } = {}) {
      const blocked = actions.find(a => actionMode(a) === 'disable');
      if (blocked) {
        return jsonResponse({
          code: 'action_disabled',
          actions: [blocked],
          message: 'This option has been disabled by a GameShelf Guardian.'
        }, 403);
      }
      const now = Date.now();
      const leaseHeader = headers.get('X-GameShelf-Menu');
      const pinHeader = headers.get('X-GameShelf-PIN');
      const needed = actions.filter(action => {
        const m = actionMode(action);
        if (!['pin', 'guardian'].includes(m)) return false;
        if (!requireFresh && action === 'settings' && m === 'pin' && state.access.configured && state.profiles.enabled && state.profiles.activeSessionPIN) return false;
        if (!requireFresh && action !== 'wipe' && Date.parse(state.access.grants[action] || '') > now) return false;
        if (!requireFresh && action !== 'wipe' && leaseHeader && menuLease && leaseHeader === menuLease.lease && Date.parse(menuLease.expiresAt) > now && menuLease.gates[action]) return false;
        return true;
      });
      if (!needed.length) return null;
      if (!state.access.configured) {
        return jsonResponse({ code: 'pin_setup_required', actions: needed, message: 'Create a Guardian PIN first.' }, 428);
      }
      const permitEntry = pinHeader && permits[pinHeader];
      const permitActions = Array.isArray(permitEntry) ? permitEntry : permitEntry?.actions;
      if (permitActions && needed.every(a => permitActions.includes(a))) {
        const guardianID = Array.isArray(permitEntry) ? '' : (permitEntry.guardianID || '');
        delete permits[pinHeader];
        return new Response(null, { status: 204, headers: { 'X-GameShelf-PIN-Consumed': 'true', ...(guardianID ? { 'X-Demo-Guardian': guardianID } : {}) } });
      }
      return jsonResponse({ code: 'pin_required', actions: needed, message: 'Enter PIN to continue.' }, 423);
    }

    function verifyPin(pin, guardianOnly = false, specificGuardianId = '') {
      if (!/^\d{4}$/.test(String(pin || ''))) return false;
      if (specificGuardianId) {
        return state.access.guardianPins[specificGuardianId] === pin;
      }
      if (guardianOnly) {
        if (state.access.guardians.length === 1) {
          return state.access.guardianPins[state.access.guardians[0].id] === pin;
        }
        return false;
      }
      const active = getActiveProfile();
      if (active && !active.usesGuardianPIN) {
        return active.pinRequired !== false && state.profiles.profilePins[active.id] === pin;
      }
      if (active && active.usesGuardianPIN) {
        return state.access.guardianPins[active.guardianID || 'guardian-1'] === pin;
      }
      if (state.access.guardians.length === 1) {
        return state.access.guardianPins[state.access.guardians[0].id] === pin;
      }
      return false;
    }

    function getCoverDataUrl(gameId) {
      return state.customCovers?.[gameId] || null;
    }

    function assetUrl(pathname) {
      const name = pathname.slice(1);
      if (!pathname.startsWith('/') || !bundledAssets.has(name)) return null;
      return new URL(name, base).href;
    }

    function getStaticCoverUrl(gameId) {
      return new URL(`covers/${encodeURIComponent(gameId)}.svg`, base).href;
    }

    function buildSampleGameZip(game) {
      const readme = [
        `${game.name} — GameShelf Live Demo Sample Archive`,
        '================================================',
        '',
        'This tiny ZIP archive was generated locally inside your browser by the',
        'GameShelf Live Demo Sandbox (zero backend server, zero external downloads).',
        '',
        `Library:       ${game.libraryName}`,
        `Demo Path:     ${game.path}`,
        `Simulated Size:${(game.sizeBytes / (1024 * 1024)).toFixed(1)} MB (${game.fileCount} files)`,
        '',
        'In a real self-hosted GameShelf instance, downloading this game streams the',
        'real game folder straight from your local drive or NAS share without',
        'modifying your read-only game files.',
        '',
        'Learn more: https://github.com/ShannonWetnight/GameShelf'
      ].join('\n');

      const manifest = JSON.stringify({
        demo: true,
        id: game.id,
        name: game.name,
        library: game.libraryName,
        simulatedSizeBytes: game.sizeBytes,
        files: game.files
      }, null, 2);

      const safeFolder = game.name.replace(/[<>:"/\\|?*]+/g, '_');
      return buildZip([
        { name: `${safeFolder}/README-DEMO.txt`, data: readme },
        { name: `${safeFolder}/demo-manifest.json`, data: manifest }
      ]);
    }

    function buildPlaylistZip(gameIds) {
      const selected = gameIds
        .map(id => state.games.find(g => g.id === id))
        .filter(Boolean);
      const entries = [
        {
          name: 'PLAYLIST-README.txt',
          data: [
            'GameShelf Live Demo — Multi-Game Playlist Archive',
            '=================================================',
            '',
            `Games included (${selected.length}):`,
            ...selected.map(g => ` - ${g.name} (${g.libraryName})`),
            '',
            'Generated 100% locally in your browser by the GameShelf Live Demo Sandbox.'
          ].join('\n')
        }
      ];
      for (const game of selected) {
        const safeFolder = game.name.replace(/[<>:"/\\|?*]+/g, '_');
        entries.push({
          name: `${safeFolder}/README-DEMO.txt`,
          data: `${game.name} (${game.libraryName}) — Sample demo archive entry.\nSimulated files: ${game.fileCount}.\n`
        });
      }
      return buildZip(entries);
    }

    function buildBackupZip(params) {
      const entries = [];
      if (params.get('state') === '1') {
        entries.push({
          name: 'library-state.json',
          data: JSON.stringify({ games: state.games, lastIndexedAt: state.lastIndexedAt }, null, 2)
        });
      }
      if (params.get('settings') === '1') {
        entries.push({
          name: 'server-settings.json',
          data: JSON.stringify(state.serverSettings, null, 2)
        });
      }
      if (params.get('logs') === '1') {
        entries.push({ name: 'gameshelf.log', data: state.logs.join('\n') + '\n' });
      }
      if (params.get('health') === '1') {
        entries.push({
          name: 'health-history.json',
          data: JSON.stringify({ events: state.healthEvents, options: state.serverSettings.health }, null, 2)
        });
      }
      if (params.get('profiles') === '1') {
        entries.push({
          name: 'profiles.json',
          data: JSON.stringify({
            enabled: state.profiles.enabled,
            roles: state.profiles.roles,
            profiles: state.profiles.profiles.map(sanitizeProfile)
          }, null, 2)
        });
      }
      const coverIds = params.getAll('cover');
      for (const id of coverIds) {
        const game = state.games.find(g => g.id === id);
        if (!game) continue;
        const custom = getCoverDataUrl(id);
        if (custom && custom.startsWith('data:image/png;base64,')) {
          const raw = atob(custom.slice('data:image/png;base64,'.length));
          const buf = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i);
          entries.push({ name: `covers/${id}.png`, data: buf });
        } else {
          entries.push({
            name: `folder-covers/${id}.txt`,
            data: `Game folder cover reference for ${game.name}\n`
          });
        }
      }
      if (!entries.length) {
        entries.push({ name: 'README.txt', data: 'GameShelf Demo Backup\n' });
      }
      return buildZip(entries);
    }

    async function readRequestBody(input, init) {
      if (init && init.body !== undefined && init.body !== null) return init.body;
      if (typeof Request === 'function' && input instanceof Request) {
        const method = (init?.method || input.method || 'GET').toUpperCase();
        if (!['GET', 'HEAD'].includes(method)) return await input.arrayBuffer();
      }
      return null;
    }

    async function readBodyAsText(body) {
      if (body == null) return '';
      if (typeof body === 'string') return body;
      if (body instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(body));
      if (ArrayBuffer.isView(body)) return new TextDecoder().decode(body);
      if (typeof Blob !== 'undefined' && body instanceof Blob) return await body.text();
      return String(body);
    }

    async function readBodyAsBytes(body) {
      if (body == null) return new Uint8Array(0);
      if (body instanceof Uint8Array) return body;
      if (body instanceof ArrayBuffer) return new Uint8Array(body);
      if (ArrayBuffer.isView(body)) return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
      if (typeof Blob !== 'undefined' && body instanceof Blob) return new Uint8Array(await body.arrayBuffer());
      return new TextEncoder().encode(String(body));
    }

    function bytesToBase64(bytes) {
      let binary = '';
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    }

    function dataUrlToResponse(dataUrl) {
      const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
      if (!match) return new Response('Invalid image', { status: 404 });
      const raw = atob(match[2]);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return new Response(bytes, { status: 200, headers: { 'Content-Type': match[1], 'Cache-Control': 'no-store' } });
    }

    async function handleRequest(input, init = {}) {
      const rawUrl = typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input?.url || '';
      let parsed;
      try {
        parsed = new URL(rawUrl, base);
      } catch {
        return jsonResponse({ message: 'Invalid demo request URL.' }, 400);
      }

      // Safety guarantee: zero external network requests!
      if (parsed.protocol !== base.protocol || parsed.host !== base.host || parsed.origin !== base.origin) {
        return jsonResponse({ message: 'External network calls are disabled in the GameShelf Live Demo Sandbox.' }, 403);
      }

      // The production UI calls absolute API paths even on project pages.
      const pathname = parsed.pathname.startsWith(base.pathname)
        ? '/' + parsed.pathname.slice(base.pathname.length)
        : parsed.pathname.replace(/^\/[A-Za-z]:(?=\/)/, '');
      const params = parsed.searchParams;
      const method = (init?.method || (typeof Request === 'function' && input instanceof Request ? input.method : 'GET')).toUpperCase();
      const headers = new Headers(init?.headers !== undefined ? init.headers : (typeof Request === 'function' && input instanceof Request ? input.headers : undefined));
      if (state.profiles.enabled && !getActiveProfile() &&
          /^\/(api\/|download|covers\/)/.test(pathname) && !/^\/api\/(profiles|access)(\/|$)/.test(pathname)) {
        return jsonResponse({ code: 'profile_required', actions: null, message: 'Choose your family profile.' }, 401);
      }
      const direct = /^\/(?:download|download-file|api\/game-files?|covers|api\/cover-source)\/(.*)$/.exec(pathname);
      let directId;
      if (direct) {
        try { directId = decodeURIComponent(direct[1]); }
        catch { return textResponse('Invalid game ID.', 400); }
        if (pathname.startsWith('/covers/')) directId = directId.replace(/\.svg$/, '');
        const error = guardGameAccess(directId);
        if (error) return error;
      }

      const asset = assetUrl(pathname);
      if (asset && method === 'GET') {
        if (passthrough) return passthrough(asset, { redirect: 'error' });
        if (pathname.startsWith('/profile-avatars/')) return binaryResponse(new Uint8Array([0x52, 0x49, 0x46, 0x46]), 'image/webp');
      }
      /* --- Covers --- */
      if (pathname.startsWith('/covers/') || pathname.startsWith('/api/cover-source/')) {
        const id = directId;
        const custom = pathname.startsWith('/covers/') ? getCoverDataUrl(id) : null;
        if (custom) return dataUrlToResponse(custom);
        const staticUrl = getStaticCoverUrl(id);
        if (passthrough) return passthrough(staticUrl, { cache: 'no-cache', redirect: 'error' });
        const game = state.games.find(g => g.id === id);
        if (!game) return textResponse('Cover not found', 404);
        return textResponse(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#111c33"/></svg>`, 200, 'image/svg+xml');
      }

      /* --- Downloads (ZIPs & individual files) --- */
      if (pathname.startsWith('/download/')) {
        const denied = guardActions(['downloads'], headers);
        if (denied && denied.status !== 204) return denied;
        const id = directId;
        const game = state.games.find(g => g.id === id);
        if (!game) return textResponse('Game not found.', 404);
        appendLog('download', `Generated demo ZIP for ${game.name}`);
        const zip = buildSampleGameZip(game);
        const safeName = game.name.replace(/[^a-z0-9._ -]+/gi, '_') + '.zip';
        return binaryResponse(zip, 'application/zip', safeName, denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      if (pathname === '/download-playlist' || pathname === '/download-cart') {
        const denied = guardActions(['downloads'], headers);
        if (denied && denied.status !== 204) return denied;
        const ids = params.getAll('game');
        if (!ids.length) return textResponse('Choose at least one game.', 400);
        for (const id of ids) {
          const error = guardGameAccess(id);
          if (error) return error;
        }
        appendLog('download', `Generated demo Playlist ZIP (${ids.length} game${ids.length === 1 ? '' : 's'})`);
        const zip = buildPlaylistZip(ids);
        return binaryResponse(zip, 'application/zip', 'gameshelf-playlist.zip', denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      if (pathname.startsWith('/api/game-file/') || pathname.startsWith('/download-file/')) {
        const denied = guardActions(['downloads'], headers);
        if (denied && denied.status !== 204) return denied;
        const id = directId;
        const filePath = params.get('path') || 'README.txt';
        const game = state.games.find(g => g.id === id);
        if (!game) return textResponse('Game not found.', 404);
        const fileName = filePath.split('/').pop() || 'sample.txt';
        appendLog('download', `Generated demo file ${filePath} for ${game.name}`);
        const content = [
          `GameShelf Live Demo — Sample File (${filePath})`,
          `Game: ${game.name}`,
          `Library: ${game.libraryName}`,
          '',
          'This lightweight placeholder file was generated locally in your browser',
          'by the GameShelf Live Demo Sandbox.'
        ].join('\n') + '\n';
        return binaryResponse(content, 'application/octet-stream', fileName, denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      const body = await readRequestBody(input, init);

      /* --- Version & Stats --- */
      if (pathname === '/api/version') {
        return jsonResponse({ channel: 'stable', version: 'Live Demo (Sandbox)' });
      }

      if (pathname === '/api/stats') {
        const games = visibleGames();
        return jsonResponse({
          gameCount: games.length,
          fileCount: games.reduce((sum, g) => sum + (g.fileCount || 0), 0),
          totalSizeBytes: games.reduce((sum, g) => sum + (g.sizeBytes || 0), 0),
          coveredGameCount: games.filter(g => g.hasCover).length,
          lastIndexedAt: state.lastIndexedAt
        });
      }

      /* --- Setup --- */
      if (pathname === '/api/setup/restart' && method === 'POST') {
        state.setupRequired = true;
        state.serverSettings.setupCompleted = false;
        state.serverSettings.setupStatus = 'pending';
        saveState();
        appendLog('system', 'Returned to first-time setup wizard');
        return jsonResponse({ restarted: true });
      }

      if (pathname === '/api/setup') {
        if (method === 'GET') {
          return jsonResponse({
            required: Boolean(state.setupRequired),
            mounts: ['/library/living-room-pc', '/library/indie-vault', '/library/lan-party'],
            port: 8080,
            member: false,
            settings: clone(state.serverSettings)
          });
        }
        if (method === 'POST') {
          if (params.get('skip') === '1') {
            state.setupRequired = false;
            state.serverSettings.setupCompleted = false;
            state.serverSettings.setupStatus = 'skipped';
            saveState();
            return jsonResponse({ complete: false, settings: clone(state.serverSettings) });
          }
          const incoming = JSON.parse(await readBodyAsText(body) || '{}');
          const draft = params.get('draft') === '1';
          state.serverSettings = {
            ...state.serverSettings,
            ...incoming,
            setupCompleted: !draft,
            setupStatus: draft ? 'pending' : 'complete'
          };
          if (!draft) state.setupRequired = false;
          saveState();
          appendLog('system', draft ? 'Saved first-time setup draft' : 'Completed first-time setup');
          return jsonResponse({ complete: !draft, settings: clone(state.serverSettings) });
        }
      }

      /* --- Games, Files, Metadata --- */
      if (pathname === '/api/games') {
        if (params.get('forceRefresh') === '1') {
          state.lastIndexedAt = new Date().toISOString();
          appendLog('library', `Refreshed library (${state.games.length} games across ${getLibrariesSummary().length} locations)`);
        }
        return jsonResponse(visibleGames());
      }

      if (pathname === '/api/libraries') {
        const active = getActiveProfile();
        const hideHealth = actionMode('healthView') === 'disable';
        const libs = getLibrariesSummary()
          .filter(lib => !active || active.usesGuardianPIN || active.roles?.[0] === 'administrator' || active.allLibraries || (active.libraries || []).includes(lib.id))
          .map(lib => ({
            id: lib.id,
            name: lib.name,
            state: hideHealth ? 'restricted' : (state.serverSettings.health?.enabled === false ? 'disabled' : lib.state),
            games: visibleGames().filter(g => g.libraryID === lib.id).length
          }));
        return jsonResponse(libs);
      }

      if (pathname.startsWith('/api/game-files/')) {
        const id = directId;
        const game = state.games.find(g => g.id === id);
        if (!game) return jsonResponse({ files: [], truncated: false, unavailable: false });
        return jsonResponse({ files: clone(game.files || []), truncated: false, unavailable: Boolean(game.unavailable) });
      }

      if (pathname.startsWith('/api/favorite/') && method === 'PUT') {
        const id = decodeURIComponent(pathname.slice('/api/favorite/'.length));
        const payload = JSON.parse(await readBodyAsText(body) || '{}');
        const nextFav = Boolean(payload.favorite);
        const denied = guardActions([nextFav ? 'favoriteAdd' : 'favoriteRemove'], headers);
        if (denied && denied.status !== 204) return denied;
        const game = state.games.find(g => g.id === id);
        if (!game) return jsonResponse({ message: 'Game not found.' }, 404);
        const active = getActiveProfile();
        if (active) {
          active.favorites = active.favorites || {};
          if (nextFav) active.favorites[id] = true;
          else delete active.favorites[id];
        } else {
          game.favorite = nextFav;
        }
        saveState();
        return jsonResponse({ favorite: nextFav }, 200, denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      if (pathname.startsWith('/api/game-title/') && method === 'PUT') {
        const denied = guardActions(['titles'], headers);
        if (denied && denied.status !== 204) return denied;
        const id = decodeURIComponent(pathname.slice('/api/game-title/'.length));
        const payload = JSON.parse(await readBodyAsText(body) || '{}');
        const game = state.games.find(g => g.id === id);
        if (!game) return jsonResponse({ message: 'Game not found.' }, 404);
        const nextName = String(payload.title || '').trim() || game.originalName;
        game.name = nextName;
        saveState();
        appendLog('library', `Updated display title for ${id} to "${nextName}"`);
        return jsonResponse({ name: game.name }, 200, denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      if (pathname.startsWith('/api/cover-fit/') && method === 'PUT') {
        const denied = guardActions(['covers'], headers);
        if (denied && denied.status !== 204) return denied;
        const id = decodeURIComponent(pathname.slice('/api/cover-fit/'.length));
        const payload = JSON.parse(await readBodyAsText(body) || '{}');
        const game = state.games.find(g => g.id === id);
        if (!game) return jsonResponse({ message: 'Game not found.' }, 404);
        game.coverStretch = Boolean(payload.stretch);
        saveState();
        return jsonResponse({ coverStretch: game.coverStretch }, 200, denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      if (pathname.startsWith('/api/covers/') && method === 'PUT') {
        const denied = guardActions(['covers'], headers);
        if (denied && denied.status !== 204) return denied;
        const id = decodeURIComponent(pathname.slice('/api/covers/'.length));
        const game = state.games.find(g => g.id === id);
        if (!game) return jsonResponse({ message: 'Game not found.' }, 404);
        const bytes = await readBodyAsBytes(body);
        const contentType = headers.get('Content-Type') || 'image/png';
        const next = clone(state);
        const error = stageCover(next, id, bytes, contentType) || commitChanges(next);
        if (error) return error;
        appendLog('library', `Saved custom cover art for ${game.name} (browser sandbox)`);
        return jsonResponse({ saved: true, coverSource: 'uploaded' }, 200, denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      if (pathname.startsWith('/api/metadata-reset/') && method === 'PUT') {
        const denied = guardActions(['metadata'], headers);
        if (denied && denied.status !== 204) return denied;
        const id = decodeURIComponent(pathname.slice('/api/metadata-reset/'.length));
        const sel = JSON.parse(await readBodyAsText(body) || '{}');
        const next = clone(state);
        const game = next.games.find(g => g.id === id);
        if (!game) return jsonResponse({ message: 'Game not found.' }, 404);
        if (sel.title) game.name = game.originalName;
        if (sel.cover) {
          if (next.customCovers) delete next.customCovers[id];
          game.hasCover = true;
          game.coverSource = 'folder';
          delete game.coverStretch;
        }
        const active = getActiveProfile(next);
        if (sel.favorite) {
          if (active && active.favorites) delete active.favorites[id];
          else game.favorite = false;
        }
        const error = commitChanges(next);
        if (error) return error;
        const updated = visibleGames().find(g => g.id === id);
        return jsonResponse(updated, 200, denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      /* --- Server Settings, Revert, Wipe, Sources, Health, Logs --- */
      if (pathname === '/api/server-settings/revert') {
        const target = clone(state.onboardingDefaults);
        const etag = '"' + (await sha256Hex(JSON.stringify(target))).slice(0, 16) + '"';
        if (method === 'GET') {
          return jsonResponse(target, 200, { ETag: etag });
        }
        if (method === 'POST') {
          const denied = guardActions(['revert'], headers);
          if (denied && denied.status !== 204) return denied;
          if (headers.get('If-Match') !== etag) {
            return textResponse('Settings changed. Close this dialog and review the defaults again.', 412);
          }
          state.serverSettings.refreshInterval = target.refreshInterval;
          state.serverSettings.verbose = target.verbose;
          state.serverSettings.logOptions = clone(target.logOptions);
          state.serverSettings.health = clone(target.health);
          state.serverSettings.preferences = clone(target.preferences);
          saveState();
          appendLog('system', 'Reverted shared settings to first-time setup defaults');
          return new Response(null, { status: 204 });
        }
      }

      if (pathname === '/api/server-settings/reset' && method === 'POST') {
        const denied = state.profiles.enabled ? guardActions(['wipe'], headers) : null;
        if (denied && denied.status !== 204) return denied;
        const payload = JSON.parse(await readBodyAsText(body) || '{}');
        if (payload.confirm !== 'Game Over') {
          return textResponse('Type Game Over to confirm.', 400);
        }
        resetState();
        state.setupRequired = true;
        state.serverSettings.setupCompleted = false;
        state.serverSettings.setupStatus = 'pending';
        state.profiles.enabled = false;
        state.profiles.activeId = null;
        state.access.configured = false;
        state.access.guardians = [];
        state.access.guardianPins = {};
        saveState();
        return jsonResponse({ wiped: true });
      }

      if (pathname === '/api/server-settings') {
        if (method === 'GET') {
          return jsonResponse(clone(state.serverSettings));
        }
        if (method === 'PUT') {
          const next = JSON.parse(await readBodyAsText(body) || '{}');
          state.serverSettings = { ...state.serverSettings, ...next };
          saveState();
          appendLog('system', 'Saved server settings');
          return jsonResponse({ settings: clone(state.serverSettings) });
        }
      }

      if (pathname === '/api/source-status') {
        const sources = (state.serverSettings.sources || []).map(src => ({
          id: src.id || src.url,
          name: src.name || src.url,
          state: 'healthy'
        }));
        return jsonResponse({ busy: false, message: '', sources });
      }

      if (pathname === '/api/health/check' && method === 'POST') {
        healthChecking = true;
        const nowIso = new Date().toISOString();
        for (const lib of getLibrariesSummary()) {
          state.healthEvents.push({
            name: lib.name,
            state: 'healthy',
            message: 'Location is readable (demo check)',
            at: nowIso
          });
        }
        if (state.healthEvents.length > 60) state.healthEvents = state.healthEvents.slice(-60);
        appendLog('health', 'Manual connection check completed — all locations healthy');
        setTimeout(() => { healthChecking = false; }, 350);
        return jsonResponse({ checking: true }, 202);
      }

      if (pathname === '/api/health') {
        const nowIso = new Date().toISOString();
        const sources = getLibrariesSummary().map(lib => ({
          id: lib.id,
          name: lib.name,
          location: lib.location,
          state: lib.state,
          message: 'Location is readable',
          games: lib.games,
          lastChecked: nowIso,
          lastSuccess: nowIso
        }));
        return jsonResponse({
          state: 'healthy',
          checking: healthChecking,
          options: clone(state.serverSettings.health || { enabled: true, intervalSeconds: 300 }),
          sources,
          events: clone(state.healthEvents)
        });
      }

      if (pathname === '/api/library-folders') {
        const reqPath = params.get('path') || '';
        const tree = {
          '': { path: '', parent: '', folders: ['/library/living-room-pc', '/library/indie-vault', '/library/lan-party'] },
          '/library': { path: '/library', parent: '', folders: ['/library/living-room-pc', '/library/indie-vault', '/library/lan-party'] },
          '/library/living-room-pc': { path: '/library/living-room-pc', parent: '/library', folders: [] },
          '/library/indie-vault': { path: '/library/indie-vault', parent: '/library', folders: [] },
          '/library/lan-party': { path: '/library/lan-party', parent: '/library', folders: [] }
        };
        if (tree[reqPath]) return jsonResponse(tree[reqPath]);
        if (reqPath.startsWith('/library/')) {
          return jsonResponse({ path: reqPath, parent: '/library', folders: [] });
        }
        return textResponse('Choose a folder inside /library in the demo sandbox.', 400);
      }

      if (pathname === '/api/network-test' && method === 'POST') {
        const source = JSON.parse(await readBodyAsText(body) || '{}');
        if (!source.url || !/^[a-z]+:\/\//i.test(source.url)) {
          return textResponse('Enter a valid network location URL.', 400);
        }
        if (source.protocol === 'sftp' && !source.hostKey) {
          return jsonResponse({
            requiresTrust: true,
            hostKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIDemoGameShelfKeyFingerprint',
            fingerprint: 'SHA256:GameShelfDemoFingerprint2026ReadOnlyKey'
          });
        }
        const normalized = {
          ...source,
          id: source.id || ('net-' + Math.random().toString(36).slice(2, 8)),
          name: source.name || source.url.replace(/^[a-z]+:\/\//i, '').split('/')[0] || 'Network Share',
          hasPassword: Boolean(source.password || source.hasPassword)
        };
        delete normalized.password;
        appendLog('health', `Tested connection to ${normalized.url} (demo)`);
        return jsonResponse({ source: normalized, folders: 8 });
      }

      if (pathname === '/api/logs') {
        const denied = guardActions(['logs'], headers);
        if (denied && denied.status !== 204) return denied;
        const lines = [...state.logs];
        if (params.get('export') === '1') {
          lines.push(`${new Date().toISOString()} [system] Exported application logs from demo sandbox`);
        }
        return textResponse(lines.join('\n') + '\n', 200);
      }

      if (pathname === '/api/settings-events' && method === 'POST') {
        const prefs = JSON.parse(await readBodyAsText(body) || '{}');
        const active = getActiveProfile();
        if (active) {
          active.preferences = { ...(active.preferences || {}), ...prefs };
        } else {
          state.serverSettings.preferences = { ...(state.serverSettings.preferences || {}), ...prefs };
        }
        saveState();
        return jsonResponse({ saved: true });
      }

      /* --- Backup & Restore --- */
      if (pathname === '/api/library-backup') {
        const denied = guardActions(['export'], headers);
        if (denied && denied.status !== 204) return denied;
        const zip = buildBackupZip(params);
        appendLog('system', 'Exported demo library backup ZIP');
        return binaryResponse(zip, 'application/zip', 'gameshelf-library-backup.zip', denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      if (pathname === '/api/library-restore' && method === 'POST') {
        const denied = guardActions(['restore'], headers);
        if (denied && denied.status !== 204) return denied;
        const bytes = await readBodyAsBytes(body);
        const entries = parseZipEntries(bytes);
        if (!entries) return textResponse('Choose a valid GameShelf backup ZIP file.', 400);
        const sha = await sha256Hex(bytes);
        const byName = new Map(entries.map(e => [e.name, e]));
        const hasState = byName.has('library-state.json');
        const hasSettings = byName.has('server-settings.json');
        const hasHealth = byName.has('health-history.json');
        const hasProfiles = byName.has('profiles.json');
        const coverEntries = entries.filter(e => e.name.startsWith('covers/') && /\.(png|jpe?g|webp)$/i.test(e.name));
        const folderCoversSkipped = entries.filter(e => e.name.startsWith('folder-covers/')).length;
        const logsSkipped = byName.has('gameshelf.log');

        if (params.get('apply') !== '1') {
          return jsonResponse({
            sha256: sha,
            state: hasState,
            covers: coverEntries.length,
            settings: hasSettings,
            health: hasHealth,
            profiles: hasProfiles,
            folderCoversSkipped,
            logsSkipped,
            requiresLogin: false,
            requiresPIN: false
          });
        }

        if (headers.get('X-Preview-SHA256') && headers.get('X-Preview-SHA256') !== sha) {
          return textResponse('Backup file changed after preview. Choose the file again.', 409);
        }
        const next = clone(state);
        const decoder = new TextDecoder();
        if (params.get('state') === '1' && hasState && byName.get('library-state.json').data) {
          try {
            const parsed = JSON.parse(decoder.decode(byName.get('library-state.json').data));
            if (Array.isArray(parsed.games)) next.games = parsed.games;
          } catch { /* ignore malformed */ }
        }
        if (params.get('settings') === '1' && hasSettings && byName.get('server-settings.json').data) {
          try {
            const parsed = JSON.parse(decoder.decode(byName.get('server-settings.json').data));
            next.serverSettings = { ...next.serverSettings, ...parsed };
          } catch { /* ignore malformed */ }
        }
        if (params.get('health') === '1' && hasHealth && byName.get('health-history.json').data) {
          try {
            const parsed = JSON.parse(decoder.decode(byName.get('health-history.json').data));
            if (Array.isArray(parsed.events)) next.healthEvents = parsed.events;
          } catch { /* ignore malformed */ }
        }
        if (params.get('covers') === '1') {
          for (const entry of coverEntries) {
            if (!entry.data) return textResponse('Unsupported cover compression in demo backup.', 400);
            const id = entry.name.replace(/^covers\//, '').replace(/\.[^.]+$/, '');
            const format = entry.name.split('.').pop().toLowerCase().replace(/^jpg$/, 'jpeg');
            const error = stageCover(next, id, entry.data, 'image/' + format);
            if (error) return error;
          }
        }
        const error = commitChanges(next);
        if (error) return error;
        appendLog('system', 'Restored selected demo backup data');
        return jsonResponse({ restored: true, preferences: state.serverSettings.preferences || {} });
      }

      /* --- Access & Guardian PIN --- */
      if (pathname === '/api/access/leave' && method === 'POST') {
        const payload = JSON.parse(await readBodyAsText(body) || '{}');
        if (payload.scope === 'settings') menuLease = null;
        else if (menuLease && payload.scope) delete menuLease.gates[payload.scope];
        return new Response(null, { status: 204 });
      }

      if (pathname === '/api/access/enter' && method === 'POST') {
        const payload = JSON.parse(await readBodyAsText(body) || '{}');
        const needed = [payload.action];
        if (payload.action === 'libraryManager' || (payload.action === 'settings' && payload.level === 'advanced')) {
          needed.push('advanced', 'settings');
        }
        if (payload.action === 'advanced') needed.push('settings');
        const denied = guardActions([...new Set(needed)], headers);
        if (denied && denied.status !== 204) return denied;
        menuLease ||= {
          lease: 'demo-lease-' + (++permitSeq),
          expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
          gates: {}
        };
        for (const action of needed) menuLease.gates[action] = true;
        return jsonResponse(menuLease, 200, denied?.status === 204 ? { 'X-GameShelf-PIN-Consumed': 'true' } : {});
      }

      if (pathname === '/api/access/unlock' && method === 'POST') {
        const payload = JSON.parse(await readBodyAsText(body) || '{}');
        const actions = Array.isArray(payload.actions) ? payload.actions : [];
        const guardianOnly = Boolean(payload.guardianID) || actions.some(a => GUARDIAN_MANAGED_ACTIONS.includes(a) || actionMode(a) === 'guardian');
        let targetGuardianId = payload.guardianID || '';
        if (guardianOnly) {
          if (targetGuardianId) {
            if (!state.access.guardians.some(g => g.id === targetGuardianId)) {
              return textResponse('Choose a valid GameShelf Guardian.', 400);
            }
          } else if (state.access.guardians.length === 1) {
            targetGuardianId = state.access.guardians[0].id;
          } else if (state.access.guardians.length >= 2) {
            return jsonResponse({ code: 'guardian_required', actions, message: 'This action requires permission from a GameShelf Guardian.' }, 400);
          }
        }
        if (!verifyPin(payload.pin, guardianOnly, targetGuardianId)) {
          return jsonResponse({ message: `That PIN did not match. (Demo Guardian PIN is ${DEFAULT_DEMO_PIN}.)` }, 401);
        }
        const rem = state.access.policy?.remember || { enabled: true, minutes: 5 };
        const remembered = Boolean(payload.remember && rem.enabled !== false && !actions.includes('wipe'));
        const expiresAt = new Date(Date.now() + (remembered ? (rem.minutes || 5) * 60000 : 60000)).toISOString();
        let token = '';
        if (remembered) {
          for (const action of actions) state.access.grants[action] = expiresAt;
          saveState();
        } else {
          token = 'demo-permit-' + (++permitSeq);
          permits[token] = { actions, guardianID: targetGuardianId };
        }
        appendLog('profile', `PIN unlocked (${actions.join(', ') || 'access'})`);
        return jsonResponse({ unlocked: actions, expiresAt, remembered, token, ...(targetGuardianId ? { guardianID: targetGuardianId } : {}) });
      }

      if (pathname === '/api/access') {
        if (method === 'GET') {
          return jsonResponse(buildAccessPayload(params.get('manage') === '1'));
        }
        if (method === 'PUT') {
          const denied = guardActions(['admin'], headers);
          if (denied && denied.status !== 204) return denied;
          const payload = JSON.parse(await readBodyAsText(body) || '{}');
          const gid = payload.guardianID || 'guardian-1';
          const exists = state.access.guardians.some(g => g.id === gid);
          if (exists && payload.newPin && payload.currentPin && !verifyPin(payload.currentPin, true, gid)) {
            return jsonResponse({ message: 'Current PIN did not match.' }, 401);
          }
          const created = !state.access.configured;
          state.access.configured = true;
          if (payload.policy) state.access.policy = payload.policy;
          if (payload.newPin && /^\d{4}$/.test(payload.newPin)) {
            state.access.guardianPins[gid] = payload.newPin;
            state.access.grants = {};
            permits = {};
          }
          const linked = state.profiles.profiles.find(p => p.usesGuardianPIN && (p.guardianID || 'guardian-1') === gid);
          const gName = linked?.nickname || payload.guardianName || state.access.guardians.find(g => g.id === gid)?.name || (gid === 'guardian-2' ? 'Guardian 2' : 'Guardian 1');
          state.access.guardians = state.access.guardians.filter(g => g.id !== gid).concat({ id: gid, name: gName });
          saveState();
          appendLog('profile', payload.newPin ? `Updated Guardian PIN for ${gName}` : 'Updated Family Controls policy');
          if (created) {
            menuLease = { lease: 'demo-lease-' + (++permitSeq), expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(), gates: { admin: true } };
            return jsonResponse({ saved: true, configured: true, created: true, ...menuLease });
          }
          return jsonResponse({ saved: true, configured: true, created });
        }
        if (method === 'DELETE') {
          const denied = guardActions(['admin'], headers);
          if (denied && denied.status !== 204) return denied;
          const gid = params.get('guardianID');
          if (gid) {
            const last = state.access.guardians.length <= 1;
            if (last && params.get('disableProfiles') !== '1') {
              return textResponse('Confirm last Guardian removal.', 409);
            }
            const role = params.get('role') || 'adult';
            const del = params.get('deleteProfile') === '1';
            state.access.guardians = state.access.guardians.filter(g => g.id !== gid);
            delete state.access.guardianPins[gid];
            if (last) {
              state.access.configured = false;
              state.profiles.enabled = false;
              state.profiles.activeId = null;
              state.access.policy = { rules: {}, remember: { enabled: true, minutes: 5 } };
            }
            state.profiles.profiles = state.profiles.profiles.flatMap(p => {
              if (!(p.usesGuardianPIN && (p.guardianID || 'guardian-1') === gid)) return [p];
              if (del) return [];
              return [{
                ...p,
                usesGuardianPIN: false,
                guardianID: '',
                roles: [role],
                pinRequired: false,
                hasSavedPIN: false,
                avatar: p.avatar === 'builtin:ember-knight' ? 'builtin:moonlit-knight' : p.avatar
              }];
            });
            saveState();
            return jsonResponse({ saved: true, profilesDisabled: last });
          }
          state.access.configured = false;
          state.access.guardians = [];
          state.access.guardianPins = {};
          state.access.policy = { rules: {}, remember: { enabled: true, minutes: 5 } };
          saveState();
          return jsonResponse({ saved: true });
        }
      }

      /* --- Family Profiles --- */
      if (pathname === '/api/profiles/catalog') {
        return jsonResponse(state.games.map(g => ({ id: g.id, name: g.name, library: g.libraryID })));
      }

      if (pathname === '/api/profiles/logout' && method === 'POST') {
        const prev = getActiveProfile();
        state.profiles.activeId = null;
        state.profiles.activeSessionPIN = false;
        menuLease = null;
        permits = {};
        saveState();
        if (prev) appendLog('profile', `Signed out of profile ${prev.nickname}`);
        return new Response(null, { status: 204 });
      }

      if (pathname === '/api/profiles/login' && method === 'POST') {
        const payload = JSON.parse(await readBodyAsText(body) || '{}');
        const profile = state.profiles.profiles.find(p => p.id === payload.id);
        if (!profile) return jsonResponse({ message: 'Profile not found.' }, 404);
        const needsPin = profile.usesGuardianPIN || profile.pinRequired !== false;
        let pinAuthed = false;
        if (needsPin) {
          const expected = profile.usesGuardianPIN
            ? state.access.guardianPins[profile.guardianID || 'guardian-1']
            : state.profiles.profilePins[profile.id];
          if (!payload.pin || payload.pin !== expected) {
            const hint = profile.usesGuardianPIN ? ` (Demo PIN is ${DEFAULT_DEMO_PIN}.)` : '';
            return jsonResponse({ message: `That PIN did not match.${hint}` }, 401);
          }
          pinAuthed = true;
        }
        state.profiles.activeId = profile.id;
        state.profiles.activeSessionPIN = pinAuthed;
        const showTour = Boolean(profile.tourPending);
        if (profile.tourPending) profile.tourPending = false;
        saveState();
        appendLog('profile', `Signed in as ${profile.nickname}`);
        return jsonResponse({
          profile: sanitizeProfile(profile),
          showTour,
          changeRequired: Boolean(profile.forcePINChange)
        });
      }

      if (pathname === '/api/profiles/self/open' && method === 'POST') {
        const active = getActiveProfile();
        if (!active) return textResponse('Sign in to your profile before editing it.', 401);
        return jsonResponse({
          profile: sanitizeProfile(active),
          pinConfigured: Boolean(active.usesGuardianPIN || active.pinRequired !== false),
          themeAllowed: actionMode('theme') !== 'disable'
        });
      }

      if (pathname === '/api/profiles/self') {
        const active = getActiveProfile();
        if (!active) return textResponse('Sign in to your profile before opening personal preferences.', 401);
        const pinConfigured = Boolean(active.usesGuardianPIN || active.pinRequired !== false);
        const themeAllowed = actionMode('theme') !== 'disable';
        if (method === 'GET') {
          return jsonResponse({ profile: sanitizeProfile(active), changeOnly: false, pinConfigured, themeAllowed });
        }
        if (method === 'PUT') {
          const payload = JSON.parse(await readBodyAsText(body) || '{}');
          if (payload.newPIN) {
            if (!pinConfigured) return textResponse('This profile does not have a PIN configured.', 400);
            const expected = active.usesGuardianPIN
              ? state.access.guardianPins[active.guardianID || 'guardian-1']
              : state.profiles.profilePins[active.id];
            if (payload.currentPIN !== expected) return textResponse('Current PIN did not match.', 401);
            if (!/^\d{4}$/.test(payload.newPIN) || payload.newPIN !== payload.confirmPIN) {
              return textResponse('Enter the same 4-digit PIN twice.', 400);
            }
            if (active.usesGuardianPIN) state.access.guardianPins[active.guardianID || 'guardian-1'] = payload.newPIN;
            else state.profiles.profilePins[active.id] = payload.newPIN;
          }
          const nextName = (payload.nickname !== undefined ? String(payload.nickname) : active.nickname).trim();
          if (!nextName) return textResponse('Choose a nickname.', 400);
          active.nickname = nextName;
          if (payload.clearAvatar) active.avatar = '';
          else if (payload.avatar !== undefined) active.avatar = payload.avatar;
          if (payload.preferences && typeof payload.preferences === 'object') {
            active.preferences = { ...(active.preferences || {}), ...payload.preferences };
          }
          if (active.usesGuardianPIN) {
            const g = state.access.guardians.find(item => item.id === (active.guardianID || 'guardian-1'));
            if (g) g.name = active.nickname;
          }
          const reSignInRequired = Boolean(payload.newPIN);
          if (reSignInRequired) {
            active.forcePINChange = false;
            state.profiles.activeId = null;
            state.profiles.activeSessionPIN = false;
          }
          saveState();
          appendLog('profile', `Updated personal profile for ${active.nickname}`);
          return jsonResponse({ saved: true, profile: sanitizeProfile(active), changeOnly: false, reSignInRequired });
        }
      }

      if (pathname === '/api/profiles') {
        if (method === 'GET') {
          return jsonResponse(buildProfilesPayload(params.get('manage') === '1'));
        }
        if (method === 'POST') {
          const payload = JSON.parse(await readBodyAsText(body) || '{}');
          const op = payload.operation;
          if (op !== 'createGuardianProfile' || state.access.configured) {
            const denied = guardActions(['admin'], headers);
            if (denied && denied.status !== 204) return denied;
          }

          if (op === 'configure') {
            const nextEnabled = Boolean(payload.enabled);
            const wasEnabled = Boolean(state.profiles.enabled);
            let authGuardianId = '';
            if (nextEnabled !== wasEnabled) {
              const fresh = guardActions(['admin'], headers, { requireFresh: true });
              if (fresh && fresh.status !== 204) return fresh;
              authGuardianId = fresh?.headers?.get('X-Demo-Guardian') || state.access.guardians[0]?.id || 'guardian-1';
            }
            state.profiles.enabled = nextEnabled;
            if (!nextEnabled) {
              state.profiles.activeId = null;
              state.profiles.activeSessionPIN = false;
              state.access.grants = {};
              permits = {};
              menuLease = null;
              saveState();
              appendLog('profile', 'Disabled Family Profiles');
              return jsonResponse({ saved: true, enabled: false });
            }
            const linked = state.profiles.profiles.find(p => p.usesGuardianPIN && (p.guardianID || 'guardian-1') === authGuardianId);
            if (linked) {
              state.profiles.activeId = linked.id;
              state.profiles.activeSessionPIN = true;
            }
            menuLease = {
              lease: 'demo-lease-' + (++permitSeq),
              expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
              gates: { admin: true }
            };
            saveState();
            appendLog('profile', 'Enabled Family Profiles');
            return jsonResponse({
              saved: true,
              enabled: true,
              guardianID: authGuardianId,
              ...(linked ? { profile: sanitizeProfile(linked) } : {}),
              ...menuLease
            });
          }

          if (op === 'profile' || op === 'linkGuardian' || op === 'unlinkGuardian') {
            const incoming = payload.profile || {};
            const id = incoming.id || ('profile-' + Math.random().toString(36).slice(2, 8));
            const existing = state.profiles.profiles.find(p => p.id === id);
            const nickname = String(incoming.nickname || existing?.nickname || '').trim();
            if (!nickname) return textResponse('Choose a nickname.', 400);
            const next = {
              ...(existing || {}),
              ...incoming,
              id,
              nickname,
              avatar: payload.clearAvatar ? '' : (incoming.avatar !== undefined ? incoming.avatar : (existing?.avatar || '')),
              favorites: existing?.favorites || incoming.favorites || {},
              preferences: { ...(existing?.preferences || {}), ...(incoming.preferences || {}) }
            };
            if (next.usesGuardianPIN) {
              next.roles = ['administrator'];
              next.pinRequired = true;
              next.hasSavedPIN = true;
              next.allLibraries = true;
              next.allGames = true;
              const slot = next.guardianID || 'guardian-1';
              next.guardianID = slot;
              const g = state.access.guardians.find(x => x.id === slot);
              if (g) g.name = next.nickname;
            } else {
              if (payload.pin && /^\d{4}$/.test(payload.pin)) {
                state.profiles.profilePins[id] = payload.pin;
                next.hasSavedPIN = true;
              } else if (next.pinRequired === false) {
                delete state.profiles.profilePins[id];
                next.hasSavedPIN = false;
              }
              if (op === 'unlinkGuardian' && next.avatar === 'builtin:ember-knight') {
                next.avatar = 'builtin:moonlit-knight';
              }
            }
            state.profiles.profiles = state.profiles.profiles.filter(p => p.id !== id).concat(next);
            saveState();
            appendLog('profile', `Saved profile ${next.nickname}`);
            return jsonResponse({ saved: true, profile: sanitizeProfile(next) });
          }

          if (op === 'createGuardianProfile' || op === 'promoteGuardianProfile') {
            if (!/^\d{4}$/.test(payload.pin || '') || payload.pin !== payload.confirmPIN) {
              return textResponse('Enter the same 4-digit PIN twice.', 400);
            }
            if (state.access.guardians.length >= 2) {
              return textResponse('GameShelf supports up to two Guardians. Remove an existing Guardian first.', 409);
            }
            const slot = payload.profile?.guardianID || (!state.access.guardians.some(g => g.id === 'guardian-1') ? 'guardian-1' : 'guardian-2');
            const created = !state.access.configured;
            const existing = op === 'promoteGuardianProfile'
              ? state.profiles.profiles.find(p => p.id === payload.profile?.id)
              : null;
            if (op === 'promoteGuardianProfile' && !existing) {
              return textResponse('Choose an existing profile to promote.', 404);
            }
            const nickname = String(payload.profile?.nickname || existing?.nickname || '').trim();
            if (!nickname) return textResponse('Choose a nickname.', 400);
            const item = {
              ...(existing || {}),
              ...(payload.profile || {}),
              id: existing?.id || ('guardian-' + Math.random().toString(36).slice(2, 8)),
              nickname,
              avatar: payload.clearAvatar ? '' : (payload.profile?.avatar || existing?.avatar || 'builtin:ember-knight'),
              usesGuardianPIN: true,
              guardianID: slot,
              pinRequired: true,
              hasSavedPIN: true,
              roles: ['administrator'],
              allLibraries: true,
              libraries: [],
              allGames: true,
              games: [],
              preferences: { ...(existing?.preferences || {}), ...(payload.profile?.preferences || {}) },
              favorites: existing?.favorites || {}
            };
            state.access.configured = true;
            state.access.guardianPins[slot] = payload.pin;
            state.access.guardians = state.access.guardians.filter(g => g.id !== slot).concat({ id: slot, name: nickname });
            if (payload.enabled) state.profiles.enabled = true;
            state.profiles.profiles = state.profiles.profiles.filter(p => p.id !== item.id).concat(item);
            menuLease = {
              lease: 'demo-lease-' + (++permitSeq),
              expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
              gates: { admin: true }
            };
            saveState();
            appendLog('profile', `Created Guardian profile ${nickname} (${slot})`);
            return jsonResponse({
              saved: true,
              configured: true,
              created,
              enabled: state.profiles.enabled,
              guardianID: slot,
              profile: sanitizeProfile(item),
              ...menuLease
            });
          }

          if (op === 'deleteProfile') {
            const id = payload.profile?.id;
            state.profiles.profiles = state.profiles.profiles.filter(p => p.id !== id);
            delete state.profiles.profilePins[id];
            if (state.profiles.activeId === id) {
              state.profiles.activeId = null;
              state.profiles.activeSessionPIN = false;
            }
            saveState();
            return jsonResponse({ saved: true });
          }

          if (op === 'role') {
            const role = payload.role || {};
            const id = role.id || ('role-' + Math.random().toString(36).slice(2, 8));
            const rules = clone(role.rules || {});
            enforceGuardianManagedDemoRules(id, rules);
            state.profiles.roles[id] = {
              id,
              name: String(role.name || 'Custom Role').trim(),
              color: role.color || '',
              template: role.template || '',
              rules
            };
            saveState();
            appendLog('profile', `Saved role ${state.profiles.roles[id].name}`);
            return jsonResponse({ saved: true, role: state.profiles.roles[id] });
          }

          if (op === 'deleteRole') {
            const id = payload.role?.id;
            if (id && !['administrator', 'adult', 'child'].includes(id)) {
              delete state.profiles.roles[id];
              saveState();
            }
            return jsonResponse({ saved: true });
          }

          if (op === 'resetRole') {
            const id = payload.role?.id;
            if (id && state.profiles.roleDefaults[id]) {
              state.profiles.roles[id] = clone(state.profiles.roleDefaults[id]);
              saveState();
            }
            return jsonResponse({ saved: true });
          }

          return jsonResponse({ saved: true });
        }
      }

      return jsonResponse({ message: `Unknown demo endpoint: ${pathname}` }, 404);
    }

    return {
      fetch: handleRequest,
      getState: () => state,
      resetState,
      getCoverDataUrl,
      getStaticCoverUrl,
      isGameVisibleToActiveProfile,
      assetUrl,
      getActiveProfile
    };
  }

  /* =============================
     Browser Runtime Installation
     ============================= */
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const originalFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
    const demo = createDemoBackend({
      storage: window.localStorage,
      baseHref: document.currentScript?.src || window.location.href,
      assets: document.currentScript?.dataset.assets?.split(' '),
      passthrough: originalFetch
    });

    // Avoid first-visit reload loop in profiles.js / setup.js by aligning session profile context
    // when a brand-new tab opens into the pre-configured active demo profile.
    try {
      const active = demo.getActiveProfile();
      if (active && window.sessionStorage.getItem('gameshelf:profile-context') === null) {
        window.sessionStorage.setItem('gameshelf:profile-context', active.id);
        window.localStorage.setItem('gameshelf:active-profile', active.id);
        for (const [k, v] of Object.entries(active.preferences || {})) {
          if (window.localStorage.getItem('gameshelf:' + k) === null) {
            window.localStorage.setItem('gameshelf:' + k, String(v));
          }
        }
      }
    } catch { /* ignore storage restrictions */ }

    // Install fetch transport BEFORE web/http.js initializes GameShelfHTTP.
    window.fetch = (input, init) => demo.fetch(input, init);

    // Rewrite <img src="/covers/..."> and <img src="/api/cover-source/..."> to either
    // visitor-edited cover data URLs or bundled static SVG covers.
    function resolveDemoImageUrl(value) {
      if (typeof value !== 'string') return value;
      const trimmed = value.trim();
      let match = /^\/covers\/([^?#]+)/.exec(trimmed);
      if (match) {
        const id = decodeURIComponent(match[1]);
        if (!demo.isGameVisibleToActiveProfile(id)) return demo.assetUrl('/placeholder.png');
        return demo.getCoverDataUrl(id) || demo.getStaticCoverUrl(id);
      }
      match = /^\/api\/cover-source\/([^?#]+)/.exec(trimmed);
      if (match) {
        const id = decodeURIComponent(match[1]);
        return demo.isGameVisibleToActiveProfile(id) ? demo.getStaticCoverUrl(id) : demo.assetUrl('/placeholder.png');
      }
      return demo.assetUrl(trimmed.split(/[?#]/)[0]) || value;
    }

    const srcDescriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (srcDescriptor?.set) {
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        enumerable: true,
        get() { return srcDescriptor.get.call(this); },
        set(value) { return srcDescriptor.set.call(this, resolveDemoImageUrl(value)); }
      });
    }
    const origSetAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (this instanceof HTMLImageElement && String(name).toLowerCase() === 'src') {
        return origSetAttribute.call(this, name, resolveDemoImageUrl(value));
      }
      return origSetAttribute.call(this, name, value);
    };

    // Intercept anchor downloads (/download/*, /download-playlist, /download-cart, /api/game-file/*, /download-file/*)
    // in bubble phase (after access.js capture-phase PIN check and offline check) to serve local Blobs.
    document.addEventListener('click', event => {
      if (event.defaultPrevented) return;
      const link = event.target?.closest?.('a[href]');
      if (!link || link.dataset.demoSynthetic === 'true') return;
      const href = link.getAttribute('href') || '';
      if (!/^\/(download\/|download-file\/|download-playlist|download-cart|api\/game-file\/)/.test(href)) return;
      event.preventDefault();
      (async () => {
        try {
          const response = await window.fetch(href, { cache: 'no-store' });
          if (!response.ok) return;
          const blob = await response.blob();
          const disp = response.headers.get('Content-Disposition') || '';
          const match = /filename="([^"]+)"/i.exec(disp);
          const filename = link.getAttribute('download') || (match ? match[1] : 'gameshelf-demo.zip');
          const url = URL.createObjectURL(blob);
          const synthetic = document.createElement('a');
          synthetic.href = url;
          synthetic.download = filename;
          synthetic.dataset.demoSynthetic = 'true';
          synthetic.style.display = 'none';
          document.body.appendChild(synthetic);
          synthetic.click();
          synthetic.remove();
          setTimeout(() => URL.revokeObjectURL(url), 60000);
        } catch { /* ignore cancelled downloads */ }
      })();
    });

    function resetDemoSandbox() {
      try {
        for (const storage of [window.localStorage, window.sessionStorage]) {
          for (const key of Object.keys(storage)) {
            if (key.startsWith('gameshelf:') || key.startsWith('gameshelf-demo:')) {
              storage.removeItem(key);
            }
          }
        }
      } catch { /* ignore storage errors */ }
      demo.resetState();
      window.location.reload();
    }

    // Sleek, theme-aware, collapsible Live Demo Sandbox pill (bottom-left, never blocks header/dialogs/scroll-to-top).
    function mountDemoPill() {
      if (document.getElementById('gs-demo-pill')) return;
      const style = document.createElement('style');
      style.id = 'gs-demo-pill-style';
      style.textContent = [
        '.gs-demo-pill{position:fixed;left:14px;bottom:14px;z-index:25;display:inline-flex;align-items:center;gap:8px;max-width:calc(100vw - 74px);padding:6px 10px 6px 11px;border-radius:999px;border:1px solid var(--border-subtle,#24324a);background:color-mix(in srgb,var(--bg-elevated,#0b121f) 92%,transparent);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);color:var(--text,#f5f7ff);font-family:var(--font-sans,system-ui,sans-serif);font-size:12px;line-height:1.3;box-shadow:var(--shadow-soft,0 10px 30px rgba(0,0,0,.45));transition:opacity .16s ease,transform .16s ease;}',
        '.gs-demo-pill[data-collapsed="true"]{padding:6px 11px;cursor:pointer;}',
        '.gs-demo-pill[data-collapsed="true"] .gs-demo-expanded-only{display:none;}',
        '.gs-demo-pill[data-collapsed="false"] .gs-demo-collapsed-only{display:none;}',
        '.gs-demo-dot{width:8px;height:8px;border-radius:50%;background:var(--accent,#f9b234);box-shadow:0 0 0 3px var(--accent-soft,rgba(249,178,52,.2));flex:none;}',
        '.gs-demo-label{font-weight:700;letter-spacing:.01em;white-space:nowrap;}',
        '.gs-demo-sep{color:var(--text-muted,#9ca7c7);opacity:.65;user-select:none;}',
        '.gs-demo-pin{color:var(--text-muted,#9ca7c7);white-space:nowrap;}',
        '.gs-demo-pin code{color:var(--accent,#f9b234);font-weight:700;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;}',
        '.gs-demo-btn{appearance:none;border:1px solid var(--border-subtle,#24324a);background:var(--input-background,rgba(255,255,255,.06));color:var(--text,#f5f7ff);border-radius:999px;padding:3px 9px;font:600 12px/1.25 var(--font-sans,system-ui,sans-serif);cursor:pointer;white-space:nowrap;transition:border-color .15s ease,color .15s ease,background .15s ease;}',
        '.gs-demo-btn:hover,.gs-demo-btn:focus-visible{border-color:var(--accent,#f9b234);color:var(--accent,#f9b234);outline:2px solid var(--accent,#f9b234);outline-offset:1px;}',
        '.gs-demo-toggle{appearance:none;border:0;background:transparent;color:var(--text-muted,#9ca7c7);width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;font-size:14px;line-height:1;cursor:pointer;flex:none;}',
        '.gs-demo-toggle:hover,.gs-demo-toggle:focus-visible{color:var(--accent,#f9b234);outline:2px solid var(--accent,#f9b234);outline-offset:1px;}',
        '@media (max-width:680px){.gs-demo-pill{left:10px;bottom:10px;max-width:calc(100vw - 68px);flex-wrap:wrap;row-gap:4px;border-radius:16px;padding:7px 10px;}.gs-demo-pill[data-collapsed="true"]{border-radius:999px;}}',
        '@media (prefers-reduced-motion:reduce){.gs-demo-pill,.gs-demo-btn{transition:none;}}'
      ].join('');
      document.head.appendChild(style);

      let collapsed = false;
      try { collapsed = window.localStorage.getItem(BANNER_STATE_KEY) === 'collapsed'; } catch { /* ignore */ }

      const pill = document.createElement('aside');
      pill.id = 'gs-demo-pill';
      pill.className = 'gs-demo-pill';
      pill.setAttribute('aria-label', 'Live Demo Sandbox');
      pill.dataset.collapsed = String(collapsed);

      const dot = document.createElement('span');
      dot.className = 'gs-demo-dot';
      dot.setAttribute('aria-hidden', 'true');

      const collapsedBtn = document.createElement('button');
      collapsedBtn.type = 'button';
      collapsedBtn.className = 'gs-demo-btn gs-demo-collapsed-only';
      collapsedBtn.style.border = '0';
      collapsedBtn.style.background = 'transparent';
      collapsedBtn.style.padding = '0';
      collapsedBtn.textContent = `Demo · PIN ${DEFAULT_DEMO_PIN}`;
      collapsedBtn.setAttribute('aria-label', `Expand Live Demo Sandbox controls (Guardian PIN ${DEFAULT_DEMO_PIN})`);

      const label = document.createElement('span');
      label.className = 'gs-demo-label gs-demo-expanded-only';
      label.textContent = 'Live Demo Sandbox';

      const sep1 = document.createElement('span');
      sep1.className = 'gs-demo-sep gs-demo-expanded-only';
      sep1.setAttribute('aria-hidden', 'true');
      sep1.textContent = '·';

      const pin = document.createElement('span');
      pin.className = 'gs-demo-pin gs-demo-expanded-only';
      pin.innerHTML = `PIN: <code>${DEFAULT_DEMO_PIN}</code>`;

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.id = 'gs-demo-reset';
      resetBtn.className = 'gs-demo-btn gs-demo-expanded-only';
      resetBtn.textContent = 'Reset Demo';
      resetBtn.setAttribute('aria-label', 'Reset demo data to defaults');

      const collapseBtn = document.createElement('button');
      collapseBtn.type = 'button';
      collapseBtn.id = 'gs-demo-collapse';
      collapseBtn.className = 'gs-demo-toggle gs-demo-expanded-only';
      collapseBtn.textContent = '–';
      collapseBtn.setAttribute('aria-label', 'Minimize demo banner');
      collapseBtn.title = 'Minimize';

      function setCollapsed(next) {
        collapsed = Boolean(next);
        pill.dataset.collapsed = String(collapsed);
        try { window.localStorage.setItem(BANNER_STATE_KEY, collapsed ? 'collapsed' : 'expanded'); } catch { /* ignore */ }
      }

      collapseBtn.addEventListener('click', event => { event.stopPropagation(); setCollapsed(true); });
      collapsedBtn.addEventListener('click', event => { event.stopPropagation(); setCollapsed(false); });
      pill.addEventListener('click', () => { if (collapsed) setCollapsed(false); });
      resetBtn.addEventListener('click', event => {
        event.stopPropagation();
        resetDemoSandbox();
      });

      pill.append(dot, collapsedBtn, label, sep1, pin, resetBtn, collapseBtn);
      document.body.appendChild(pill);
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mountDemoPill);
    } else {
      mountDemoPill();
    }

    window.GameShelfDemo = {
      reset: resetDemoSandbox,
      defaultPin: DEFAULT_DEMO_PIN,
      getState: demo.getState,
      buildZip
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      createDemoBackend,
      buildZip,
      parseZipEntries,
      DEFAULT_DEMO_PIN,
      ACCESS_ACTIONS,
      ACCESS_GROUPS,
      ACCESS_LEVELS
    };
  }
})();
