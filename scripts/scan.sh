#!/usr/bin/env bash
set -euo pipefail
scanner=ghcr.io/aquasecurity/trivy:0.77.0
targets=("$@")
if [[ ${#targets[@]} -eq 0 ]]; then targets=(candidate builder); fi
for target in "${targets[@]}"; do [[ "$target" == candidate || "$target" == builder ]]; done
export SCAN_TARGETS="${targets[*]}"
mkdir -p reports
docker pull "$scanner"
docker image inspect "$scanner" > reports/scanner-image.json
blocked=0
for target in "${targets[@]}"; do
  # A scanner/database failure fails closed. The Python gate below also blocks
  # HIGH/CRITICAL findings without a published fix. Save all severities for review.
  if ! docker run --rm \
    --mount type=bind,src=/var/run/docker.sock,dst=/var/run/docker.sock \
    --mount "type=bind,src=$PWD/reports,dst=/reports" \
    --mount type=volume,src=gameshelf-trivy-cache,dst=/root/.cache/trivy \
    "$scanner" image --image-src docker --scanners vuln --detection-priority comprehensive \
    --list-all-pkgs \
    --format json --output "/reports/$target.json" "gameshelf:$target"; then
    blocked=1
  fi
done
python3 - <<'PY'
import collections, json, os, pathlib
blocked = False
with open(os.environ['GITHUB_STEP_SUMMARY'], 'a') as summary:
    for target in os.environ['SCAN_TARGETS'].split():
        data = json.loads(pathlib.Path(f'reports/{target}.json').read_text())
        if any(pathlib.Path(p).exists() for p in ('cmd/gameshelf/network.go', 'network.go', 'connectors/rclone/go.mod')):
            assert any(result.get('Type') == 'gobinary' and result.get('Target', '').endswith('/rclone')
                       for result in data.get('Results', [])), 'rclone embedded dependencies were not scanned'
        if target == 'candidate' and pathlib.Path('native/network-nfs.c').exists():
            versions = sorted({package['Version'] for result in data.get('Results', [])
                               for package in result.get('Packages', []) if package.get('Name') == 'libnfs'})
            assert versions, 'Native libnfs dependency is missing from the image inventory'
            summary.write(f'### Native NFS library\n\nlibnfs: {", ".join(versions)}\n\n')
        counts = collections.Counter(v['Severity'] for result in data.get('Results', [])
                                     for v in result.get('Vulnerabilities', []))
        summary.write(f'### {target} vulnerability scan\n\n{dict(counts)}\n\n')
        blocked |= bool(counts['HIGH'] or counts['CRITICAL'])
if blocked:
    raise SystemExit('HIGH/CRITICAL findings block publication; see verification artifact.')
PY
test "$blocked" -eq 0
