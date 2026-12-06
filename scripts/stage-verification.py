#!/usr/bin/env python3
"""Stage a pristine candidate commit with the Edge verification harness overlaid."""
import argparse
import importlib.util
from pathlib import Path
import shutil
import subprocess
import tarfile
import io

OVERLAY_DIRS = ('tests', 'scripts')
OVERLAY_FILES = ('connectors/rclone/cat_test.go',)


def load_promote(tooling):
    spec = importlib.util.spec_from_file_location('promote', tooling / '.github/scripts/promote.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def overlay_harness(tooling, output, promote=None):
    """Copy Edge tests and verification scripts into output without touching promoted files."""
    if promote is None:
        promote = load_promote(tooling)
    copied = []

    def copy_file(rel_posix):
        if promote.is_promoted_path(rel_posix):
            raise ValueError(f'Verification overlay must never overwrite promoted path: {rel_posix}')
        src = tooling / rel_posix
        dst = output / rel_posix
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        copied.append(rel_posix)

    for dirname in OVERLAY_DIRS:
        base = tooling / dirname
        if not base.is_dir():
            continue
        for src in sorted(base.rglob('*')):
            if not src.is_file():
                continue
            rel = src.relative_to(tooling)
            if '__pycache__' in rel.parts or src.suffix == '.pyc':
                continue
            copy_file(rel.as_posix())

    for rel_posix in OVERLAY_FILES:
        src = tooling / rel_posix
        if src.is_file() and (output / Path(rel_posix).parent).is_dir():
            copy_file(rel_posix)

    return copied


def stage(tooling, candidate, sha, output):
    if output.exists():
        raise ValueError(f'Verification workspace already exists: {output}')
    output.mkdir(parents=True)
    archive = subprocess.check_output(['git', '-C', str(candidate), 'archive', sha])
    with tarfile.open(fileobj=io.BytesIO(archive), mode='r:*') as tar:
        tar.extractall(path=output, filter='data')
    return overlay_harness(tooling, output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--tooling', required=True, type=Path)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--sha', required=True)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    stage(args.tooling.resolve(), args.candidate.resolve(), args.sha, args.output.resolve())
