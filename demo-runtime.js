/* GameShelf Static Live Demo Runtime
 * Zero-backend in-browser GameShelf API sandbox stored per-visitor in localStorage.
 * Loaded before /http.js so GameShelfHTTP wraps this mock transport seamlessly.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'gameshelf-demo:state:v2';
  const BANNER_STATE_KEY = 'gameshelf-demo:banner:v1';
  const TOUR_STATE_KEY = 'gameshelf-demo:tour-offered:v1';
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
        settings: { mode: 'disable', hidden: true },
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
     Default Seed Catalog (matches scripts/demo/catalog.json)
     ============================= */
  function createSeedGames(nowMs) {
    const fromGlobal = Array.isArray(globalThis.__GAMESHELF_DEMO_GAMES__) ? globalThis.__GAMESHELF_DEMO_GAMES__ : null;
    const raw = fromGlobal || [
      {"id": "star-wars-knights-of-the-old-republic", "name": "Star Wars: Knights of the Old Republic", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Knights of the Old Republic", "sizeBytes": 3865952870, "daysAgo": 140, "favorite": true, "kidFriendly": false, "files": [["StarWarsKnightsoftheOldRepub.iso", 2628472811], ["Data/assets.pak", 1236928383], ["Manual/Manual.pdf", 482304], ["cover.webp", 63870], ["README.txt", 5502]]},
      {"id": "star-wars-jedi-survivor", "name": "Star Wars Jedi: Survivor", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Star Wars Jedi Survivor", "sizeBytes": 142163417498, "daysAgo": 3, "favorite": true, "kidFriendly": false, "files": [["StarWarsJediSurvivor.exe", 268435456], ["Data/world.pak", 87974851249], ["Data/audio.pak", 53920070121], ["cover.webp", 55688], ["README.txt", 4984]]},
      {"id": "star-wars-rogue-squadron-ii-rogue-leader", "name": "Star Wars Rogue Squadron II: Rogue Leader", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Rogue Squadron II Rogue Leader", "sizeBytes": 1503720858, "daysAgo": 210, "favorite": false, "kidFriendly": true, "files": [["StarWarsRogueSquadronIIRogue.iso", 1022135929], ["Data/assets.pak", 481005144], ["Manual/Manual.pdf", 482304], ["cover.webp", 91868], ["README.txt", 5613]]},
      {"id": "star-wars-jedi-knight-ii-jedi-outcast", "name": "Star Wars Jedi Knight II: Jedi Outcast", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Jedi Knight II Jedi Outcast", "sizeBytes": 966849946, "daysAgo": 225, "favorite": false, "kidFriendly": false, "files": [["StarWarsJediKnightIIJediOutc.iso", 657106627], ["Data/assets.pak", 309226649], ["Manual/Manual.pdf", 482304], ["cover.webp", 28864], ["README.txt", 5502]]},
      {"id": "star-wars-knights-of-the-old-republic-ii", "name": "Star Wars: Knights of the Old Republic II: The Sith Lords", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Knights of the Old Republic II The Sith Lords", "sizeBytes": 4402823782, "daysAgo": 152, "favorite": false, "kidFriendly": false, "files": [["StarWarsKnightsoftheOldRepub.iso", 2993553014], ["Data/assets.pak", 1408730831], ["Manual/Manual.pdf", 482304], ["cover.webp", 53476], ["README.txt", 4157]]},
      {"id": "star-wars-jedi-knight-dark-forces-ii", "name": "Star Wars Jedi Knight: Dark Forces II", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Jedi Knight Dark Forces II", "sizeBytes": 859475763, "daysAgo": 290, "favorite": false, "kidFriendly": false, "files": [["StarWarsJediKnightDarkForces.iso", 584069976], ["Data/assets.pak", 274856460], ["Manual/Manual.pdf", 482304], ["cover.webp", 61558], ["README.txt", 5465]]},
      {"id": "star-wars-the-old-republic", "name": "Star Wars: The Old Republic", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Star Wars The Old Republic", "sizeBytes": 58841051955, "daysAgo": 65, "favorite": false, "kidFriendly": false, "files": [["StarWarsTheOldRepublic.exe", 268435456], ["Data/world.pak", 36314967198], ["Data/audio.pak", 22257560542], ["cover.webp", 83664], ["README.txt", 5095]]},
      {"id": "star-wars-battlefront-ii-2005", "name": "Star Wars Battlefront II (2005)", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Battlefront II (2005)", "sizeBytes": 4832320512, "daysAgo": 118, "favorite": false, "kidFriendly": false, "files": [["StarWarsBattlefrontII2005.iso", 3285577846], ["Data/assets.pak", 1546154281], ["Manual/Manual.pdf", 482304], ["cover.webp", 100838], ["README.txt", 5243]]},
      {"id": "lego-star-wars-the-skywalker-saga", "name": "LEGO Star Wars: The Skywalker Saga", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/LEGO Star Wars The Skywalker Saga", "sizeBytes": 41016937677, "daysAgo": 6, "favorite": false, "kidFriendly": true, "files": [["LEGOStarWarsTheSkywalkerSaga.exe", 268435456], ["Data/world.pak", 25263992076], ["Data/audio.pak", 15484382241], ["cover.webp", 122550], ["README.txt", 5354]]},
      {"id": "star-wars-rogue-squadron", "name": "Star Wars: Rogue Squadron", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Rogue Squadron", "sizeBytes": 644727398, "daysAgo": 260, "favorite": false, "kidFriendly": true, "files": [["StarWarsRogueSquadron.iso", 438056253], ["Data/assets.pak", 206144120], ["Manual/Manual.pdf", 482304], ["cover.webp", 39700], ["README.txt", 5021]]},
      {"id": "star-wars-jedi-fallen-order", "name": "Star Wars Jedi: Fallen Order", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Star Wars Jedi Fallen Order", "sizeBytes": 56478819942, "daysAgo": 48, "favorite": false, "kidFriendly": false, "files": [["StarWarsJediFallenOrder.exe", 268435456], ["Data/world.pak", 34850372672], ["Data/audio.pak", 21359905832], ["cover.webp", 100850], ["README.txt", 5132]]},
      {"id": "star-wars-republic-commando", "name": "Star Wars: Republic Commando", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Republic Commando", "sizeBytes": 2470088499, "daysAgo": 184, "favorite": false, "kidFriendly": false, "files": [["StarWarsRepublicCommando.iso", 1679290308], ["Data/assets.pak", 790254263], ["Manual/Manual.pdf", 482304], ["cover.webp", 56492], ["README.txt", 5132]]},
      {"id": "star-wars-battlefront-ii-2017", "name": "Star Wars Battlefront II (2017)", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Star Wars Battlefront II (2017)", "sizeBytes": 95992519066, "daysAgo": 72, "favorite": false, "kidFriendly": false, "files": [["StarWarsBattlefrontII2017.exe", 268435456], ["Data/world.pak", 59348867376], ["Data/audio.pak", 36375112263], ["cover.webp", 98728], ["README.txt", 5243]]},
      {"id": "star-wars-jedi-knight-jedi-academy", "name": "Star Wars Jedi Knight: Jedi Academy", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Jedi Knight Jedi Academy", "sizeBytes": 1396346675, "daysAgo": 198, "favorite": false, "kidFriendly": false, "files": [["StarWarsJediKnightJediAcadem.iso", 949089994], ["Data/assets.pak", 446630586], ["Manual/Manual.pdf", 482304], ["cover.webp", 138400], ["README.txt", 5391]]},
      {"id": "star-wars-squadrons", "name": "Star Wars: Squadrons", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Star Wars Squadrons", "sizeBytes": 36185099469, "daysAgo": 54, "favorite": false, "kidFriendly": true, "files": [["StarWarsSquadrons.exe", 268435456], ["Data/world.pak", 22268270512], ["Data/audio.pak", 13648294831], ["cover.webp", 93834], ["README.txt", 4836]]},
      {"id": "star-wars-empire-at-war", "name": "Star Wars: Empire at War", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Empire at War", "sizeBytes": 5583939789, "daysAgo": 165, "favorite": false, "kidFriendly": false, "files": [["StarWarsEmpireatWar.iso", 3796666950], ["Data/assets.pak", 1786666801], ["Manual/Manual.pdf", 482304], ["cover.webp", 118750], ["README.txt", 4984]]},
      {"id": "lego-star-wars-ii-the-original-trilogy", "name": "LEGO Star Wars II: The Original Trilogy", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/LEGO Star Wars II The Original Trilogy", "sizeBytes": 2899585229, "daysAgo": 232, "favorite": false, "kidFriendly": true, "files": [["LEGOStarWarsIITheOriginalTri.iso", 1971334934], ["Data/assets.pak", 927687028], ["Manual/Manual.pdf", 482304], ["cover.webp", 75424], ["README.txt", 5539]]},
      {"id": "star-wars-the-force-unleashed", "name": "Star Wars: The Force Unleashed", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars The Force Unleashed", "sizeBytes": 26307156992, "daysAgo": 174, "favorite": false, "kidFriendly": false, "files": [["StarWarsTheForceUnleashed.iso", 17888481429], ["Data/assets.pak", 8418108909], ["Manual/Manual.pdf", 482304], ["cover.webp", 79144], ["README.txt", 5206]]},
      {"id": "star-wars-outlaws", "name": "Star Wars Outlaws", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Star Wars Outlaws", "sizeBytes": 69685844378, "daysAgo": 2, "favorite": false, "kidFriendly": false, "files": [["StarWarsOutlaws.exe", 268435456], ["Data/world.pak", 43038713373], ["Data/audio.pak", 26378566262], ["cover.webp", 124562], ["README.txt", 4725]]},
      {"id": "star-wars-battlefront-2004", "name": "Star Wars: Battlefront (2004)", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Star Wars Battlefront (2004)", "sizeBytes": 3114333594, "daysAgo": 248, "favorite": false, "kidFriendly": false, "files": [["StarWarsBattlefront2004.iso", 2117352624], ["Data/assets.pak", 996401235], ["Manual/Manual.pdf", 482304], ["cover.webp", 92262], ["README.txt", 5169]]},
      {"id": "disco-elysium-the-final-cut", "name": "Disco Elysium: The Final Cut", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Disco Elysium The Final Cut", "sizeBytes": 15891378995, "daysAgo": 37, "favorite": false, "kidFriendly": false, "files": [["DiscoElysiumTheFinalCut.exe", 268435456], ["Data/world.pak", 9686148703], ["Data/audio.pak", 5936671786], ["cover.webp", 117918], ["README.txt", 5132]]},
      {"id": "baldurs-gate-3", "name": "Baldur's Gate 3", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Baldur's Gate 3", "sizeBytes": 152041842278, "daysAgo": 1, "favorite": true, "kidFriendly": false, "files": [["BaldursGate3.exe", 268435456], ["Data/world.pak", 94099448462], ["Data/audio.pak", 57673855509], ["cover.webp", 98200], ["README.txt", 4651]]},
      {"id": "bioshock", "name": "BioShock", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/BioShock", "sizeBytes": 8375668531, "daysAgo": 190, "favorite": false, "kidFriendly": false, "files": [["BioShock.iso", 5695037839], ["Data/assets.pak", 2680017808], ["Manual/Manual.pdf", 482304], ["cover.webp", 126188], ["README.txt", 4392]]},
      {"id": "persona-5-royal", "name": "Persona 5 Royal", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Persona 5 Royal", "sizeBytes": 43486543872, "daysAgo": 29, "favorite": false, "kidFriendly": false, "files": [["Persona5Royal.exe", 268435456], ["Data/world.pak", 26795155453], ["Data/audio.pak", 16422837214], ["cover.webp", 111098], ["README.txt", 4651]]},
      {"id": "the-elder-scrolls-v-skyrim", "name": "The Elder Scrolls V: Skyrim", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/The Elder Scrolls V Skyrim", "sizeBytes": 15461882266, "daysAgo": 88, "favorite": false, "kidFriendly": false, "files": [["TheElderScrollsVSkyrim.exe", 268435456], ["Data/world.pak", 9419901562], ["Data/audio.pak", 5773488055], ["cover.webp", 52098], ["README.txt", 5095]]},
      {"id": "divinity-original-sin-ii", "name": "Divinity: Original Sin II", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Divinity Original Sin II", "sizeBytes": 62599148339, "daysAgo": 61, "favorite": false, "kidFriendly": false, "files": [["DivinityOriginalSinII.exe", 268435456], ["Data/world.pak", 38644980032], ["Data/audio.pak", 23685632924], ["cover.webp", 94906], ["README.txt", 5021]]},
      {"id": "the-witcher-3-wild-hunt", "name": "The Witcher 3: Wild Hunt", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/The Witcher 3 Wild Hunt", "sizeBytes": 60881161421, "daysAgo": 42, "favorite": true, "kidFriendly": false, "files": [["TheWitcher3WildHunt.exe", 268435456], ["Data/world.pak", 37579841357], ["Data/audio.pak", 23032805994], ["cover.webp", 73630], ["README.txt", 4984]]},
      {"id": "the-elder-scrolls-iv-oblivion", "name": "The Elder Scrolls IV: Oblivion", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/The Elder Scrolls IV Oblivion", "sizeBytes": 6013436518, "daysAgo": 204, "favorite": false, "kidFriendly": false, "files": [["TheElderScrollsIVOblivion.iso", 4088670837], ["Data/assets.pak", 1924080395], ["Manual/Manual.pdf", 482304], ["cover.webp", 197776], ["README.txt", 5206]]},
      {"id": "mass-effect-2", "name": "Mass Effect 2", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Mass Effect 2", "sizeBytes": 15247616205, "daysAgo": 134, "favorite": false, "kidFriendly": false, "files": [["MassEffect2.iso", 10368009603], ["Data/assets.pak", 4879063343], ["Manual/Manual.pdf", 482304], ["cover.webp", 56378], ["README.txt", 4577]]},
      {"id": "fallout-new-vegas", "name": "Fallout: New Vegas", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Fallout New Vegas", "sizeBytes": 10308403814, "daysAgo": 160, "favorite": false, "kidFriendly": false, "files": [["FalloutNewVegas.iso", 7009309132], ["Data/assets.pak", 3298498416], ["Manual/Manual.pdf", 482304], ["cover.webp", 109200], ["README.txt", 4762]]},
      {"id": "elden-ring", "name": "Elden Ring", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Elden Ring", "sizeBytes": 71081708749, "daysAgo": 11, "favorite": true, "kidFriendly": false, "files": [["EldenRing.exe", 268435456], ["Data/world.pak", 43904178969], ["Data/audio.pak", 26909012918], ["cover.webp", 76940], ["README.txt", 4466]]},
      {"id": "elden-ring-shadow-of-the-erdtree", "name": "Elden Ring: Shadow of the Erdtree", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Elden Ring Shadow of the Erdtree", "sizeBytes": 19864223744, "daysAgo": 4, "favorite": false, "kidFriendly": false, "files": [["EldenRingShadowoftheErdtree.exe", 268435456], ["Data/world.pak", 12149331814], ["Data/audio.pak", 7446364661], ["cover.webp", 86496], ["README.txt", 5317]]},
      {"id": "metaphor-refantazio", "name": "Metaphor: ReFantazio", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Metaphor ReFantazio", "sizeBytes": 92771293594, "daysAgo": 5, "favorite": false, "kidFriendly": false, "files": [["MetaphorReFantazio.exe", 268435456], ["Data/world.pak", 57351680961], ["Data/audio.pak", 35151030267], ["cover.webp", 142074], ["README.txt", 4836]]},
      {"id": "cyberpunk-2077", "name": "Cyberpunk 2077", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Cyberpunk 2077", "sizeBytes": 80315888435, "daysAgo": 22, "favorite": false, "kidFriendly": false, "files": [["Cyberpunk2077.exe", 268435456], ["Data/world.pak", 49629363754], ["Data/audio.pak", 30417997141], ["cover.webp", 87470], ["README.txt", 4614]]},
      {"id": "deus-ex-human-revolution", "name": "Deus Ex: Human Revolution", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Deus Ex Human Revolution", "sizeBytes": 18897856102, "daysAgo": 112, "favorite": false, "kidFriendly": false, "files": [["DeusExHumanRevolution.exe", 268435456], ["Data/world.pak", 11550196049], ["Data/audio.pak", 7079152418], ["cover.webp", 67158], ["README.txt", 5021]]},
      {"id": "grand-theft-auto-v", "name": "Grand Theft Auto V", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Grand Theft Auto V", "sizeBytes": 120581206835, "daysAgo": 94, "favorite": false, "kidFriendly": false, "files": [["GrandTheftAutoV.exe", 268435456], ["Data/world.pak", 74593844362], ["Data/audio.pak", 45718807835], ["cover.webp", 114420], ["README.txt", 4762]]},
      {"id": "red-dead-redemption-2", "name": "Red Dead Redemption 2", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Red Dead Redemption 2", "sizeBytes": 128312147968, "daysAgo": 19, "favorite": true, "kidFriendly": false, "files": [["RedDeadRedemption2.exe", 268435456], ["Data/world.pak", 79387038151], ["Data/audio.pak", 48656571770], ["cover.webp", 97718], ["README.txt", 4873]]},
      {"id": "god-of-war", "name": "God of War", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/God of War", "sizeBytes": 69471096013, "daysAgo": 33, "favorite": false, "kidFriendly": false, "files": [["GodofWar.exe", 268435456], ["Data/world.pak", 42905603712], ["Data/audio.pak", 26296982921], ["cover.webp", 69458], ["README.txt", 4466]]},
      {"id": "grand-theft-auto-iv", "name": "Grand Theft Auto IV", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Grand Theft Auto IV", "sizeBytes": 23408054067, "daysAgo": 178, "favorite": false, "kidFriendly": false, "files": [["GrandTheftAutoIV.iso", 15917112082], ["Data/assets.pak", 7490405686], ["Manual/Manual.pdf", 482304], ["cover.webp", 49196], ["README.txt", 4799]]},
      {"id": "sekiro-shadows-die-twice", "name": "Sekiro: Shadows Die Twice", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Sekiro Shadows Die Twice", "sizeBytes": 15998753178, "daysAgo": 51, "favorite": false, "kidFriendly": false, "files": [["SekiroShadowsDieTwice.exe", 268435456], ["Data/world.pak", 9752761609], ["Data/audio.pak", 5977499052], ["cover.webp", 52040], ["README.txt", 5021]]},
      {"id": "uncharted-4-a-thiefs-end", "name": "Uncharted 4: A Thief's End", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Uncharted 4 A Thief's End", "sizeBytes": 58196806861, "daysAgo": 68, "favorite": false, "kidFriendly": false, "files": [["Uncharted4AThiefsEnd.exe", 268435456], ["Data/world.pak", 35915531487], ["Data/audio.pak", 22012745106], ["cover.webp", 89754], ["README.txt", 5058]]},
      {"id": "the-last-of-us-part-i", "name": "The Last of Us Part I", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/The Last of Us Part I", "sizeBytes": 84718229914, "daysAgo": 25, "favorite": false, "kidFriendly": false, "files": [["TheLastofUsPartI.exe", 268435456], ["Data/world.pak", 52358836333], ["Data/audio.pak", 32090899688], ["cover.webp", 53564], ["README.txt", 4873]]},
      {"id": "batman-arkham-city", "name": "Batman: Arkham City", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Batman Arkham City", "sizeBytes": 20830591386, "daysAgo": 126, "favorite": false, "kidFriendly": false, "files": [["BatmanArkhamCity.exe", 268435456], ["Data/world.pak", 12748497896], ["Data/audio.pak", 7813595485], ["cover.webp", 57750], ["README.txt", 4799]]},
      {"id": "metal-gear-solid-v-the-phantom-pain", "name": "Metal Gear Solid V: The Phantom Pain", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Metal Gear Solid V The Phantom Pain", "sizeBytes": 31997506355, "daysAgo": 99, "favorite": false, "kidFriendly": false, "files": [["MetalGearSolidVThePhantomPai.exe", 268435456], ["Data/world.pak", 19671982869], ["Data/audio.pak", 12057021760], ["cover.webp", 60842], ["README.txt", 5428]]},
      {"id": "resident-evil-4", "name": "Resident Evil 4", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Resident Evil 4", "sizeBytes": 62706522522, "daysAgo": 16, "favorite": false, "kidFriendly": false, "files": [["ResidentEvil4.exe", 268435456], ["Data/world.pak", 38711576415], ["Data/audio.pak", 23726450062], ["cover.webp", 55938], ["README.txt", 4651]]},
      {"id": "outer-wilds", "name": "Outer Wilds", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Outer Wilds", "sizeBytes": 9019431322, "daysAgo": 27, "favorite": false, "kidFriendly": true, "files": [["OuterWilds.exe", 268435456], ["Data/world.pak", 5425579068], ["Data/audio.pak", 3325354913], ["cover.webp", 57382], ["README.txt", 4503]]},
      {"id": "subnautica", "name": "Subnautica", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Subnautica", "sizeBytes": 11381663334, "daysAgo": 45, "favorite": false, "kidFriendly": true, "files": [["Subnautica.exe", 268435456], ["Data/world.pak", 6890144904], ["Data/audio.pak", 4222992038], ["cover.webp", 86470], ["README.txt", 4466]]},
      {"id": "portal-2", "name": "Portal 2", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Portal 2", "sizeBytes": 12241139098, "daysAgo": 120, "favorite": true, "kidFriendly": true, "files": [["Portal2.iso", 8323604355], ["Data/assets.pak", 3916990285], ["Manual/Manual.pdf", 482304], ["cover.webp", 57762], ["README.txt", 4392]]},
      {"id": "half-life-alyx", "name": "Half-Life: Alyx", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Half-Life Alyx", "sizeBytes": 72262824755, "daysAgo": 39, "favorite": false, "kidFriendly": false, "files": [["HalfLifeAlyx.exe", 268435456], ["Data/world.pak", 44636489423], ["Data/audio.pak", 27357848357], ["cover.webp", 46868], ["README.txt", 4651]]},
      {"id": "doom", "name": "Doom", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Doom", "sizeBytes": 73229192397, "daysAgo": 82, "favorite": false, "kidFriendly": false, "files": [["Doom.exe", 268435456], ["Data/world.pak", 45235590164], ["Data/audio.pak", 27725039133], ["cover.webp", 123400], ["README.txt", 4244]]},
      {"id": "doom-eternal", "name": "Doom Eternal", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Doom Eternal", "sizeBytes": 90731184128, "daysAgo": 31, "favorite": false, "kidFriendly": false, "files": [["DoomEternal.exe", 268435456], ["Data/world.pak", 56086816249], ["Data/audio.pak", 34375790605], ["cover.webp", 137278], ["README.txt", 4540]]},
      {"id": "titanfall-2", "name": "Titanfall 2", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Titanfall 2", "sizeBytes": 67753109094, "daysAgo": 77, "favorite": false, "kidFriendly": false, "files": [["Titanfall2.exe", 268435456], ["Data/world.pak", 41840444816], ["Data/audio.pak", 25644143597], ["cover.webp", 80722], ["README.txt", 4503]]},
      {"id": "team-fortress-2", "name": "Team Fortress 2", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Team Fortress 2", "sizeBytes": 26521905357, "daysAgo": 146, "favorite": false, "kidFriendly": false, "files": [["TeamFortress2.iso", 18034508519], ["Data/assets.pak", 8486827539], ["Manual/Manual.pdf", 482304], ["cover.webp", 82344], ["README.txt", 4651]]},
      {"id": "counter-strike-2", "name": "Counter-Strike 2", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Counter-Strike 2", "sizeBytes": 41446434406, "daysAgo": 13, "favorite": false, "kidFriendly": false, "files": [["CounterStrike2.exe", 268435456], ["Data/world.pak", 25530328234], ["Data/audio.pak", 15647620532], ["cover.webp", 45496], ["README.txt", 4688]]},
      {"id": "left-4-dead-2", "name": "Left 4 Dead 2", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Left 4 Dead 2", "sizeBytes": 14818119475, "daysAgo": 168, "favorite": false, "kidFriendly": false, "files": [["Left4Dead2.iso", 10075923476], ["Data/assets.pak", 4741611048], ["Manual/Manual.pdf", 482304], ["cover.webp", 98070], ["README.txt", 4577]]},
      {"id": "company-of-heroes", "name": "Company of Heroes", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Company of Heroes", "sizeBytes": 9878907085, "daysAgo": 214, "favorite": false, "kidFriendly": false, "files": [["CompanyofHeroes.iso", 6717263280], ["Data/assets.pak", 3161065074], ["Manual/Manual.pdf", 482304], ["cover.webp", 91702], ["README.txt", 4725]]},
      {"id": "dwarf-fortress", "name": "Dwarf Fortress", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Dwarf Fortress", "sizeBytes": 536870912, "daysAgo": 20, "favorite": false, "kidFriendly": false, "files": [["DwarfFortress.exe", 21471738], ["Data/world.pak", 319499467], ["Data/audio.pak", 195822255], ["cover.webp", 72838], ["README.txt", 4614]]},
      {"id": "starcraft-ii-wings-of-liberty", "name": "StarCraft II: Wings of Liberty", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/StarCraft II Wings of Liberty", "sizeBytes": 30494750106, "daysAgo": 156, "favorite": false, "kidFriendly": false, "files": [["StarCraftIIWingsofLiberty.iso", 20736033132], ["Data/assets.pak", 9758133240], ["Manual/Manual.pdf", 482304], ["cover.webp", 96224], ["README.txt", 5206]]},
      {"id": "sid-meiers-civilization-v", "name": "Sid Meier's Civilization V", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Sid Meier's Civilization V", "sizeBytes": 8697791078, "daysAgo": 132, "favorite": false, "kidFriendly": false, "files": [["SidMeiersCivilizationV.iso", 5914074437], ["Data/assets.pak", 2783093853], ["Manual/Manual.pdf", 482304], ["cover.webp", 135426], ["README.txt", 5058]]},
      {"id": "xcom-2", "name": "XCOM 2", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/XCOM 2", "sizeBytes": 48533130445, "daysAgo": 85, "favorite": false, "kidFriendly": false, "files": [["XCOM2.exe", 268435456], ["Data/world.pak", 29924037441], ["Data/audio.pak", 18340539078], ["cover.webp", 114152], ["README.txt", 4318]]},
      {"id": "factorio", "name": "Factorio", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Factorio", "sizeBytes": 3650722202, "daysAgo": 14, "favorite": false, "kidFriendly": true, "files": [["Factorio.exe", 146021258], ["Data/world.pak", 2172796325], ["Data/audio.pak", 1331713877], ["cover.webp", 186350], ["README.txt", 4392]]},
      {"id": "rimworld", "name": "RimWorld", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/RimWorld", "sizeBytes": 966367642, "daysAgo": 36, "favorite": false, "kidFriendly": false, "files": [["RimWorld.exe", 38651506], ["Data/world.pak", 575134414], ["Data/audio.pak", 352501738], ["cover.webp", 75592], ["README.txt", 4392]]},
      {"id": "into-the-breach", "name": "Into the Breach", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Into the Breach", "sizeBytes": 429496730, "daysAgo": 58, "favorite": false, "kidFriendly": true, "files": [["IntotheBreach.exe", 18874368], ["Data/world.pak", 254556995], ["Data/audio.pak", 156018804], ["cover.webp", 41912], ["README.txt", 4651]]},
      {"id": "against-the-storm", "name": "Against the Storm", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Against the Storm", "sizeBytes": 4939212390, "daysAgo": 7, "favorite": false, "kidFriendly": true, "files": [["AgainsttheStorm.exe", 197564792], ["Data/world.pak", 2939764114], ["Data/audio.pak", 1801790909], ["cover.webp", 87850], ["README.txt", 4725]]},
      {"id": "crusader-kings-iii", "name": "Crusader Kings III", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Crusader Kings III", "sizeBytes": 12025908429, "daysAgo": 49, "favorite": false, "kidFriendly": false, "files": [["CrusaderKingsIII.exe", 268435456], ["Data/world.pak", 7289559481], ["Data/audio.pak", 4467794522], ["cover.webp", 114208], ["README.txt", 4762]]},
      {"id": "minecraft", "name": "Minecraft", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Minecraft", "sizeBytes": 2254857830, "daysAgo": 9, "favorite": false, "kidFriendly": true, "files": [["Minecraft.exe", 90191186], ["Data/world.pak", 1342044852], ["Data/audio.pak", 822543619], ["cover.webp", 73744], ["README.txt", 4429]]},
      {"id": "hades", "name": "Hades", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Hades", "sizeBytes": 12670153523, "daysAgo": 24, "favorite": true, "kidFriendly": false, "files": [["Hades.exe", 268435456], ["Data/world.pak", 7689002664], ["Data/audio.pak", 4712614536], ["cover.webp", 96586], ["README.txt", 4281]]},
      {"id": "hades-ii", "name": "Hades II", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Hades II", "sizeBytes": 10415295693, "daysAgo": 2, "favorite": false, "kidFriendly": false, "files": [["HadesII.exe", 268435456], ["Data/world.pak", 6290990547], ["Data/audio.pak", 3855768400], ["cover.webp", 96898], ["README.txt", 4392]]},
      {"id": "undertale", "name": "Undertale", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Undertale", "sizeBytes": 322122547, "daysAgo": 104, "favorite": false, "kidFriendly": true, "files": [["Undertale.exe", 18874368], ["Data/world.pak", 188004670], ["Data/audio.pak", 115228670], ["cover.webp", 10410], ["README.txt", 4429]]},
      {"id": "hollow-knight", "name": "Hollow Knight", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Hollow Knight", "sizeBytes": 8160437862, "daysAgo": 18, "favorite": true, "kidFriendly": true, "files": [["HollowKnight.exe", 268435456], ["Data/world.pak", 4892986524], ["Data/audio.pak", 2998927225], ["cover.webp", 84080], ["README.txt", 4577]]},
      {"id": "streets-of-rage-4", "name": "Streets of Rage 4", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Streets of Rage 4", "sizeBytes": 9556302234, "daysAgo": 64, "favorite": false, "kidFriendly": false, "files": [["StreetsofRage4.exe", 268435456], ["Data/world.pak", 5758411129], ["Data/audio.pak", 3529348758], ["cover.webp", 102166], ["README.txt", 4725]]},
      {"id": "tmnt-shredders-revenge", "name": "Teenage Mutant Ninja Turtles: Shredder's Revenge", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Teenage Mutant Ninja Turtles Shredder's Revenge", "sizeBytes": 1288490189, "daysAgo": 28, "favorite": false, "kidFriendly": true, "files": [["TeenageMutantNinjaTurtlesShr.exe", 51534285], ["Data/world.pak", 766830163], ["Data/audio.pak", 469992681], ["cover.webp", 127188], ["README.txt", 5872]]},
      {"id": "cuphead", "name": "Cuphead", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Cuphead", "sizeBytes": 4402341478, "daysAgo": 74, "favorite": false, "kidFriendly": true, "files": [["Cuphead.exe", 176091896], ["Data/world.pak", 2620247418], ["Data/audio.pak", 1605958095], ["cover.webp", 39714], ["README.txt", 4355]]},
      {"id": "castle-crashers", "name": "Castle Crashers", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Castle Crashers", "sizeBytes": 537353216, "daysAgo": 220, "favorite": false, "kidFriendly": true, "files": [["CastleCrashers.bin", 365003245], ["Data/assets.pak", 171766234], ["Manual/Manual.pdf", 482304], ["cover.webp", 96782], ["README.txt", 4651]]},
      {"id": "scott-pilgrim-vs-the-world-the-game", "name": "Scott Pilgrim vs. The World: The Game", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Scott Pilgrim vs. The World The Game", "sizeBytes": 2576980378, "daysAgo": 92, "favorite": false, "kidFriendly": true, "files": [["ScottPilgrimvsTheWorldTheGam.exe", 103074832], ["Data/world.pak", 1533753510], ["Data/audio.pak", 940042475], ["cover.webp", 104096], ["README.txt", 5465]]},
      {"id": "sifu", "name": "Sifu", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Sifu", "sizeBytes": 24481313587, "daysAgo": 41, "favorite": false, "kidFriendly": false, "files": [["Sifu.exe", 268435456], ["Data/world.pak", 15011959052], ["Data/audio.pak", 9200878129], ["cover.webp", 36706], ["README.txt", 4244]]},
      {"id": "broforce", "name": "Broforce", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Broforce", "sizeBytes": 1181598310, "daysAgo": 188, "favorite": false, "kidFriendly": false, "files": [["Broforce.iso", 803090072], ["Data/assets.pak", 377924740], ["Manual/Manual.pdf", 482304], ["cover.webp", 96802], ["README.txt", 4392]]},
      {"id": "huntdown", "name": "Huntdown", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Huntdown", "sizeBytes": 1611095040, "daysAgo": 122, "favorite": false, "kidFriendly": false, "files": [["Huntdown.iso", 1095121633], ["Data/assets.pak", 515351357], ["Manual/Manual.pdf", 482304], ["cover.webp", 135354], ["README.txt", 4392]]},
      {"id": "blazing-chrome", "name": "Blazing Chrome", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Blazing Chrome", "sizeBytes": 429979034, "daysAgo": 170, "favorite": false, "kidFriendly": false, "files": [["BlazingChrome.bin", 291999436], ["Data/assets.pak", 137411500], ["Manual/Manual.pdf", 482304], ["cover.webp", 81180], ["README.txt", 4614]]},
      {"id": "geometry-wars-3-dimensions", "name": "Geometry Wars 3: Dimensions", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Geometry Wars 3 Dimensions", "sizeBytes": 859475763, "daysAgo": 242, "favorite": false, "kidFriendly": true, "files": [["GeometryWars3Dimensions.iso", 584095526], ["Data/assets.pak", 274868484], ["Manual/Manual.pdf", 482304], ["cover.webp", 24354], ["README.txt", 5095]]},
      {"id": "nex-machina", "name": "Nex Machina", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Nex Machina", "sizeBytes": 2040109466, "daysAgo": 108, "favorite": false, "kidFriendly": false, "files": [["NexMachina.exe", 81601866], ["Data/world.pak", 1214235776], ["Data/audio.pak", 744209025], ["cover.webp", 58296], ["README.txt", 4503]]},
      {"id": "dodonpachi-resurrection", "name": "DoDonPachi Resurrection", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/DoDonPachi Resurrection", "sizeBytes": 1718469222, "daysAgo": 254, "favorite": false, "kidFriendly": false, "files": [["DoDonPachiResurrection.iso", 1168177015], ["Data/assets.pak", 549730360], ["Manual/Manual.pdf", 482304], ["cover.webp", 74596], ["README.txt", 4947]]},
      {"id": "crimzon-clover-world-explosion", "name": "Crimzon Clover World EXplosion", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Crimzon Clover World EXplosion", "sizeBytes": 752101581, "daysAgo": 148, "favorite": false, "kidFriendly": false, "files": [["CrimzonCloverWorldEXplosion.iso", 510987882], ["Data/assets.pak", 240464887], ["Manual/Manual.pdf", 482304], ["cover.webp", 161302], ["README.txt", 5206]]},
      {"id": "dariusburst-chronicle-saviours", "name": "Dariusburst Chronicle Saviours", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Dariusburst Chronicle Saviours", "sizeBytes": 3006959411, "daysAgo": 202, "favorite": false, "kidFriendly": false, "files": [["DariusburstChronicleSaviours.iso", 2044335290], ["Data/assets.pak", 962040137], ["Manual/Manual.pdf", 482304], ["cover.webp", 96474], ["README.txt", 5206]]},
      {"id": "nova-drift", "name": "Nova Drift", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Nova Drift", "sizeBytes": 536870912, "daysAgo": 6, "favorite": false, "kidFriendly": true, "files": [["NovaDrift.exe", 21473926], ["Data/world.pak", 319532025], ["Data/audio.pak", 195842209], ["cover.webp", 18286], ["README.txt", 4466]]},
      {"id": "hotline-miami", "name": "Hotline Miami", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Hotline Miami", "sizeBytes": 644727398, "daysAgo": 194, "favorite": false, "kidFriendly": false, "files": [["HotlineMiami.iso", 437999729], ["Data/assets.pak", 206117520], ["Manual/Manual.pdf", 482304], ["cover.webp", 123268], ["README.txt", 4577]]},
      {"id": "devil-daggers", "name": "Devil Daggers", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Devil Daggers", "sizeBytes": 322122547, "daysAgo": 138, "favorite": false, "kidFriendly": false, "files": [["DevilDaggers.exe", 18874368], ["Data/world.pak", 187969220], ["Data/audio.pak", 115206942], ["cover.webp", 67440], ["README.txt", 4577]]},
      {"id": "street-fighter-6", "name": "Street Fighter 6", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Street Fighter 6", "sizeBytes": 67001489818, "daysAgo": 15, "favorite": false, "kidFriendly": false, "files": [["StreetFighter6.exe", 268435456], ["Data/world.pak", 41374394939], ["Data/audio.pak", 25358500125], ["cover.webp", 154610], ["README.txt", 4688]]},
      {"id": "guilty-gear-strive", "name": "Guilty Gear -Strive-", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Guilty Gear -Strive-", "sizeBytes": 28668906701, "daysAgo": 56, "favorite": false, "kidFriendly": false, "files": [["GuiltyGearStrive.exe", 268435456], ["Data/world.pak", 17608233740], ["Data/audio.pak", 10792143261], ["cover.webp", 89408], ["README.txt", 4836]]},
      {"id": "dragon-ball-fighterz", "name": "Dragon Ball FighterZ", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Dragon Ball FighterZ", "sizeBytes": 7945689498, "daysAgo": 102, "favorite": false, "kidFriendly": false, "files": [["DragonBallFighterZ.exe", 268435456], ["Data/world.pak", 4759785753], ["Data/audio.pak", 2917288043], ["cover.webp", 175410], ["README.txt", 4836]]},
      {"id": "tekken-7", "name": "Tekken 7", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Tekken 7", "sizeBytes": 66035122176, "daysAgo": 115, "favorite": false, "kidFriendly": false, "files": [["Tekken7.exe", 268435456], ["Data/world.pak", 40775292128], ["Data/audio.pak", 24991308080], ["cover.webp", 82120], ["README.txt", 4392]]},
      {"id": "burnout-paradise-remastered", "name": "Burnout Paradise Remastered", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Burnout Paradise Remastered", "sizeBytes": 8482560410, "daysAgo": 80, "favorite": false, "kidFriendly": true, "files": [["BurnoutParadiseRemastered.exe", 268435456], ["Data/world.pak", 5092702438], ["Data/audio.pak", 3121333753], ["cover.webp", 83668], ["README.txt", 5095]]},
      {"id": "forza-horizon-5", "name": "Forza Horizon 5", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Forza Horizon 5", "sizeBytes": 148391120077, "daysAgo": 5, "favorite": false, "kidFriendly": true, "files": [["ForzaHorizon5.exe", 268435456], ["Data/world.pak", 91836005452], ["Data/audio.pak", 56286583988], ["cover.webp", 90530], ["README.txt", 4651]]},
      {"id": "horizon-chase-turbo", "name": "Horizon Chase Turbo", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Horizon Chase Turbo", "sizeBytes": 1503238554, "daysAgo": 96, "favorite": false, "kidFriendly": true, "files": [["HorizonChaseTurbo.exe", 60127656], ["Data/world.pak", 894699535], ["Data/audio.pak", 548364232], ["cover.webp", 42332], ["README.txt", 4799]]},
      {"id": "rocket-league", "name": "Rocket League", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Rocket League", "sizeBytes": 26414048870, "daysAgo": 21, "favorite": false, "kidFriendly": true, "files": [["RocketLeague.exe", 268435456], ["Data/world.pak", 16210226759], ["Data/audio.pak", 9935300272], ["cover.webp", 81806], ["README.txt", 4577]]},
      {"id": "windjammers-2", "name": "Windjammers 2", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Windjammers 2", "sizeBytes": 1181116006, "daysAgo": 69, "favorite": false, "kidFriendly": true, "files": [["Windjammers2.exe", 47239577], ["Data/world.pak", 702924914], ["Data/audio.pak", 430824948], ["cover.webp", 121990], ["README.txt", 4577]]},
      {"id": "pac-man-championship-edition-dx-plus", "name": "Pac-Man Championship Edition DX+", "libraryID": "nas-retro-archive", "libraryName": "NAS Retro Archive", "folder": "smb://nas.home/retro-archive/Pac-Man Championship Edition DX+", "sizeBytes": 429979034, "daysAgo": 276, "favorite": false, "kidFriendly": true, "files": [["PacManChampionshipEditionDX.bin", 292004290], ["Data/assets.pak", 137413784], ["Manual/Manual.pdf", 482304], ["cover.webp", 73376], ["README.txt", 5280]]},
      {"id": "tetris-effect-connected", "name": "Tetris Effect: Connected", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Tetris Effect Connected", "sizeBytes": 5690831667, "daysAgo": 34, "favorite": false, "kidFriendly": true, "files": [["TetrisEffectConnected.exe", 227631172], ["Data/world.pak", 3387151851], ["Data/audio.pak", 2075996296], ["cover.webp", 47364], ["README.txt", 4984]]},
      {"id": "super-hexagon", "name": "Super Hexagon", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Super Hexagon", "sizeBytes": 107374182, "daysAgo": 162, "favorite": false, "kidFriendly": true, "files": [["SuperHexagon.exe", 18874368], ["Data/world.pak", 54856204], ["Data/audio.pak", 33621545], ["cover.webp", 17488], ["README.txt", 4577]]},
      {"id": "vampire-survivors", "name": "Vampire Survivors", "libraryID": "living-room-pc", "libraryName": "Living Room PC Library", "folder": "/library/living-room-pc/Vampire Survivors", "sizeBytes": 966367642, "daysAgo": 3, "favorite": true, "kidFriendly": false, "files": [["VampireSurvivors.exe", 38651440], ["Data/world.pak", 575133435], ["Data/audio.pak", 352501138], ["cover.webp", 76904], ["README.txt", 4725]]}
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
      seedRevision: 2,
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
            favorites: { 'cyberpunk-2077': true, 'mass-effect-2': true, 'titanfall-2': true, 'street-fighter-6': true, 'forza-horizon-5': true, 'star-wars-jedi-fallen-order': true }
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
            favorites: { 'minecraft': true, 'lego-star-wars-the-skywalker-saga': true, 'portal-2': true, 'rocket-league': true, 'hollow-knight': true }
          },
          ...[
            ['morgan', 'Morgan', 'court-champion', 'adult', 'classic'],
            ['jamie', 'Jamie', 'kid-robot-builder', 'child', 'summer'],
            ['casey', 'Casey', 'kid-snow-fox', 'child', 'winter']
          ].map(([id, nickname, avatar, role, theme]) => ({
            id, nickname, avatar: 'builtin:' + avatar, usesGuardianPIN: false,
            guardianID: '', pinRequired: false, hasSavedPIN: false, hidden: false,
            forcePINChange: false, tourPending: false, roles: [role],
            allLibraries: true, libraries: [], allGames: role !== 'child',
            games: role === 'child' ? [...kidGames] : [],
            preferences: { theme }, favorites: {}
          }))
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
        `${startupIso} [library] Indexed ${games.filter(g => g.libraryID === 'living-room-pc').length} games from Living Room PC Library (/library/living-room-pc)`,
        `${startupIso} [library] Indexed ${games.filter(g => g.libraryID === 'nas-retro-archive').length} games from NAS Retro Archive (smb://nas.home/retro-archive)`,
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
              if (parsed.seedRevision !== 2) {
                const seed = buildInitialState();
                for (const profile of seed.profiles.profiles.slice(3)) {
                  if (!parsed.profiles.profiles.some(existing => existing.id === profile.id)) {
                    parsed.profiles.profiles.push(profile);
                  }
                }
                for (const roles of [parsed.profiles.roles, parsed.profiles.roleDefaults]) {
                  if (roles?.child) {
                    roles.child.rules = { ...roles.child.rules, settings: clone(BUILTIN_ROLES.child.rules.settings) };
                  }
                }
                parsed.seedRevision = 2;
                saveState(parsed);
              }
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
      return new URL(`covers/${encodeURIComponent(gameId)}.webp`, base).href;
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
        if (pathname.startsWith('/covers/')) directId = directId.replace(/\.(?:webp|svg|png|jpe?g)$/i, '');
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
        return binaryResponse(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]), 'image/webp');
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
          const denied = guardActions(['settings'], headers);
          if (denied) return denied;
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
        const nasFolders = state.games.filter(g => g.libraryID === 'nas-retro-archive').length;
        return jsonResponse({ source: normalized, folders: nasFolders });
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
  function prepareDemoTour(storage) {
    if (storage.getItem(TOUR_STATE_KEY) !== 'true') {
      storage.setItem('gameshelf:pending-tour', 'true');
      storage.setItem(TOUR_STATE_KEY, 'true');
    }
  }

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
      prepareDemoTour(window.localStorage);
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
    // visitor-edited cover data URLs or bundled static WebP covers.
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
      ACCESS_LEVELS,
      prepareDemoTour
    };
  }
})();
