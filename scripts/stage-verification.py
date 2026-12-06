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

    def copy_path(src, dst_rel):
        if promote.is_promoted_path(dst_rel) or promote.is_retired_main_path(dst_rel):
            raise ValueError(f'Verification overlay must never overwrite promoted path: {dst_rel}')
        dst = output / dst_rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        copied.append(dst_rel)

    def copy_file(rel_posix):
        copy_path(tooling / rel_posix, rel_posix)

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
        if (output / Path(rel_posix).parent).is_dir():
            if not src.is_file():
                raise ValueError(f'Edge harness is missing required test file: {rel_posix}')
            copy_file(rel_posix)

    backend_tests = sorted(p for p in (tooling / 'cmd/gameshelf').glob('*_test.go') if p.is_file())
    if not backend_tests:
        raise ValueError('Edge harness is missing backend Go tests in cmd/gameshelf.')

    has_cmd_main = (output / 'cmd/gameshelf/main.go').is_file()
    has_root_main = (output / 'main.go').is_file()
    if has_cmd_main and has_root_main:
        raise ValueError('Candidate has ambiguous package main layout: both cmd/gameshelf/main.go and main.go exist.')
    if has_cmd_main:
        if not (output / 'web/embed.go').is_file():
            raise ValueError('Candidate cmd/gameshelf layout is missing web/embed.go.')
        for src in backend_tests:
            copy_path(src, f'cmd/gameshelf/{src.name}')
        web_tests = sorted(p for p in (tooling / 'web').glob('*_test.go') if p.is_file())
        if not web_tests:
            raise ValueError('Edge harness is missing web embed tests in web/.')
        for src in web_tests:
            copy_path(src, f'web/{src.name}')
    elif has_root_main:
        # Preserve verification of older main commits that still keep package main at root.
        for src in backend_tests:
            copy_path(src, src.name)
    else:
        raise ValueError('Candidate is missing package main (expected cmd/gameshelf/main.go or main.go).')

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
