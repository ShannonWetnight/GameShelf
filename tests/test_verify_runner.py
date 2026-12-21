"""Independent lanes are bounded, retained on failure, and required for success."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('verify', Path(__file__).parents[1] / 'scripts/verify.py')
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)


class VerifyRunnerTests(unittest.TestCase):
    def test_demo_publication_rejects_development_refs(self):
        workflow = (Path(__file__).parents[1] / '.github/workflows/demo-deploy.yml').read_text()
        start = workflow.index('          set -euo pipefail')
        end = workflow.index('      - uses:', start)
        script = '\n'.join(line[10:] for line in workflow[start:end].splitlines())
        bash = 'bash' if os.name == 'posix' else r'C:\Program Files\Git\bin\bash.exe'
        if os.name != 'posix' and not Path(bash).exists():
            self.skipTest('Git Bash required to exercise workflow validation')
        with tempfile.TemporaryDirectory() as directory:
            for ref in ('main', 'edge', 'v2.2.0', 'untrusted'):
                for dry_run in ('true', 'false'):
                    env = dict(os.environ, SOURCE_REF=ref, DRY_RUN=dry_run,
                               GITHUB_REPOSITORY='ShannonWetnight/GameShelf',
                               WORKFLOW_REF='ShannonWetnight/GameShelf/.github/workflows/demo-deploy.yml@refs/heads/edge',
                               GITHUB_EVENT_NAME='workflow_dispatch', GITHUB_REF='refs/heads/edge',
                               GITHUB_OUTPUT=(Path(directory) / 'output').as_posix())
                    result = subprocess.run([bash, '-c', script], env=env, capture_output=True, text=True)
                    allowed = ref == 'main' or (dry_run == 'true' and ref in ('edge', 'v2.2.0'))
                    self.assertEqual(result.returncode == 0, allowed, (ref, dry_run, result.stderr))

    def setUp(self):
        # Simulated failures must not appear in the real Actions summary.
        env = patch.dict(os.environ, GITHUB_STEP_SUMMARY='')
        env.start()
        self.addCleanup(env.stop)

    def test_verify_lane_uses_native_go_packages_and_guards_empty_suites(self):
        lane_script = (Path(__file__).parents[1] / 'scripts/verify-lane.sh').read_text()
        self.assertNotIn('scripts/go-test.sh', lane_script)
        self.assertNotIn('tests/go', lane_script)
        self.assertIn('cmd/gameshelf/main.go', lane_script)
        self.assertIn('go list -f "{{len .TestGoFiles}}" "$APP_PKG"', lane_script)
        self.assertIn('go list -f "{{len .TestGoFiles}}" ./web', lane_script)
        self.assertIn('go vet ./...', lane_script)
        self.assertIn('go test -v ./...', lane_script)

    @unittest.skipUnless(os.name == 'posix', 'Verification lane uses the CI POSIX shell')
    def test_unit_lane_rejects_missing_and_ambiguous_layouts_before_docker(self):
        script = Path(__file__).parents[1] / 'scripts/verify-lane.sh'
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            for state, message in [('missing', 'entrypoint is missing'), ('ambiguous', 'Ambiguous package main')]:
                if state == 'ambiguous':
                    (root / 'cmd/gameshelf').mkdir(parents=True)
                    (root / 'cmd/gameshelf/main.go').write_text('package main\n')
                    (root / 'main.go').write_text('package main\n')
                result = subprocess.run(['bash', str(script), 'unit'], cwd=root, capture_output=True, text=True)
                self.assertNotEqual(result.returncode, 0, state)
                self.assertIn(message, result.stderr)
                self.assertNotIn('docker', result.stderr)

    def test_failed_lane_does_not_skip_other_gates_and_every_result_is_recorded(self):
        with tempfile.TemporaryDirectory() as directory:
            reports = Path(directory)
            commands = {'fail': [sys.executable, '-c', 'print("failed gate");raise SystemExit(1)'],
                        'pass': [sys.executable, '-c', 'print("passed gate")'],
                        'scan': [sys.executable, '-c', 'print("scan still ran")']}
            self.assertFalse(verify.run_lanes(commands, reports, workers=2))
            data = json.loads((reports / 'verification-timings.json').read_text())
            self.assertEqual([item['exit_code'] for item in data], [1, 0, 0])
            self.assertIn('scan still ran', (reports / 'scan-checks.log').read_text())

    def test_success_requires_all_lanes(self):
        with tempfile.TemporaryDirectory() as directory:
            self.assertTrue(verify.run_lanes({'one': [sys.executable, '-c', 'print("ok")']}, Path(directory)))

    def test_missing_command_is_a_recorded_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            reports = Path(directory)
            self.assertFalse(verify.run_lanes({'missing': [str(reports / 'no-such-command')]}, reports))
            self.assertEqual(json.loads((reports / 'verification-timings.json').read_text())[0]['exit_code'], 127)

    def test_independent_checks_overlap_but_never_exceed_two_processes(self):
        with tempfile.TemporaryDirectory() as directory:
            reports = Path(directory)
            events = reports / 'events'
            code = ('import os,sys,time;'
                    'f=os.open(sys.argv[1],os.O_WRONLY|os.O_CREAT|os.O_APPEND,0o600);'
                    'os.write(f,b"start\\n");time.sleep(.2);os.write(f,b"end\\n");os.close(f)')
            commands = {str(n): [sys.executable, '-c', code, str(events)] for n in range(4)}
            self.assertTrue(verify.run_lanes(commands, reports))
            active = maximum = 0
            for event in events.read_text().splitlines():
                active += 1 if event == 'start' else -1
                maximum = max(active, maximum)
            self.assertEqual(active, 0)
            self.assertEqual(maximum, 2)


if __name__ == '__main__':
    unittest.main()
