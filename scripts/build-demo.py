#!/usr/bin/env python3
"""Build a zero-backend static public live demo of GameShelf.

Copies the real production frontend from web/ (never mutating web/), injects
demo-runtime.js before GameShelf's scripts, bundles original zero-copyright
sample cover artwork, and writes CNAME and .nojekyll for Cloudflare Pages or
GitHub Pages deployment.
"""

from __future__ import annotations

import argparse
import html as html_utils
import re
import shutil
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
WEB_DIR = REPO_ROOT / "web"
DEMO_SRC_DIR = REPO_ROOT / "scripts" / "demo"
DEFAULT_OUTPUT = REPO_ROOT / "dist" / "demo"
DEFAULT_CNAME = "gameshelf.shannonwetnight.com"

sys.path.insert(0, str(DEMO_SRC_DIR))
from covers import DEMO_GAMES, write_demo_covers  # noqa: E402

HTTP_SCRIPT_TAG = '<script src="/http.js"></script>'
DEMO_SCRIPT_TAG = '<script src="./demo-runtime.js"></script>'

ALLOWED_WEB_EXTENSIONS = {
    ".css",
    ".js",
    ".png",
    ".webp",
    ".svg",
    ".ico",
    ".jpg",
    ".jpeg",
    ".gif",
}


def copy_web_assets(web_dir: Path, out_dir: Path) -> list[str]:
    copied: list[str] = []
    for src in sorted(web_dir.rglob("*")):
        if not src.is_file():
            continue
        rel = src.relative_to(web_dir)
        # Never copy Go sources or index.html (index.html is written separately with injection).
        if src.suffix.lower() == ".go" or rel.as_posix() == "index.html":
            continue
        if src.suffix.lower() not in ALLOWED_WEB_EXTENSIONS:
            continue
        dst = out_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        if rel.as_posix() == "app.js":
            # The production editor discards the response body on failure.
            app = src.read_text(encoding="utf-8")
            anchor = "const response = await fetch(`/api/covers/"
            start = app.index(anchor)
            at = app.index("if (!response.ok)", start)
            feedback = """if (response.status === 413 || response.status === 507) {
        const message = await response.text();
        if (isCurrentSession()) {
          status.textContent = message;
          save.disabled = false;
        }
        return;
      }
      """
            dst.write_text(app[:at] + feedback + app[at:], encoding="utf-8")
        elif src.suffix == ".css":
            css = re.sub(r"""(url\(\s*['"]?)/(?!/)""", r"\1./", src.read_text(encoding="utf-8"))
            dst.write_text(css, encoding="utf-8")
        else:
            shutil.copy2(src, dst)
        copied.append(rel.as_posix())
    return copied


def build_demo_index(web_index: Path, out_index: Path, assets: list[str]) -> None:
    html = web_index.read_text(encoding="utf-8")
    if HTTP_SCRIPT_TAG not in html:
        raise RuntimeError(f"Expected {HTTP_SCRIPT_TAG!r} in {web_index}")
    manifest = html_utils.escape(" ".join(assets))
    demo_tag = DEMO_SCRIPT_TAG.replace("<script ", f'<script data-assets="{manifest}" ')
    injected = html.replace(
        HTTP_SCRIPT_TAG,
        f"{demo_tag}\n{HTTP_SCRIPT_TAG}",
        1,
    )
    injected = re.sub(r"""(\b(?:href|src)=["'])/(?!/)""", r"\1./", injected, flags=re.I)
    out_index.write_text(injected, encoding="utf-8")


BUILD_MARKER = ".gameshelf-demo-build"


def checked_output(path: Path, repo: Path) -> Path:
    target = path.resolve()
    if (target == target.parent or target == repo or target in repo.parents
            or (repo in target.parents and repo / "dist" not in target.parents)):
        raise ValueError(f"Unsafe demo output path: {target}")
    if target.exists():
        marker = target / BUILD_MARKER
        if not target.is_dir() or (any(target.iterdir()) and
                                   (marker.is_symlink() or not marker.is_file())):
            raise ValueError(f"Expected an empty directory or a previous demo build: {target}")
    return target


def build_demo(output_dir: Path, cname: str | None = DEFAULT_CNAME) -> dict[str, object]:
    output_dir = checked_output(output_dir, REPO_ROOT)
    if output_dir.exists():
        shutil.rmtree(output_dir)
    output_dir.mkdir(parents=True)
    (output_dir / BUILD_MARKER).touch()

    copied = copy_web_assets(WEB_DIR, output_dir)
    build_demo_index(WEB_DIR / "index.html", output_dir / "index.html", copied)
    shutil.copy2(DEMO_SRC_DIR / "demo-runtime.js", output_dir / "demo-runtime.js")

    covers = write_demo_covers(output_dir / "covers")
    (output_dir / ".nojekyll").write_text("", encoding="utf-8")
    if cname:
        (output_dir / "CNAME").write_text(f"{cname.strip()}\n", encoding="utf-8")

    return {
        "output": str(output_dir),
        "web_assets": len(copied),
        "covers": len(covers),
        "games": len(DEMO_GAMES),
        "cname": cname or "",
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build the zero-backend static public live demo for GameShelf."
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help=f"Output directory (default: {DEFAULT_OUTPUT.relative_to(REPO_ROOT).as_posix()})",
    )
    parser.add_argument(
        "--cname",
        default=DEFAULT_CNAME,
        help=f"Custom domain to write into CNAME (default: {DEFAULT_CNAME})",
    )
    parser.add_argument(
        "--no-cname",
        action="store_true",
        help="Skip generating the CNAME file",
    )
    args = parser.parse_args(argv)

    try:
        summary = build_demo(args.output, None if args.no_cname else args.cname)
    except ValueError as exc:
        parser.error(str(exc))
    print(
        f"Built GameShelf live demo in {summary['output']} "
        f"({summary['web_assets']} web assets, {summary['covers']} sample covers"
        + (f", CNAME={summary['cname']}" if summary["cname"] else "")
        + ")."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
