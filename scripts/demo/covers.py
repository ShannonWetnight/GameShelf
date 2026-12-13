"""Original, zero-copyright stylized SVG cover generator and seed catalog for the GameShelf live demo."""

from __future__ import annotations

import html
import math
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class DemoGame:
    id: str
    name: str
    subtitle: str
    genre: str
    library_id: str
    library_name: str
    folder: str
    size_bytes: int
    days_ago: int
    favorite: bool
    kid_friendly: bool
    art: str
    palette: tuple[str, str, str, str]  # bg_top, bg_bottom, accent, secondary
    files: tuple[tuple[str, int], ...]


DEMO_GAMES: tuple[DemoGame, ...] = (
    DemoGame(
        id="astral-drifter",
        name="Astral Drifter",
        subtitle="BEYOND THE KEPLER RIM",
        genre="SCI-FI ODYSSEY",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Astral Drifter",
        size_bytes=15_891_378_995,
        days_ago=2,
        favorite=True,
        kid_friendly=False,
        art="planet",
        palette=("#09112b", "#1b285c", "#f9b234", "#5ce1e6"),
        files=(
            ("AstralDrifter.exe", 142_606_336),
            ("Data/starfields.pak", 8_421_104_640),
            ("Data/audio_orchestra.pak", 4_187_593_113),
            ("Data/vessels.pak", 3_138_925_000),
            ("cover.png", 684_032),
            ("README.txt", 4_812),
            ("Manual/FlightGuide.pdf", 461_062),
        ),
    ),
    DemoGame(
        id="cinder-citadel",
        name="Cinder Citadel",
        subtitle="ASHES OF THE IRON THRONE",
        genre="ACTION RPG",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Cinder Citadel",
        size_bytes=30_494_267_801,
        days_ago=18,
        favorite=True,
        kid_friendly=False,
        art="citadel",
        palette=("#14070d", "#3a0f18", "#ff6b35", "#ffd166"),
        files=(
            ("CinderCitadel.exe", 198_180_864),
            ("Packs/world_fortress.pak", 16_857_746_636),
            ("Packs/textures_hd.pak", 10_200_547_328),
            ("Packs/soundtrack.pak", 3_236_920_000),
            ("cover.png", 868_352),
            ("README.txt", 4_621),
        ),
    ),
    DemoGame(
        id="neon-slipstream",
        name="Neon Slipstream",
        subtitle="MIDNIGHT CIRCUIT 2099",
        genre="ARCADE RACER",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Neon Slipstream",
        size_bytes=10_307_921_510,
        days_ago=4,
        favorite=False,
        kid_friendly=True,
        art="synthwave",
        palette=("#100626", "#310d57", "#ff3ea5", "#2ef2ff"),
        files=(
            ("NeonSlipstream.exe", 95_420_416),
            ("Tracks/city_expressway.pak", 5_905_580_032),
            ("Tracks/synth_radio.pak", 4_306_200_000),
            ("cover.png", 716_800),
            ("README.txt", 4_262),
        ),
    ),
    DemoGame(
        id="meadow-alchemist",
        name="Meadow Alchemist",
        subtitle="TALES OF THE SUNLIT GLADE",
        genre="COZY CRAFTING",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Meadow Alchemist",
        size_bytes=2_576_980_377,
        days_ago=3,
        favorite=True,
        kid_friendly=True,
        art="meadow",
        palette=("#0c2e28", "#1d5e48", "#f6d55c", "#8be9a8"),
        files=(
            ("MeadowAlchemist.exe", 62_914_560),
            ("Assets/botanicals.pak", 1_610_612_736),
            ("Assets/cottage_audio.pak", 902_824_000),
            ("cover.png", 624_640),
            ("README.txt", 4_441),
        ),
    ),
    DemoGame(
        id="frostpeak-expedition",
        name="Frostpeak Expedition",
        subtitle="NORTH OF THE AURORA",
        genre="SURVIVAL ADVENTURE",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Frostpeak Expedition",
        size_bytes=12_025_908_428,
        days_ago=34,
        favorite=False,
        kid_friendly=False,
        art="aurora",
        palette=("#071a2b", "#133b5c", "#64ffda", "#a8dadc"),
        files=(
            ("Frostpeak.exe", 118_489_088),
            ("Content/glacier_terrain.pak", 7_516_192_768),
            ("Content/weather_audio.pak", 4_390_500_000),
            ("cover.png", 721_920),
            ("README.txt", 4_652),
        ),
    ),
    DemoGame(
        id="clockwork-harbor",
        name="Clockwork Harbor",
        subtitle="STEAM & TIDE CHRONICLES",
        genre="CITY BUILDER",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Clockwork Harbor",
        size_bytes=7_194_070_220,
        days_ago=12,
        favorite=False,
        kid_friendly=True,
        art="clockwork",
        palette=("#101f2b", "#1f3c4d", "#e3a857", "#6ec4db"),
        files=(
            ("ClockworkHarbor.exe", 84_934_656),
            ("Data/harbor_blueprints.pak", 4_831_838_208),
            ("Data/brass_score.pak", 2_276_600_000),
            ("cover.png", 692_224),
            ("README.txt", 5_132),
        ),
    ),
    DemoGame(
        id="echoes-of-solis",
        name="Echoes of Solis",
        subtitle="MONUMENTS OF LIGHT",
        genre="PUZZLE PLATFORMER",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Echoes of Solis",
        size_bytes=4_402_341_478,
        days_ago=1,
        favorite=False,
        kid_friendly=True,
        art="monolith",
        palette=("#1e1233", "#5e2b4c", "#ffbe55", "#ff7e67"),
        files=(
            ("EchoesOfSolis.exe", 71_303_168),
            ("Data/temples.pak", 3_113_851_289),
            ("Data/ambient_synth.pak", 1_216_520_000),
            ("cover.png", 662_528),
            ("README.txt", 4_493),
        ),
    ),
    DemoGame(
        id="ironclad-vanguard",
        name="Ironclad Vanguard",
        subtitle="SECTOR 9 TACTICAL",
        genre="MECHA TACTICS",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Ironclad Vanguard",
        size_bytes=20_937_965_568,
        days_ago=45,
        favorite=False,
        kid_friendly=False,
        art="mecha",
        palette=("#0b131e", "#1d2d44", "#ff7a00", "#58a6ff"),
        files=(
            ("IroncladVanguard.exe", 156_237_824),
            ("Campaign/mechs.pak", 12_884_901_888),
            ("Campaign/maps.pak", 7_896_050_000),
            ("cover.png", 770_048),
            ("README.txt", 5_808),
        ),
    ),
    DemoGame(
        id="deepwater-signal",
        name="Deepwater Signal",
        subtitle="TRENCH OBSERVATORY 7",
        genre="OCEAN EXPLORATION",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Deepwater Signal",
        size_bytes=8_482_560_409,
        days_ago=26,
        favorite=False,
        kid_friendly=False,
        art="abyss",
        palette=("#03131c", "#073447", "#2ceaa3", "#48cae4"),
        files=(
            ("DeepwaterSignal.exe", 92_274_688),
            ("Ocean/sonar_world.pak", 5_690_831_667),
            ("Ocean/hydrophone_sfx.pak", 2_698_800_000),
            ("cover.png", 649_216),
            ("README.txt", 4_838),
        ),
    ),
    DemoGame(
        id="lantern-express",
        name="Lantern Express",
        subtitle="NIGHTLINE TO MISTVALE",
        genre="COZY MYSTERY",
        library_id="living-room-pc",
        library_name="Living Room PC Library",
        folder="/library/living-room-pc/Lantern Express",
        size_bytes=3_543_348_019,
        days_ago=5,
        favorite=False,
        kid_friendly=True,
        art="train",
        palette=("#0b132b", "#1c2541", "#ffb703", "#8ecae6"),
        files=(
            ("LanternExpress.exe", 68_157_440),
            ("Carriages/story_assets.pak", 2_469_606_195),
            ("Carriages/piano_score.pak", 1_004_950_000),
            ("cover.png", 629_760),
            ("README.txt", 4_624),
        ),
    ),
    DemoGame(
        id="starlight-bomber-dx",
        name="Starlight Bomber DX",
        subtitle="HYPER GALAXY EDITION",
        genre="16-BIT SHMUP",
        library_id="nas-retro-archive",
        library_name="NAS Retro Archive",
        folder="smb://nas.home/retro-archive/Starlight Bomber DX",
        size_bytes=440_401_920,
        days_ago=62,
        favorite=True,
        kid_friendly=True,
        art="starfighter",
        palette=("#16082f", "#2f1160", "#ffe600", "#ff4d94"),
        files=(
            ("StarlightBomberDX.rom", 33_554_432),
            ("Soundtrack/chiptune_ost.flac", 406_323_200),
            ("cover.png", 520_192),
            ("README.txt", 4_096),
        ),
    ),
    DemoGame(
        id="pixel-kingdom-chronicles",
        name="Pixel Kingdom Chronicles",
        subtitle="THE CRYSTAL CROWN",
        genre="CLASSIC JRPG",
        library_id="nas-retro-archive",
        library_name="NAS Retro Archive",
        folder="smb://nas.home/retro-archive/Pixel Kingdom Chronicles",
        size_bytes=713_031_680,
        days_ago=84,
        favorite=False,
        kid_friendly=True,
        art="kingdom",
        palette=("#0c1d45", "#1c3f8a", "#ffd166", "#7bdff2"),
        files=(
            ("PixelKingdom.iso", 698_351_616),
            ("Manual/WorldMap.png", 14_155_776),
            ("cover.png", 520_192),
            ("README.txt", 4_096),
        ),
    ),
    DemoGame(
        id="turbo-circuit-94",
        name="Turbo Circuit '94",
        subtitle="CHAMPIONSHIP ARCADE",
        genre="RETRO RACER",
        library_id="nas-retro-archive",
        library_name="NAS Retro Archive",
        folder="smb://nas.home/retro-archive/Turbo Circuit 94",
        size_bytes=325_058_560,
        days_ago=95,
        favorite=False,
        kid_friendly=True,
        art="circuit",
        palette=("#1e0b16", "#661029", "#ffbe0b", "#ff595e"),
        files=(
            ("TurboCircuit94.bin", 324_534_272),
            ("cover.png", 520_192),
            ("README.txt", 4_096),
        ),
    ),
    DemoGame(
        id="cavern-delver-ii",
        name="Cavern Delver II",
        subtitle="HALLS OF AMETHYST",
        genre="DUNGEON CRAWLER",
        library_id="nas-retro-archive",
        library_name="NAS Retro Archive",
        folder="smb://nas.home/retro-archive/Cavern Delver II",
        size_bytes=566_231_040,
        days_ago=6,
        favorite=False,
        kid_friendly=False,
        art="cavern",
        palette=("#140b24", "#361854", "#c77dff", "#ff9f1c"),
        files=(
            ("CavernDelver2.iso", 565_706_752),
            ("cover.png", 520_192),
            ("README.txt", 4_096),
        ),
    ),
    DemoGame(
        id="cyber-pinball-ultra",
        name="Cyber Pinball Ultra",
        subtitle="MULTIBALL OVERDRIVE",
        genre="ARCADE PINBALL",
        library_id="nas-retro-archive",
        library_name="NAS Retro Archive",
        folder="smb://nas.home/retro-archive/Cyber Pinball Ultra",
        size_bytes=193_986_560,
        days_ago=110,
        favorite=False,
        kid_friendly=True,
        art="pinball",
        palette=("#0b0c22", "#1c1e4a", "#00f5d4", "#f15bb5"),
        files=(
            ("CyberPinballUltra.bin", 193_462_272),
            ("cover.png", 520_192),
            ("README.txt", 4_096),
        ),
    ),
    DemoGame(
        id="sky-pirate-armada",
        name="Sky Pirate Armada",
        subtitle="CLOUDBREAKER FLEET",
        genre="AIRSHIP ACTION",
        library_id="nas-retro-archive",
        library_name="NAS Retro Archive",
        folder="smb://nas.home/retro-archive/Sky Pirate Armada",
        size_bytes=933_232_640,
        days_ago=52,
        favorite=False,
        kid_friendly=True,
        art="airship",
        palette=("#122645", "#355c7d", "#f67280", "#f8b195"),
        files=(
            ("SkyPirateArmada.iso", 932_708_352),
            ("cover.png", 520_192),
            ("README.txt", 4_096),
        ),
    ),
    DemoGame(
        id="block-cascade-remix",
        name="Block Cascade Remix",
        subtitle="ENDLESS PUZZLE EDITION",
        genre="CLASSIC PUZZLE",
        library_id="nas-retro-archive",
        library_name="NAS Retro Archive",
        folder="smb://nas.home/retro-archive/Block Cascade Remix",
        size_bytes=99_614_720,
        days_ago=75,
        favorite=False,
        kid_friendly=True,
        art="blocks",
        palette=("#0b1224", "#1b2845", "#38bdf8", "#a855f7"),
        files=(
            ("BlockCascadeRemix.rom", 99_090_432),
            ("cover.png", 520_192),
            ("README.txt", 4_096),
        ),
    ),
    DemoGame(
        id="shadow-labyrinth-zero",
        name="Shadow Labyrinth Zero",
        subtitle="NOCTURNE OF THE SPIRE",
        genre="METROIDVANIA",
        library_id="nas-retro-archive",
        library_name="NAS Retro Archive",
        folder="smb://nas.home/retro-archive/Shadow Labyrinth Zero",
        size_bytes=796_917_760,
        days_ago=19,
        favorite=False,
        kid_friendly=False,
        art="gothic",
        palette=("#0d0b14", "#241933", "#e63946", "#cbd5e1"),
        files=(
            ("ShadowLabyrinthZero.iso", 796_393_472),
            ("cover.png", 520_192),
            ("README.txt", 4_096),
        ),
    ),
)


def _wrap_title(title: str) -> list[str]:
    words = title.split()
    if len(title) <= 14 or len(words) == 1:
        return [title]
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if len(candidate) <= 14 or not current:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines[:3]


def _stars(seed_str: str, count: int = 38, y_max: int = 520) -> str:
    h = 2166136261
    for ch in seed_str:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    out: list[str] = []
    for _ in range(count):
        h = (h * 1664525 + 1013904223) & 0xFFFFFFFF
        x = (h % 560) + 20
        h = (h * 1664525 + 1013904223) & 0xFFFFFFFF
        y = (h % y_max) + 24
        h = (h * 1664525 + 1013904223) & 0xFFFFFFFF
        r = 0.9 + (h % 24) / 10.0
        op = 0.25 + ((h >> 8) % 65) / 100.0
        out.append(f'<circle cx="{x}" cy="{y}" r="{r:.1f}" fill="#ffffff" opacity="{op:.2f}"/>')
    return "\n    ".join(out)


def _artwork_for(game: DemoGame) -> str:
    bg1, bg2, accent, sec = game.palette
    art = game.art

    if art == "planet":
        return f"""
    {_stars(game.id, 46, 560)}
    <circle cx="320" cy="315" r="195" fill="{accent}" opacity="0.14"/>
    <ellipse cx="305" cy="330" rx="235" ry="52" transform="rotate(-18 305 330)" fill="none" stroke="{sec}" stroke-width="14" opacity="0.28"/>
    <circle cx="305" cy="330" r="130" fill="url(#accentGrad)"/>
    <path d="M182 355 Q305 390 428 310 A130 130 0 0 1 182 355 Z" fill="{bg1}" opacity="0.45"/>
    <ellipse cx="305" cy="330" rx="235" ry="52" transform="rotate(-18 305 330)" fill="none" stroke="{accent}" stroke-width="5" stroke-dasharray="180 420" opacity="0.88"/>
    <g transform="translate(155 445) rotate(-26)">
      <polygon points="0,-24 14,18 0,10 -14,18" fill="#ffffff"/>
      <polygon points="0,10 6,34 0,24 -6,34" fill="{sec}" opacity="0.9"/>
    </g>
    <path d="M40 530 Q180 465 340 515 T560 470" fill="none" stroke="{sec}" stroke-width="2" stroke-dasharray="6 9" opacity="0.55"/>
"""

    if art == "citadel":
        return f"""
    <circle cx="300" cy="255" r="155" fill="{accent}" opacity="0.22"/>
    <circle cx="300" cy="255" r="108" fill="url(#accentGrad)"/>
    <path d="M0 570 L85 450 L145 490 L205 340 L232 340 L248 250 L268 335 L292 215 L308 215 L332 335 L352 250 L368 340 L395 340 L455 490 L515 450 L600 570 Z" fill="#12050a"/>
    <polygon points="295,295 305,295 308,350 292,350" fill="{sec}" opacity="0.92"/>
    <rect x="242" y="365" width="12" height="28" rx="6" fill="{accent}" opacity="0.85"/>
    <rect x="346" y="365" width="12" height="28" rx="6" fill="{accent}" opacity="0.85"/>
    <path d="M90 520 Q300 475 510 520" fill="none" stroke="{accent}" stroke-width="3" opacity="0.55"/>
    <circle cx="150" cy="400" r="3" fill="{sec}" opacity="0.85"/>
    <circle cx="445" cy="365" r="2.5" fill="{sec}" opacity="0.8"/>
    <circle cx="215" cy="190" r="3.5" fill="{accent}" opacity="0.9"/>
    <circle cx="405" cy="210" r="2.5" fill="{sec}" opacity="0.75"/>
"""

    if art == "synthwave":
        lines = []
        for i in range(7):
            y = 385 + i * 28
            lines.append(f'<line x1="0" y1="{y}" x2="600" y2="{y}" stroke="{sec}" stroke-width="2" opacity="{0.22 + i*0.09:.2f}"/>')
        for k in range(-5, 6):
            x2 = 300 + k * 95
            lines.append(f'<line x1="300" y1="365" x2="{x2}" y2="620" stroke="{accent}" stroke-width="2" opacity="0.55"/>')
        return f"""
    {_stars(game.id, 30, 320)}
    <circle cx="300" cy="315" r="120" fill="url(#accentGrad)"/>
    <rect x="170" y="310" width="260" height="8" fill="{bg2}"/>
    <rect x="170" y="330" width="260" height="10" fill="{bg2}"/>
    <rect x="170" y="352" width="260" height="12" fill="{bg2}"/>
    <polygon points="0,365 75,275 135,365" fill="#170834"/>
    <polygon points="465,365 525,255 600,365" fill="#170834"/>
    <rect x="0" y="365" width="600" height="255" fill="#0d0522" opacity="0.85"/>
    {"".join(lines)}
    <polygon points="225,525 265,470 335,470 375,525" fill="#120826" stroke="{sec}" stroke-width="4"/>
    <rect x="242" y="505" width="42" height="10" rx="5" fill="{accent}"/>
    <rect x="316" y="505" width="42" height="10" rx="5" fill="{accent}"/>
"""

    if art == "meadow":
        return f"""
    <circle cx="430" cy="185" r="88" fill="{accent}" opacity="0.22"/>
    <circle cx="430" cy="185" r="56" fill="{accent}" opacity="0.92"/>
    <path d="M0 440 Q150 365 310 425 T600 405 L600 620 L0 620 Z" fill="#144536"/>
    <path d="M0 495 Q200 435 390 485 T600 465 L600 620 L0 620 Z" fill="#0d3126"/>
    <g transform="translate(300 315)">
      <path d="M-22 -95 H22 V-42 L68 48 A44 44 0 0 1 28 110 H-28 A44 44 0 0 1 -68 48 L-22 -42 Z" fill="#0e2923" stroke="{sec}" stroke-width="6"/>
      <path d="M-46 38 Q0 18 46 38 L58 60 A36 36 0 0 1 24 100 H-24 A36 36 0 0 1 -58 60 Z" fill="url(#accentGrad)" opacity="0.9"/>
      <rect x="-28" y="-110" width="56" height="18" rx="6" fill="{accent}"/>
      <circle cx="-12" cy="58" r="7" fill="#ffffff" opacity="0.6"/>
      <circle cx="16" cy="72" r="5" fill="#ffffff" opacity="0.5"/>
    </g>
    <circle cx="170" cy="255" r="4" fill="{accent}"/>
    <circle cx="200" cy="215" r="3" fill="{sec}"/>
    <circle cx="415" cy="300" r="4" fill="{sec}"/>
"""

    if art == "aurora":
        return f"""
    {_stars(game.id, 42, 340)}
    <path d="M-20 265 Q140 120 300 215 T620 150 L620 260 Q440 315 290 265 T-20 335 Z" fill="{accent}" opacity="0.28"/>
    <path d="M-20 230 Q180 155 340 235 T620 190" fill="none" stroke="{accent}" stroke-width="8" opacity="0.65"/>
    <path d="M-20 250 Q160 195 330 255 T620 220" fill="none" stroke="{sec}" stroke-width="4" opacity="0.7"/>
    <polygon points="0,560 145,325 275,560" fill="#102a43"/>
    <polygon points="145,325 185,400 152,392 135,418 110,388" fill="#e0fbfc" opacity="0.85"/>
    <polygon points="195,560 365,250 545,560" fill="#0b1f33"/>
    <polygon points="365,250 422,355 385,340 362,375 336,338 310,350" fill="#f0f9ff" opacity="0.92"/>
    <polygon points="415,560 520,375 620,560" fill="#163a59"/>
"""

    if art == "clockwork":
        teeth = []
        for deg in range(0, 360, 30):
            rad = math.radians(deg)
            x1 = 300 + math.cos(rad) * 102
            y1 = 300 + math.sin(rad) * 102
            x2 = 300 + math.cos(rad) * 124
            y2 = 300 + math.sin(rad) * 124
            teeth.append(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{accent}" stroke-width="14" stroke-linecap="round"/>')
        return f"""
    <circle cx="300" cy="300" r="145" fill="{accent}" opacity="0.12"/>
    {"".join(teeth)}
    <circle cx="300" cy="300" r="102" fill="none" stroke="{accent}" stroke-width="18"/>
    <circle cx="300" cy="300" r="62" fill="none" stroke="{sec}" stroke-width="6" stroke-dasharray="16 10"/>
    <circle cx="300" cy="300" r="26" fill="{accent}"/>
    <path d="M275 510 L292 335 H308 L325 510 Z" fill="#0d1b26"/>
    <polygon points="300,340 570,255 570,395" fill="{accent}" opacity="0.16"/>
    <path d="M0 505 Q150 475 300 505 T600 505 L600 620 L0 620 Z" fill="#091520"/>
    <path d="M30 538 Q180 518 330 538 T580 538" fill="none" stroke="{sec}" stroke-width="3" opacity="0.55"/>
"""

    if art == "monolith":
        return f"""
    <circle cx="300" cy="270" r="140" fill="{accent}" opacity="0.18"/>
    <circle cx="300" cy="270" r="96" fill="none" stroke="{accent}" stroke-width="6"/>
    <circle cx="300" cy="270" r="76" fill="{bg1}"/>
    <circle cx="300" cy="270" r="122" fill="none" stroke="{sec}" stroke-width="2" stroke-dasharray="10 10" opacity="0.7"/>
    <polygon points="300,190 342,495 258,495" fill="url(#accentGrad)" opacity="0.9"/>
    <polygon points="300,190 342,495 300,495" fill="{bg1}" opacity="0.38"/>
    <polygon points="300,290 318,325 300,360 282,325" fill="#ffffff" opacity="0.9"/>
    <path d="M0 495 Q300 460 600 495 L600 620 L0 620 Z" fill="#170c26"/>
"""

    if art == "mecha":
        return f"""
    <g stroke="{sec}" stroke-width="1.5" opacity="0.22">
      <circle cx="300" cy="310" r="70" fill="none"/>
      <circle cx="300" cy="310" r="135" fill="none"/>
      <circle cx="300" cy="310" r="200" fill="none"/>
      <line x1="80" y1="310" x2="520" y2="310"/>
      <line x1="300" y1="90" x2="300" y2="530"/>
    </g>
    <polygon points="300,145 430,220 400,445 300,505 200,445 170,220" fill="#101b29" stroke="{sec}" stroke-width="5"/>
    <polygon points="210,275 390,275 365,335 235,335" fill="url(#accentGrad)"/>
    <polygon points="255,375 345,375 330,430 270,430" fill="#1d2d44" stroke="{accent}" stroke-width="3"/>
    <line x1="150" y1="220" x2="110" y2="170" stroke="{accent}" stroke-width="5"/>
    <line x1="450" y1="220" x2="490" y2="170" stroke="{accent}" stroke-width="5"/>
"""

    if art == "abyss":
        return f"""
    <circle cx="300" cy="325" r="215" fill="none" stroke="{accent}" stroke-width="2" opacity="0.2"/>
    <circle cx="300" cy="325" r="150" fill="none" stroke="{accent}" stroke-width="2.5" stroke-dasharray="14 10" opacity="0.4"/>
    <circle cx="300" cy="325" r="88" fill="none" stroke="{sec}" stroke-width="3" opacity="0.65"/>
    <ellipse cx="300" cy="325" rx="95" ry="52" fill="#062130" stroke="{sec}" stroke-width="5"/>
    <circle cx="328" cy="325" r="24" fill="{accent}" opacity="0.9"/>
    <circle cx="328" cy="325" r="12" fill="#ffffff" opacity="0.65"/>
    <polygon points="352,315 560,255 560,395 352,335" fill="{accent}" opacity="0.18"/>
    <circle cx="150" cy="220" r="10" fill="{accent}" opacity="0.5"/>
    <circle cx="170" cy="180" r="6" fill="{sec}" opacity="0.6"/>
    <circle cx="465" cy="450" r="8" fill="{accent}" opacity="0.45"/>
"""

    if art == "train":
        return f"""
    {_stars(game.id, 38, 320)}
    <circle cx="445" cy="180" r="68" fill="{accent}" opacity="0.88"/>
    <circle cx="468" cy="168" r="56" fill="{bg1}"/>
    <path d="M0 445 H600 V580 H0 Z" fill="#0b1224"/>
    <g fill="{bg2}">
      <path d="M40 580 V475 A45 45 0 0 1 130 475 V580 Z"/>
      <path d="M175 580 V475 A45 45 0 0 1 265 475 V580 Z"/>
      <path d="M310 580 V475 A45 45 0 0 1 400 475 V580 Z"/>
      <path d="M445 580 V475 A45 45 0 0 1 535 475 V580 Z"/>
    </g>
    <rect x="65" y="378" width="205" height="62" rx="10" fill="#131e38" stroke="{sec}" stroke-width="3"/>
    <rect x="282" y="368" width="185" height="72" rx="12" fill="#182747" stroke="{accent}" stroke-width="3"/>
    <rect x="92" y="395" width="32" height="22" rx="4" fill="{accent}"/>
    <rect x="142" y="395" width="32" height="22" rx="4" fill="{accent}"/>
    <rect x="192" y="395" width="32" height="22" rx="4" fill="{accent}"/>
    <rect x="305" y="388" width="38" height="24" rx="4" fill="{accent}"/>
    <polygon points="467,398 595,355 595,445" fill="{accent}" opacity="0.28"/>
    <circle cx="405" cy="332" r="24" fill="#ffffff" opacity="0.18"/>
    <circle cx="362" cy="306" r="30" fill="#ffffff" opacity="0.13"/>
    <circle cx="305" cy="285" r="36" fill="#ffffff" opacity="0.09"/>
"""

    if art == "starfighter":
        return f"""
    {_stars(game.id, 44, 560)}
    <polygon points="300,145 352,310 465,390 338,370 300,455 262,370 135,390 248,310" fill="url(#accentGrad)" stroke="#ffffff" stroke-width="4"/>
    <polygon points="300,190 322,300 300,335 278,300" fill="{bg1}"/>
    <line x1="210" y1="150" x2="210" y2="270" stroke="{sec}" stroke-width="6" stroke-linecap="round"/>
    <line x1="390" y1="150" x2="390" y2="270" stroke="{sec}" stroke-width="6" stroke-linecap="round"/>
    <circle cx="300" cy="490" r="26" fill="{sec}" opacity="0.7"/>
    <circle cx="300" cy="490" r="14" fill="#ffffff" opacity="0.9"/>
"""

    if art == "kingdom":
        return f"""
    {_stars(game.id, 30, 300)}
    <polygon points="300,145 348,225 300,305 252,225" fill="url(#accentGrad)" stroke="#ffffff" stroke-width="3"/>
    <polygon points="300,145 348,225 300,305" fill="{sec}" opacity="0.45"/>
    <path d="M120 535 V375 H155 V405 H190 V355 H225 V385 H265 V330 H335 V385 H375 V355 H410 V405 H445 V375 H480 V535 Z" fill="#091430" stroke="{sec}" stroke-width="3"/>
    <rect x="280" y="445" width="40" height="90" rx="20" fill="{accent}" opacity="0.9"/>
    <rect x="195" y="425" width="22" height="32" rx="4" fill="{accent}" opacity="0.75"/>
    <rect x="383" y="425" width="22" height="32" rx="4" fill="{accent}" opacity="0.75"/>
"""

    if art == "circuit":
        return f"""
    <circle cx="300" cy="270" r="130" fill="{accent}" opacity="0.9"/>
    <path d="M0 370 H600 V580 H0 Z" fill="#180a12"/>
    <polygon points="240,370 360,370 530,580 70,580" fill="#2c1623"/>
    <polygon points="292,370 308,370 326,580 274,580" fill="{accent}" stroke-dasharray="20 18"/>
    <line x1="240" y1="370" x2="70" y2="580" stroke="{sec}" stroke-width="8"/>
    <line x1="360" y1="370" x2="530" y2="580" stroke="{sec}" stroke-width="8"/>
    <g fill="#ffffff" opacity="0.88">
      <rect x="85" y="135" width="28" height="28"/><rect x="141" y="135" width="28" height="28"/>
      <rect x="113" y="163" width="28" height="28"/><rect x="169" y="163" width="28" height="28"/>
      <rect x="430" y="135" width="28" height="28"/><rect x="486" y="135" width="28" height="28"/>
      <rect x="402" y="163" width="28" height="28"/><rect x="458" y="163" width="28" height="28"/>
    </g>
"""

    if art == "cavern":
        return f"""
    <path d="M0 0 L80 220 L145 120 L215 265 L280 90 L340 240 L415 115 L490 250 L600 0 Z" fill="#0d0618"/>
    <path d="M135 555 V355 A165 165 0 0 1 465 355 V555 Z" fill="#0c0517" stroke="{accent}" stroke-width="6"/>
    <polygon points="235,515 270,350 305,515" fill="{accent}" opacity="0.85"/>
    <polygon points="300,525 345,305 390,525" fill="url(#accentGrad)"/>
    <polygon points="185,525 215,410 245,525" fill="{sec}" opacity="0.85"/>
    <circle cx="300" cy="275" r="22" fill="{sec}" opacity="0.85"/>
    <circle cx="300" cy="275" r="54" fill="{sec}" opacity="0.22"/>
"""

    if art == "pinball":
        return f"""
    <circle cx="210" cy="260" r="64" fill="none" stroke="{sec}" stroke-width="10"/>
    <circle cx="210" cy="260" r="34" fill="{accent}"/>
    <circle cx="395" cy="235" r="52" fill="none" stroke="{accent}" stroke-width="10"/>
    <circle cx="395" cy="235" r="26" fill="{sec}"/>
    <circle cx="330" cy="390" r="44" fill="none" stroke="#ffffff" stroke-width="8"/>
    <circle cx="330" cy="390" r="20" fill="url(#accentGrad)"/>
    <polyline points="115,495 250,435 285,465" fill="none" stroke="{accent}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
    <polyline points="485,495 350,435 315,465" fill="none" stroke="{sec}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="295" cy="325" r="18" fill="#e2e8f0"/>
"""

    if art == "airship":
        return f"""
    <circle cx="300" cy="255" r="130" fill="{sec}" opacity="0.85"/>
    <ellipse cx="300" cy="295" rx="185" ry="74" fill="#172742" stroke="{accent}" stroke-width="6"/>
    <line x1="125" y1="295" x2="475" y2="295" stroke="{sec}" stroke-width="4" opacity="0.7"/>
    <polygon points="115,295 70,250 92,295 70,340" fill="{accent}"/>
    <rect x="245" y="378" width="110" height="36" rx="12" fill="#0d182b" stroke="{sec}" stroke-width="4"/>
    <line x1="265" y1="365" x2="265" y2="378" stroke="{sec}" stroke-width="4"/>
    <line x1="335" y1="365" x2="335" y2="378" stroke="{sec}" stroke-width="4"/>
    <g fill="#ffffff" opacity="0.22">
      <circle cx="115" cy="485" r="65"/><circle cx="195" cy="495" r="78"/><circle cx="300" cy="510" r="85"/>
      <circle cx="415" cy="495" r="74"/><circle cx="505" cy="485" r="62"/>
    </g>
"""

    if art == "blocks":
        blocks = [
            (150, 210, "#38bdf8"), (225, 210, "#38bdf8"), (300, 210, "#38bdf8"), (225, 135, "#38bdf8"),
            (375, 210, "#a855f7"), (375, 285, "#a855f7"), (375, 360, "#a855f7"), (300, 360, "#a855f7"),
            (150, 360, "#f59e0b"), (225, 360, "#f59e0b"), (150, 435, "#f59e0b"), (225, 435, "#f59e0b"),
            (300, 435, "#34d399"), (375, 435, "#34d399"), (450, 435, "#f43f5e"), (75, 435, "#f43f5e"),
        ]
        rects = [
            f'<rect x="{x}" y="{y}" width="68" height="68" rx="12" fill="{color}" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3"/>'
            for x, y, color in blocks
        ]
        return "\n    ".join(rects)

    # gothic
    return f"""
    <circle cx="300" cy="220" r="112" fill="{sec}" opacity="0.92"/>
    <circle cx="332" cy="202" r="95" fill="{bg1}"/>
    <path d="M75 560 V335 Q75 235 155 190 Q235 235 235 335 V560 Z" fill="#100a1a" stroke="{accent}" stroke-width="4" opacity="0.88"/>
    <path d="M365 560 V335 Q365 235 445 190 Q525 235 525 335 V560 Z" fill="#100a1a" stroke="{accent}" stroke-width="4" opacity="0.88"/>
    <path d="M190 560 V320 Q190 190 300 135 Q410 190 410 320 V560 Z" fill="#0b0712" stroke="{sec}" stroke-width="5"/>
    <polygon points="300,260 314,355 300,450 286,355" fill="{accent}"/>
    <polygon points="248,355 300,341 352,355 300,369" fill="{accent}"/>
"""


def render_cover_svg(game: DemoGame) -> str:
    bg1, bg2, accent, sec = game.palette
    lines = _wrap_title(game.name)
    font_size = 54 if len(lines) == 1 else (48 if len(lines) == 2 else 42)
    line_height = int(font_size * 1.12)
    start_y = 710 if len(lines) == 1 else (686 if len(lines) == 2 else 668)
    title_nodes = []
    for idx, line in enumerate(lines):
        y = start_y + idx * line_height
        title_nodes.append(
            f'<text x="300" y="{y}" text-anchor="middle" fill="#ffffff" '
            f'font-family="system-ui, -apple-system, BlinkMacSystemFont, \'Segoe UI\', sans-serif" '
            f'font-size="{font_size}" font-weight="800" letter-spacing="1.2">{html.escape(line)}</text>'
        )
    sub_y = start_y + len(lines) * line_height + 8
    badge_text = "LOCAL LIBRARY" if game.library_id == "living-room-pc" else "RETRO ARCHIVE"

    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0%" stop-color="{bg1}"/>
      <stop offset="65%" stop-color="{bg2}"/>
      <stop offset="100%" stop-color="{bg1}"/>
    </linearGradient>
    <linearGradient id="accentGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{accent}"/>
      <stop offset="100%" stop-color="{sec}"/>
    </linearGradient>
    <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{bg1}" stop-opacity="0"/>
      <stop offset="52%" stop-color="{bg1}" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="{bg1}" stop-opacity="0.96"/>
    </linearGradient>
  </defs>
  <rect width="600" height="900" fill="url(#bgGrad)"/>
  <g>
    {_artwork_for(game)}
  </g>
  <rect x="0" y="510" width="600" height="390" fill="url(#scrim)"/>
  <rect x="26" y="26" width="548" height="848" rx="22" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2"/>
  <rect x="44" y="44" width="184" height="34" rx="17" fill="{bg1}" fill-opacity="0.72" stroke="{accent}" stroke-opacity="0.65" stroke-width="1.5"/>
  <text x="136" y="66" text-anchor="middle" fill="{accent}" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="13" font-weight="700" letter-spacing="1.6">{html.escape(game.genre)}</text>
  <text x="552" y="66" text-anchor="end" fill="#ffffff" fill-opacity="0.6" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="11" font-weight="700" letter-spacing="1.8">{badge_text}</text>
  <line x1="180" y1="{start_y - 54}" x2="420" y2="{start_y - 54}" stroke="url(#accentGrad)" stroke-width="4" stroke-linecap="round"/>
  {"".join(title_nodes)}
  <text x="300" y="{sub_y}" text-anchor="middle" fill="{sec}" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="16" font-weight="700" letter-spacing="3.2">{html.escape(game.subtitle)}</text>
  <text x="300" y="852" text-anchor="middle" fill="#ffffff" fill-opacity="0.42" font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="12" font-weight="600" letter-spacing="2.4">GAMESHELF DEMO EDITION</text>
</svg>
"""


def write_demo_covers(covers_dir: Path) -> list[str]:
    covers_dir.mkdir(parents=True, exist_ok=True)
    written: list[str] = []
    for game in DEMO_GAMES:
        target = covers_dir / f"{game.id}.svg"
        target.write_text(render_cover_svg(game), encoding="utf-8")
        written.append(target.name)
    return written
