"""Catalog loader and bundled WebP cover copier for the GameShelf live demo."""

from __future__ import annotations

import json
import shutil
from dataclasses import dataclass
from pathlib import Path

DEMO_DIR = Path(__file__).resolve().parent
CATALOG_PATH = DEMO_DIR / "catalog.json"
COVERS_SRC_DIR = DEMO_DIR / "covers"


@dataclass(frozen=True)
class DemoGame:
    id: str
    name: str
    library_id: str
    library_name: str
    folder: str
    size_bytes: int
    days_ago: int
    favorite: bool
    kid_friendly: bool
    files: tuple[tuple[str, int], ...]


def _load_demo_games() -> tuple[DemoGame, ...]:
    raw = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    games: list[DemoGame] = []
    for entry in raw:
        games.append(
            DemoGame(
                id=str(entry["id"]),
                name=str(entry["name"]),
                library_id=str(entry["libraryID"]),
                library_name=str(entry["libraryName"]),
                folder=str(entry["folder"]),
                size_bytes=int(entry["sizeBytes"]),
                days_ago=int(entry["daysAgo"]),
                favorite=bool(entry["favorite"]),
                kid_friendly=bool(entry["kidFriendly"]),
                files=tuple((str(p), int(sz)) for p, sz in entry["files"]),
            )
        )
    return tuple(games)


DEMO_GAMES: tuple[DemoGame, ...] = _load_demo_games()


def _is_valid_webp(path: Path) -> bool:
    with path.open("rb") as fh:
        header = fh.read(12)
    return len(header) == 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP"


def write_demo_covers(covers_dir: Path) -> list[str]:
    covers_dir.mkdir(parents=True, exist_ok=True)
    written: list[str] = []
    for game in DEMO_GAMES:
        src = COVERS_SRC_DIR / f"{game.id}.webp"
        if not src.is_file():
            raise FileNotFoundError(f"Missing bundled demo cover for {game.id!r}: {src}")
        if not _is_valid_webp(src):
            raise ValueError(f"Invalid WebP demo cover for {game.id!r}: {src}")
        dst = covers_dir / src.name
        shutil.copyfile(src, dst)
        written.append(dst.name)
    return written
