#!/usr/bin/env python3
"""Create a selective main release PR after the Edge checks pass."""
import importlib.util
import fnmatch
import json
import os
import re
import shlex
from pathlib import Path
import subprocess
import tempfile

PROMOTED_PUBLIC_FILES = {'README.md', 'LICENSE'}
RETIRED_MAIN_FILES = {'ROADMAP.md'}
REQUIRED = {'Dockerfile', 'cmd/gameshelf/main.go', 'web/embed.go', 'go.mod', 'docker-compose.yml', 'LICENSE', 'README.md'}


def git(root, *args):
    return subprocess.check_output(['git', '-C', str(root), *args], text=True).strip()


def entries(root):
    result = {}
    for line in git(root, 'ls-tree', '-r', 'HEAD').splitlines():
        metadata, path = line.split('\t')
        mode, kind, sha = metadata.split()
        result[path] = {'path': path, 'mode': mode, 'type': kind, 'sha': sha}
    return result


def is_application_path(path):
    """Production code and assets only; fixture servers stay on Edge."""
    if not path or path.startswith('/') or any(part in {'', '.', '..'} for part in path.split('/')):
        return False
    if re.search(r'(^|/)(tests?|fixtures?)(/|[._-])|[._](test|spec)[._]', path, re.I):
        return False
    if path in {'Dockerfile', 'go.mod', 'go.sum', 'docker-compose.yml', 'web/embed.go',
                'connectors/rclone/go.mod', 'connectors/rclone/go.sum',
                'connectors/rclone/notices/main.go', 'native/network-nfs.c'}:
        return True
    if re.fullmatch(r'(cmd/gameshelf|connectors/rclone)/[a-zA-Z][a-zA-Z0-9_]*\.go', path):
        return path != 'connectors/rclone/servers.go'
    return bool(path.startswith(('web/', 'images/'))
                and Path(path).suffix.lower() in {'.js', '.css', '.html', '.png', '.jpg', '.jpeg', '.svg', '.gif', '.webp', '.ico', '.woff', '.woff2'})


def is_promoted_path(path):
    """Approved application paths plus public README and LICENSE promoted to main."""
    if path.startswith('.github/') or path == '.gitignore':
        return False
    return is_application_path(path) or path in PROMOTED_PUBLIC_FILES


def is_retired_main_path(path):
    """Legacy main-only paths removed when promoting the cmd/gameshelf layout."""
    return path in RETIRED_MAIN_FILES or bool(
        re.fullmatch(r'[a-zA-Z][a-zA-Z0-9_]*\.go', path) and not path.endswith('_test.go'))


def production(path, guard):
    return is_promoted_path(path)


def plan(main, edge, version, guard, reissue=False):
    if not guard.STABLE.fullmatch(version):
        raise ValueError('Use a stable version such as v2.2.0.')
    if not REQUIRED.issubset(edge):
        raise ValueError('Edge is missing a required application file.')
    note = f'.github/release-notes/{version}.md'
    if reissue and note not in main:
        raise ValueError('Reissue requires existing stable notes on main.')
    if note in main and not reissue:
        raise ValueError('These version notes already exist on main; choose a new version.')
    selected = {path for path in edge if production(path, guard)}
    removed = {path for path in main if (production(path, guard) and path not in edge)
               or is_retired_main_path(path)}
    final_paths = (set(main) - removed) | selected | {note}
    guard.validate_public_paths(sorted(final_paths))
    for path in selected:
        if edge[path]['type'] != 'blob' or edge[path]['mode'] not in {'100644', '100755'}:
            raise ValueError(f'Production source must be a regular file: {path}')
    changes = [edge[path] for path in sorted(selected) if main.get(path) != edge[path]]
    changes += [{**main[path], 'sha': None} for path in sorted(removed)]
    return changes


def validate_build_inputs(dockerfile, paths):
    """Check local COPY inputs against the candidate, never the Edge workspace."""
    paths = set(paths)
    for line in dockerfile.replace('\\\n', ' ').splitlines():
        words = shlex.split(line, comments=True)
        if not words or words[0].upper() != 'COPY' or any(w.startswith('--from=') for w in words):
            continue
        for source in words[1:-1]:
            if source.startswith('--'):
                raise ValueError('Unsupported COPY option in production preflight: ' + source)
            source = source.removeprefix('./').rstrip('/')
            if not any(path == source or path.startswith(source + '/') or fnmatch.fnmatchcase(path, source)
                       for path in paths):
                raise ValueError('Promoted tree is missing Docker COPY input: ' + source)


def candidate_paths(main, changes):
    paths = set(main)
    for change in changes:
        if change['sha'] is None:
            paths.discard(change['path'])
        else:
            paths.add(change['path'])
    return paths


def api(path, payload):
    with tempfile.NamedTemporaryFile(mode='w', suffix='.json') as body:
        json.dump(payload, body)
        body.flush()
        data = subprocess.check_output(['gh', 'api', '--method', 'POST', path, '--input', body.name], text=True)
    return json.loads(data) if data.strip() else {}


def draft_note_change(public, version, repo):
    note = f'.github/release-notes/{version}.md'
    template = (public / '.github/release-notes/TEMPLATE.md').read_text()
    blob = api(f'repos/{repo}/git/blobs', {'content': template, 'encoding': 'utf-8'})
    return {'path': note, 'mode': '100644', 'type': 'blob', 'sha': blob['sha']}


def main():
    if os.environ['GITHUB_REF'] != 'refs/heads/edge':
        raise ValueError('Promotion must run from Edge.')
    edge, public = Path('tooling'), Path('public')
    spec = importlib.util.spec_from_file_location('main_release', public / '.github/scripts/release.py')
    guard = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(guard)
    if not hasattr(guard, 'validate_public_paths'):
        raise ValueError('Install the maintainer-folder cleanup on main before promotion.')
    version, source = os.environ['PROMOTE_VERSION'], os.environ['GITHUB_SHA']
    if git(edge, 'rev-parse', 'HEAD') != source:
        raise ValueError('Promotion source differs from the tested Edge commit.')
    public_entries, edge_entries = entries(public), entries(edge)
    reissue = os.environ.get('REISSUE_VERSION') == 'true'
    changes = plan(public_entries, edge_entries, version, guard, reissue=reissue)
    validate_build_inputs((edge / 'Dockerfile').read_text(), candidate_paths(public_entries, changes))
    repo = os.environ['GITHUB_REPOSITORY']
    note = f'.github/release-notes/{version}.md'
    if not reissue:
        changes.append(draft_note_change(public, version, repo))
    base = git(public, 'rev-parse', 'HEAD')
    tree = api(f'repos/{repo}/git/trees', {'base_tree': git(public, 'rev-parse', 'HEAD^{tree}'), 'tree': changes})
    commit = api(f'repos/{repo}/git/commits', {'message': f'Prepare GameShelf {version} from Edge {source[:12]}',
                                             'tree': tree['sha'], 'parents': [base]})
    branch = f'release/{version}-{os.environ["GITHUB_RUN_ID"]}-{os.environ["GITHUB_RUN_ATTEMPT"]}'
    api(f'repos/{repo}/git/refs', {'ref': f'refs/heads/{branch}', 'sha': commit['sha']})
    paths = '\n'.join(f'- `{entry["path"]}`' for entry in changes)
    notes_action = ('preserves the existing stable notes for this explicitly requested reissue'
                    if reissue else 'creates draft stable release notes from main’s template')
    body = (f'Promote the application tested at Edge commit `{source}` for planned GameShelf {version}. '
            'This does not create a version tag or publish a release.\n\n'
            'This branch starts from main, copies approved application paths, Docker Compose, README.md, and LICENSE, '
            f'and {notes_action}. '
            "Main's workflows, release helpers, and existing release notes are retained. Tests, fixtures, Edge notes, "
            'roadmap, and top-level docs/scripts are excluded.\n\nChanged paths:\n\n' + paths + '\n\n'
            f'Edge verification: https://github.com/{repo}/actions/runs/{os.environ["GITHUB_RUN_ID"]}\n\n'
            f'Review and update `{note}` on this draft branch, review the application changes, then merge. '
            'The stable release Action will reject unfinished notes. After merge, run it from main with this version.')
    pr = api(f'repos/{repo}/pulls', {'title': f'Release {version}: promote tested application from Edge',
                                    'head': branch, 'base': 'main', 'draft': True, 'body': body})
    # Explicitly validate the automation-created PR without relying on PR events.
    # check_only skips all stable verification/publication jobs.
    api(f'repos/{repo}/actions/workflows/release.yml/dispatches',
        {'ref': branch, 'inputs': {'version': version, 'check_only': True}})
    with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as summary:
        summary.write(f'\nDraft release PR: {pr["html_url"]}\n\n{paths}\n')


if __name__ == '__main__':
    main()
