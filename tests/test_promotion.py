"""Selective release promotion must never copy the Edge harness into main."""
import importlib.util
import re
import os
import posixpath
import subprocess
import unicodedata
from html import unescape
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from urllib.parse import unquote, urlsplit

promotion_script = Path(__file__).parents[1] / '.github/scripts/promote.py'
if not promotion_script.is_file():
    raise unittest.SkipTest('Edge promotion checks run from the Edge tooling checkout')
spec = importlib.util.spec_from_file_location('promote', promotion_script)
promote = importlib.util.module_from_spec(spec)
spec.loader.exec_module(promote)


def entry(path, sha='a' * 40):
    return {'path': path, 'mode': '100644', 'type': 'blob', 'sha': sha}


def documentation_text(text):
    """Ignore fenced examples and inline code when finding rendered links."""
    text = re.sub(r'^(`{3,}|~{3,})[^\n]*\n.*?^\1[^\n]*$', '', text, flags=re.M | re.S)
    return re.sub(r'(`+).*?\1', '', text)


def local_document_links(text):
    text = documentation_text(text)
    targets = re.findall(r'!?\[(?:[^\[\]]|\[[^\]]*\])*\]\((<[^>]+>|(?:[^\s()]|\([^()]*\))+)(?:\s+"[^"]*")?\)', text)
    targets += re.findall(r'^\s{0,3}\[[^\]]+\]:\s*(<[^>]+>|\S+)', text, re.M)
    targets += re.findall(r'\b(?:src|href)=["\']([^"\']+)["\']', text)
    for target in targets:
        url = urlsplit(unescape(target.strip('<>')))
        if not url.scheme and not url.netloc:
            yield unquote(url.path), unquote(url.fragment)


def document_anchors(text):
    text = re.sub(r'^(`{3,}|~{3,})[^\n]*\n.*?^\1[^\n]*$', '', text, flags=re.M | re.S)
    anchors, counts = set(), {}
    for heading in re.findall(r'^ {0,3}#{1,6}\s+(.+?)(?:\s+#+)?\s*$', text, re.M):
        heading = re.sub(r'<[^>]*>', '', unescape(heading)).lower()
        slug = ''.join(c for c in heading if c in '-_ ' or unicodedata.category(c)[0] in 'LN').replace(' ', '-')
        count = counts.get(slug, 0)
        counts[slug] = count + 1
        anchors.add(f'{slug}-{count}' if count else slug)
    anchors.update(re.findall(r'\b(?:id|name)=["\']([^"\']+)["\']', text))
    return anchors


def documentation_errors(root, paths):
    """Resolve against the supplied tree, with case-sensitive Git path spelling."""
    paths = set(paths)
    errors = []
    for source in sorted(p for p in paths if p.endswith('.md')):
        for target, fragment in local_document_links((root / source).read_text(encoding='utf-8')):
            resolved = posixpath.normpath(posixpath.join(posixpath.dirname(source), target)) if target else source
            if resolved not in paths:
                errors.append(f'{source}: missing {target}')
            elif fragment and resolved.endswith('.md') and fragment not in document_anchors((root / resolved).read_text(encoding='utf-8')):
                errors.append(f'{source}: missing anchor {target}#{fragment}')
    return errors


class DocumentationTests(unittest.TestCase):
    def test_application_readme_help_links_keep_working(self):
        root = Path(__file__).parents[1]
        html = (root / 'web/index.html').read_text(encoding='utf-8')
        anchors = document_anchors((root / 'README.md').read_text(encoding='utf-8'))
        fragments = re.findall(r'https://github.com/ShannonWetnight/GameShelf#([^"\s]+)', html)
        self.assertTrue(fragments)
        for fragment in fragments:
            self.assertIn(fragment, anchors)

    def test_readme_gallery_includes_every_theme_option(self):
        root = Path(__file__).parents[1]
        html = (root / 'web/index.html').read_text(encoding='utf-8')
        selector = re.search(r'<select id="theme-select"[^>]*>(.*?)</select>', html, re.S).group(1)
        themes = re.findall(r'<option value="([^"]+)"', selector)
        readme = (root / 'README.md').read_text(encoding='utf-8')
        for theme in themes:
            image = f'images/themes/{theme}.webp'
            with self.subTest(theme=theme):
                self.assertTrue((root / image).is_file(), image)
                self.assertIn(image, readme)
        self.assertIn('[Theme Gallery](#theme-gallery)', readme)

    def test_public_placeholder_matches_application_artwork(self):
        root = Path(__file__).parents[1]
        self.assertEqual((root / 'images/placeholder.png').read_bytes(),
                         (root / 'web/placeholder.png').read_bytes())

    def test_edge_documentation_links_and_images_resolve(self):
        root = Path(__file__).parents[1]
        paths = subprocess.check_output(['git', '-C', str(root), 'ls-files', '--cached', '--others', '--exclude-standard'], text=True).splitlines()
        paths = [p for p in paths if (root / p).is_file()]
        self.assertEqual(documentation_errors(root, paths), [])

    def test_missing_images_excluded_documents_and_stale_anchors_are_detected(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root / 'README.md').write_text('# Shelf\n![Cover](images/cover.png)\n[Guide](docs/guide.md)\n[Old](#old)\n')
            self.assertEqual(documentation_errors(root, {'README.md'}), [
                'README.md: missing images/cover.png', 'README.md: missing docs/guide.md', 'README.md: missing anchor #old'])

    def test_link_forms_and_examples(self):
        text = ('[Guide](guide.md#setup) ![Art][cover]\n[cover]: images/cover.png\n'
                '<img src="images/other.png"> [Certificate](#client-certificates-mtls)\n'
                '`[Example](missing.md)`\n```md\n[Example](missing.md)\n```\n'
                '[Remote](https://example.com)')
        self.assertEqual(list(local_document_links(text)), [('guide.md', 'setup'), ('', 'client-certificates-mtls'),
                         ('images/cover.png', ''), ('images/other.png', '')])
        self.assertEqual(document_anchors('## Client Certificates (mTLS)\n## Setup\n## Setup\n'),
                         {'client-certificates-mtls', 'setup', 'setup-1'})


class PromotionTests(unittest.TestCase):
    def setUp(self):
        self.note = '.github/release-notes/v2.2.0.md'
        self.main = {p: entry(p) for p in ['Dockerfile', 'go.mod', 'docker-compose.yml', 'LICENSE', 'README.md',
                    'main.go', '.github/RELEASING.md',
                    '.github/scripts/release.py', '.github/scripts/publish.sh', '.github/workflows/edge.yml',
                    '.github/workflows/release.yml', 'ROADMAP.md', 'web/app.js', 'web/old.png']}
        self.edge = {p: entry(p, 'b'*40) for p in [*promote.REQUIRED, self.note,
                    '.github/release-notes/v9.9.9.md', '.github/release-notes/edge.md',
                    '.dockerignore', 'AGENTS.md', 'docs/ROADMAP.md', 'docs/repository-hygiene.md',
                    'docs/RELEASING.md', 'scripts/release.py', 'scripts/docker-smoke.py',
                    'cmd/gameshelf/main_test.go', 'web/embed_test.go', 'tests/example.py',
                    '.github/actions/verify/action.yml', '.github/scripts/promote.py',
                    'web/app.js', 'web/app.test.js', 'web/fixtures/test.png',
                    'images/SETUP-ART.md']}
        self.checked = []
        def validate(paths):
            self.checked.extend(paths)
            if 'tests/bad.py' in paths:
                raise ValueError('Polluted main')
        self.guard = SimpleNamespace(STABLE=re.compile(r'v[0-9]+\.[0-9]+\.[0-9]+'),
                    is_public_path=lambda p: p not in {'web/app.test.js', 'web/fixtures/test.png'},
                    validate_public_paths=validate)

    def test_only_application_and_selected_notes_are_changed(self):
        changes = promote.plan(self.main, self.edge, 'v2.2.0', self.guard)
        expected = set(promote.REQUIRED) | {'web/app.js', 'web/old.png', 'main.go', 'ROADMAP.md'}
        self.assertEqual({e['path'] for e in changes}, expected)
        self.assertEqual(next(e for e in changes if e['path']=='web/old.png')['sha'], None)
        self.assertIsNone(next(e for e in changes if e['path'] == 'main.go')['sha'])
        self.assertIn('.github/scripts/release.py', self.checked)
        self.assertIn('cmd/gameshelf/main.go', self.checked)
        self.assertIn('web/embed.go', self.checked)
        self.assertIn('README.md', self.checked)
        self.assertIn('LICENSE', self.checked)
        self.assertEqual(next(e for e in changes if e['path'] == 'cmd/gameshelf/main.go')['sha'], 'b' * 40)
        self.assertEqual(next(e for e in changes if e['path'] == 'web/embed.go')['sha'], 'b' * 40)
        self.assertEqual(next(e for e in changes if e['path'] == 'README.md')['sha'], 'b' * 40)
        self.assertEqual(next(e for e in changes if e['path'] == 'LICENSE')['sha'], 'b' * 40)
        self.assertIsNone(next(e for e in changes if e['path'] == 'ROADMAP.md')['sha'])
        self.assertNotIn('main.go', self.checked)
        self.assertNotIn('ROADMAP.md', self.checked)
        self.assertNotIn('docs/ROADMAP.md', self.checked)
        self.assertNotIn('docs/repository-hygiene.md', self.checked)
        self.assertNotIn('.dockerignore', self.checked)
        self.assertNotIn('AGENTS.md', self.checked)
        self.assertNotIn('images/SETUP-ART.md', self.checked)
        self.assertNotIn('cmd/gameshelf/main_test.go', self.checked)
        self.assertNotIn('web/embed_test.go', self.checked)
        self.assertNotIn('scripts/release.py', self.checked)
        self.assertNotIn('web/app.test.js', self.checked)
        self.assertNotIn('.github/release-notes/edge.md', self.checked)
        self.assertIn(self.note, self.checked)

    def test_edge_does_not_need_stable_notes_but_requires_application_files(self):
        edge = {k:v for k,v in self.edge.items() if k!=self.note}
        self.assertEqual(promote.plan(self.main, edge, 'v2.2.0', self.guard),
                         promote.plan(self.main, self.edge, 'v2.2.0', self.guard))
        for required_path in ('cmd/gameshelf/main.go', 'web/embed.go'):
            with self.subTest(missing=required_path):
                broken = {k: v for k, v in edge.items() if k != required_path}
                with self.assertRaises(ValueError):
                    promote.plan(self.main, broken, 'v2.2.0', self.guard)

    def test_existing_version_notes_and_invalid_versions_are_rejected(self):
        with self.assertRaises(ValueError):
            promote.plan({**self.main,self.note:entry(self.note)}, self.edge, 'v2.2.0', self.guard)
        with self.assertRaises(ValueError):
            promote.plan(self.main, self.edge, '../notes', self.guard)

    def test_main_guard_checks_the_whole_candidate_tree(self):
        with self.assertRaisesRegex(ValueError, 'Polluted main'):
            promote.plan({**self.main,'tests/bad.py':entry('tests/bad.py')},self.edge,'v2.2.0',self.guard)

    def test_explicit_reissue_preserves_notes_and_selective_boundaries(self):
        main = {**self.main, self.note: entry(self.note)}
        changes = promote.plan(main, self.edge, 'v2.2.0', self.guard, reissue=True)
        self.assertEqual(changes, promote.plan(self.main, self.edge, 'v2.2.0', self.guard))
        self.assertNotIn(self.note, {change['path'] for change in changes})
        with self.assertRaisesRegex(ValueError, 'existing stable notes'):
            promote.plan(self.main, self.edge, 'v2.2.0', self.guard, reissue=True)
        with self.assertRaisesRegex(ValueError, 'Polluted main'):
            promote.plan({**main, 'tests/bad.py': entry('tests/bad.py')}, self.edge,
                         'v2.2.0', self.guard, reissue=True)

    def test_draft_notes_come_from_main_template(self):
        with TemporaryDirectory() as folder:
            public = Path(folder)
            template = public / '.github/release-notes/TEMPLATE.md'
            template.parent.mkdir(parents=True)
            template.write_text('## Changes\n\n- [Describe a change.]\n')
            with patch.object(promote, 'api', return_value={'sha': 'c' * 40}) as api:
                change = promote.draft_note_change(public, 'v2.2.0', 'ShannonWetnight/GameShelf')
            self.assertEqual(change, entry(self.note, 'c' * 40))
            api.assert_called_once_with('repos/ShannonWetnight/GameShelf/git/blobs',
                                        {'content': template.read_text(), 'encoding': 'utf-8'})


class ProductionContractTests(unittest.TestCase):
    def test_modular_application_is_selected(self):
        required = {'cmd/gameshelf/main.go', 'cmd/gameshelf/network.go',
                    'cmd/gameshelf/profiles.go', 'cmd/gameshelf/setup.go',
                    'cmd/gameshelf/restore.go', 'web/embed.go',
                    'connectors/rclone/main.go', 'connectors/rclone/cat.go',
                    'connectors/rclone/go.mod', 'connectors/rclone/go.sum',
                    'connectors/rclone/notices/main.go', 'native/network-nfs.c'}
        for path in required:
            with self.subTest(path=path):
                self.assertTrue(promote.is_application_path(path))

    def test_development_and_unapproved_paths_are_excluded(self):
        for path in ('main.go', 'network.go', 'network_test.go',
                     'cmd/gameshelf/main_test.go', 'cmd/gameshelf/sub/helper.go',
                     'web/embed_test.go', 'web/other.go',
                     'tests/go/main_test.go', 'tests/go/go.mod',
                     'connectors/rclone/cat_test.go', 'connectors/rclone/servers.go',
                     'connectors/rclone/notices/main_test.go', 'connectors/rclone/fixtures/main.go',
                     'connectors/other/main.go', 'native/test.c', 'native/network-nfs-test.c',
                     'scripts/helper.go', 'web/test.js', 'web/foo.spec.js', 'images/fixtures/a.png',
                     'images/SETUP-ART.md', 'docs/ui-polish-guide.md', 'docs/ROADMAP.md',
                     'docs/repository-hygiene.md', 'ROADMAP.md', 'AGENTS.md', '.dockerignore',
                     '.github/workflows/edge.yml', '.github/scripts/release.py', '.gitignore',
                     '../cmd/gameshelf/main.go', 'web/../cmd/gameshelf/main.go', '/cmd/gameshelf/main.go', 'web//app.js'):
            with self.subTest(path=path):
                self.assertFalse(promote.is_application_path(path))
                self.assertFalse(promote.is_promoted_path(path))
        for path in ('README.md', 'LICENSE'):
            with self.subTest(path=path):
                self.assertFalse(promote.is_application_path(path))
                self.assertTrue(promote.is_promoted_path(path))

    def test_deleted_modules_and_connectors_are_removed(self):
        test = PromotionTests()
        test.setUp()
        deleted = {'obsolete.go', 'cmd/gameshelf/obsolete.go', 'connectors/rclone/obsolete.go'}
        test.main.update({p: entry(p) for p in deleted})
        changes = promote.plan(test.main, test.edge, 'v2.2.0', test.guard)
        self.assertEqual({e['path'] for e in changes if e['sha'] is None},
                         deleted | {'main.go', 'web/old.png', 'ROADMAP.md'})

    def test_missing_docker_inputs_fail_before_promotion(self):
        root = Path(__file__).parents[1]
        paths = {p.relative_to(root).as_posix() for p in root.rglob('*')
                 if p.is_file() and promote.is_application_path(p.relative_to(root).as_posix())}
        dockerfile = (root / 'Dockerfile').read_text()
        promote.validate_build_inputs(dockerfile, paths)
        for label, drop in [
            ('cmd/gameshelf/', {p for p in paths if p.startswith('cmd/gameshelf/')}),
            ('web/', {p for p in paths if p.startswith('web/')}),
            ('connectors/rclone/cat.go', {'connectors/rclone/cat.go'}),
            ('connectors/rclone/go.sum', {'connectors/rclone/go.sum'}),
            ('connectors/rclone/notices/main.go', {'connectors/rclone/notices/main.go'}),
            ('native/network-nfs.c', {'native/network-nfs.c'}),
        ]:
            with self.subTest(path=label), self.assertRaisesRegex(ValueError, 'COPY input'):
                promote.validate_build_inputs(dockerfile, paths - drop)

    def test_symlink_or_submodule_sources_are_rejected(self):
        test = PromotionTests()
        test.setUp()
        for mode, kind in [('120000', 'blob'), ('160000', 'commit')]:
            test.edge['cmd/gameshelf/network.go'] = {**entry('cmd/gameshelf/network.go'), 'mode': mode, 'type': kind}
            with self.assertRaisesRegex(ValueError, 'regular file'):
                promote.plan(test.main, test.edge, 'v2.2.0', test.guard)

    def test_verification_overlay_copies_edge_harness_without_touching_promoted_files(self):
        root = Path(__file__).parents[1]
        spec = importlib.util.spec_from_file_location('stage_verification', root / 'scripts/stage-verification.py')
        stage = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(stage)
        with TemporaryDirectory() as folder:
            base = Path(folder)
            tooling = base / 'tooling'
            (tooling / 'cmd/gameshelf').mkdir(parents=True)
            (tooling / 'web').mkdir(parents=True)
            (tooling / 'tests/network-fixture').mkdir(parents=True)
            (tooling / 'scripts').mkdir(parents=True)
            (tooling / 'connectors/rclone').mkdir(parents=True)
            (tooling / 'cmd/gameshelf/main_test.go').write_text('package main\n')
            (tooling / 'web/embed_test.go').write_text('package web\n')
            (tooling / 'tests/network-fixture/Dockerfile').write_text('FROM scratch\n')
            (tooling / 'scripts/verify.py').write_text('print("ok")\n')
            (tooling / 'connectors/rclone/cat_test.go').write_text('package main\n')

            # Current cmd/gameshelf + web/embed.go candidate layout.
            current = base / 'verify-current'
            (current / 'cmd/gameshelf').mkdir(parents=True)
            (current / 'web').mkdir(parents=True)
            (current / 'connectors/rclone').mkdir(parents=True)
            (current / 'cmd/gameshelf/main.go').write_text('candidate cmd main\n')
            (current / 'web/embed.go').write_text('package web\n')
            copied = stage.overlay_harness(tooling, current, promote=promote)
            self.assertIn('cmd/gameshelf/main_test.go', copied)
            self.assertIn('web/embed_test.go', copied)
            self.assertIn('tests/network-fixture/Dockerfile', copied)
            self.assertIn('scripts/verify.py', copied)
            self.assertIn('connectors/rclone/cat_test.go', copied)
            self.assertEqual((current / 'cmd/gameshelf/main.go').read_text(), 'candidate cmd main\n')
            self.assertEqual((current / 'web/embed.go').read_text(), 'package web\n')

            # Legacy root main.go candidate layout must still receive backend Go tests.
            legacy = base / 'verify-legacy'
            legacy.mkdir(parents=True)
            (legacy / 'main.go').write_text('legacy main\n')
            copied_legacy = stage.overlay_harness(tooling, legacy, promote=promote)
            self.assertIn('main_test.go', copied_legacy)
            self.assertTrue((legacy / 'main_test.go').is_file())
            self.assertEqual((legacy / 'main.go').read_text(), 'legacy main\n')
            self.assertNotIn('web/embed_test.go', copied_legacy)

            # Every suite is required when its production package is present.
            for rel, message in [('cmd/gameshelf/main_test.go', 'backend Go tests'),
                                 ('web/embed_test.go', 'web embed tests'),
                                 ('connectors/rclone/cat_test.go', 'required test file')]:
                source = tooling / rel
                content = source.read_bytes()
                source.unlink()
                try:
                    with self.subTest(path=rel), self.assertRaisesRegex(ValueError, message):
                        stage.overlay_harness(tooling, current, promote=promote)
                finally:
                    source.write_bytes(content)
            (current / 'web/embed.go').unlink()
            with self.assertRaisesRegex(ValueError, 'missing web/embed.go'):
                stage.overlay_harness(tooling, current, promote=promote)
            (current / 'web/embed.go').write_text('package web\n')

            # Missing or ambiguous layouts must fail closed rather than silently dropping Go tests.
            empty = base / 'verify-empty'
            empty.mkdir(parents=True)
            with self.assertRaisesRegex(ValueError, 'missing package main'):
                stage.overlay_harness(tooling, empty, promote=promote)

            ambiguous = base / 'verify-ambiguous'
            (ambiguous / 'cmd/gameshelf').mkdir(parents=True)
            (ambiguous / 'cmd/gameshelf/main.go').write_text('cmd main\n')
            (ambiguous / 'main.go').write_text('root main\n')
            with self.assertRaisesRegex(ValueError, 'ambiguous package main'):
                stage.overlay_harness(tooling, ambiguous, promote=promote)

            # Protect both current and retired production paths in legacy candidates.
            for rel in ('README.md', 'main.go', 'network.go', 'ROADMAP.md'):
                (tooling / rel).write_text('overlay content\n')
                with self.subTest(path=rel), patch.object(stage, 'OVERLAY_FILES', (rel,)):
                    with self.assertRaisesRegex(ValueError, 'never overwrite promoted path'):
                        stage.overlay_harness(tooling, legacy, promote=promote)
                self.assertEqual((legacy / 'main.go').read_text(), 'legacy main\n')


@unittest.skipIf((Path(__file__).parents[1] / '.github/scripts/release.py').is_file(),
                 'Edge-only repository layout guard')
class RepositoryLayoutTests(unittest.TestCase):
    APPROVED_ROOT_FILES = {
        '.dockerignore', '.gitignore', 'AGENTS.md', 'Dockerfile',
        'LICENSE', 'README.md', 'docker-compose.yml', 'go.mod', 'go.sum',
    }
    REQUIRED_ROOT_FILES = {
        '.gitignore', 'AGENTS.md', 'Dockerfile', 'LICENSE',
        'README.md', 'docker-compose.yml', 'go.mod',
    }
    APPROVED_ROOT_DIRS = {
        '.github', 'cmd', 'connectors', 'docs', 'images',
        'native', 'scripts', 'tests', 'web',
    }

    def repo_files(self):
        root = Path(__file__).parents[1]
        if (root / '.git').exists():
            listed = subprocess.check_output(
                ['git', '-C', str(root), 'ls-files', '--cached', '--others', '--exclude-standard'],
                text=True,
            ).splitlines()
        else:
            # git archive has no repository metadata; never inherit an enclosing checkout.
            listed = []
            for directory, dirs, names in os.walk(root):
                dirs[:] = [d for d in dirs if d not in {'.git', 'reports', 'dist', '__pycache__'}]
                listed.extend((Path(directory) / name).relative_to(root).as_posix() for name in names)
        return root, sorted({p for p in listed if (root / p).is_file()})

    def test_archive_inventory_does_not_inherit_enclosing_git_checkout(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'cmd/gameshelf').mkdir(parents=True)
            (root / 'reports').mkdir()
            (root / 'go.mod').write_text('module gameshelf\n')
            (root / 'cmd/gameshelf/main.go').write_text('package main\n')
            (root / 'reports/debug.log').write_text('ignored\n')
            with patch.dict(globals(), __file__=str(root / 'tests/test_promotion.py')), \
                    patch.object(subprocess, 'check_output', side_effect=AssertionError('archive must not invoke git')):
                observed_root, files = self.repo_files()
            self.assertEqual(observed_root, root)
            self.assertEqual(files, ['cmd/gameshelf/main.go', 'go.mod'])

    def test_root_layout_matches_ownership_map_and_retires_legacy_paths(self):
        root, files = self.repo_files()
        root_files = {p for p in files if '/' not in p}
        root_dirs = {p.split('/', 1)[0] for p in files if '/' in p}

        self.assertTrue(self.REQUIRED_ROOT_FILES <= root_files, sorted(self.REQUIRED_ROOT_FILES - root_files))
        self.assertEqual(root_files - self.APPROVED_ROOT_FILES, set(),
                         f'Unexpected root files: {sorted(root_files - self.APPROVED_ROOT_FILES)}')
        self.assertEqual(root_dirs - self.APPROVED_ROOT_DIRS, set(),
                         f'Unexpected top-level directories: {sorted(root_dirs - self.APPROVED_ROOT_DIRS)}')
        self.assertFalse(any(p.endswith('.go') for p in root_files),
                         'Production and test Go files belong under cmd/gameshelf/, web/, or connectors/rclone/.')

        # Retired layout paths must stay absent.
        self.assertFalse(any(p.startswith('tests/go/') for p in files), 'tests/go/ is retired')
        self.assertNotIn('scripts/go-test.sh', files)
        self.assertNotIn('ROADMAP.md', files)

        # Required layout anchors must exist.
        self.assertIn('cmd/gameshelf/main.go', files)
        self.assertIn('web/embed.go', files)
        self.assertIn('web/embed_test.go', files)
        self.assertIn('docs/ROADMAP.md', files)
        self.assertIn('docs/repository-hygiene.md', files)
        self.assertTrue(any(p.startswith('cmd/gameshelf/') and p.endswith('_test.go') for p in files))

        # Only web/embed.go and web/embed_test.go are allowed as Go files under web/.
        web_go = {p for p in files if p.startswith('web/') and p.endswith('.go')}
        self.assertEqual(web_go, {'web/embed.go', 'web/embed_test.go'})

        # If .dockerignore is present, it must never hide required build or fixture inputs.
        dockerignore = root / '.dockerignore'
        if dockerignore.is_file():
            patterns = [line.strip().rstrip('/') for line in dockerignore.read_text().splitlines()
                        if line.strip() and not line.strip().startswith('#') and not line.strip().startswith('!')]
            required_context_inputs = (
                'go.mod', 'cmd/gameshelf/main.go', 'web/embed.go', 'web/index.html',
                'native/network-nfs.c', 'connectors/rclone/go.mod', 'connectors/rclone/servers.go',
                'connectors/rclone/go.sum', 'connectors/rclone/main.go', 'connectors/rclone/cat.go',
                'connectors/rclone/notices/main.go', 'web/profile-avatars/cosmic-fox.webp',
                'tests/connector-builder.Dockerfile',
            )
            for rel in required_context_inputs:
                parts = rel.split('/')
                for pat in patterns:
                    if pat == rel or pat == parts[0] or rel.startswith(pat + '/') or promote.fnmatch.fnmatchcase(rel, pat):
                        self.fail(f'.dockerignore pattern {pat!r} hides required Docker context input {rel!r}')


@unittest.skipUnless(Path(os.environ.get('PUBLIC_RELEASE_SCRIPT', '')).is_file(),
                     'Requires an existing main release guard checkout')
class ProjectedTreeTests(unittest.TestCase):
    def test_real_candidate_contains_all_production_sources_and_retains_main_tooling(self):
        root = Path(__file__).parents[1]
        public = Path(os.environ['PUBLIC_RELEASE_SCRIPT']).resolve().parents[2]
        spec = importlib.util.spec_from_file_location('check_promotion', root / 'scripts/check-promotion.py')
        check = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(check)
        with TemporaryDirectory() as folder:
            output = Path(folder) / 'candidate'
            paths = check.materialize(public, output)
            tracked = subprocess.check_output(['git', '-C', str(root), 'ls-files', '--cached', '--others', '--exclude-standard'], text=True).splitlines()
            tracked = [p for p in tracked if (root / p).is_file()]
            # Derive expected production files independently of the planner's selection.
            expected = {p for p in tracked if p.startswith('cmd/gameshelf/') and p.count('/') == 2
                        and p.endswith('.go') and not p.endswith('_test.go')}
            expected |= {'web/embed.go', 'connectors/rclone/main.go', 'connectors/rclone/cat.go',
                         'connectors/rclone/go.mod', 'connectors/rclone/go.sum',
                         'connectors/rclone/notices/main.go', 'native/network-nfs.c',
                         'Dockerfile', 'docker-compose.yml', 'go.mod', 'README.md', 'LICENSE'}
            self.assertTrue(expected <= paths, sorted(expected - paths))
            self.assertFalse(any('/' not in p and p.endswith('.go') for p in paths))
            self.assertFalse(any(p.endswith('_test.go') or p.startswith(('tests/', 'scripts/', 'reports/', 'docs/'))
                                 or p in {'AGENTS.md', '.dockerignore'} for p in paths))
            self.assertNotIn('connectors/rclone/servers.go', paths)
            self.assertNotIn('images/SETUP-ART.md', paths)
            self.assertNotIn('ROADMAP.md', paths)
            for path in ('README.md', 'LICENSE'):
                self.assertEqual((output / path).read_bytes(), (root / path).read_bytes())
            # Public artwork and app images must survive selection and copying unchanged.
            images = {p for p in tracked if promote.is_application_path(p) and p.startswith(('images/', 'web/'))
                      and Path(p).suffix.lower() in {'.png', '.jpg', '.jpeg', '.svg', '.gif', '.webp', '.ico'}}
            self.assertTrue(images <= paths, sorted(images - paths))
            for path in sorted(images):
                with self.subTest(image=path):
                    self.assertEqual((output / path).read_bytes(), (root / path).read_bytes())
            self.assertEqual(documentation_errors(output, paths), [])
            for path in ('.github/scripts/release.py', '.github/scripts/publish.sh', '.github/workflows/edge.yml', '.github/workflows/release.yml'):
                if (public / path).is_file():
                    self.assertEqual((output / path).read_bytes(), (public / path).read_bytes())
            guard = check.load('candidate_guard', output / '.github/scripts/release.py')
            guard.validate_public_paths(paths)
            for path in tracked:
                self.assertEqual(promote.is_application_path(path), guard.is_application_path(path), path)
