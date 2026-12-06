#!/usr/bin/env bash
set -euo pipefail
case "$1" in
  unit)
    if [[ -f cmd/gameshelf/main.go && -f main.go ]]; then
      echo "Ambiguous package main layout: both cmd/gameshelf/main.go and main.go exist." >&2
      exit 1
    elif [[ -f cmd/gameshelf/main.go ]]; then
      app_pkg=./cmd/gameshelf
    elif [[ -f main.go ]]; then
      app_pkg=.
    else
      echo "Backend Go entrypoint is missing (expected cmd/gameshelf/main.go or main.go)." >&2
      exit 1
    fi
    common=(--rm --user 10002:10003 --env HOME=/tmp --env GOCACHE=/cache/build --env GOMODCACHE=/cache/mod
      --mount "type=bind,src=$CI_CACHE_ROOT/go,dst=/cache"
      --mount "type=bind,src=$PWD,dst=/src,readonly" --workdir /src --entrypoint sh)
    docker run "${common[@]}" --env "APP_PKG=$app_pkg" gameshelf:builder -ec '
      test_count=$(go list -f "{{len .TestGoFiles}}" "$APP_PKG")
      [ "${test_count:-0}" -gt 0 ] || { echo "Backend Go tests are missing in $APP_PKG" >&2; exit 1; }
      if [ "$APP_PKG" = ./cmd/gameshelf ]; then
        [ -f web/embed.go ] || { echo "Candidate cmd/gameshelf layout is missing web/embed.go" >&2; exit 1; }
        web_test_count=$(go list -f "{{len .TestGoFiles}}" ./web)
        [ "${web_test_count:-0}" -gt 0 ] || { echo "Web embed tests are missing in ./web" >&2; exit 1; }
      fi
      go vet ./...
      go test -v ./...
    '
    if [[ -f cmd/gameshelf/network.go || -f network.go || -d connectors/rclone ]]; then
      docker run "${common[@]}" gameshelf:builder -ec '
        cd connectors/rclone
        test_count=$(go list -f "{{len .TestGoFiles}}" .)
        [ "${test_count:-0}" -gt 0 ] || { echo "Connector Go tests are missing" >&2; exit 1; }
        go vet ./...
        go test -v ./...
      '
    fi
    # Reuse the same compiler cache for the host's live browser integration binary.
    chmod a+rwx reports
    docker run "${common[@]}" --env CGO_ENABLED=0 --env "APP_PKG=$app_pkg" \
      --mount "type=bind,src=$PWD/reports,dst=/src/reports" \
      gameshelf:builder -ec 'go test -c -o reports/gameshelf-tests "$APP_PKG"'
    GAMESHELF_LIVE_PROFILES=1 ./reports/gameshelf-tests -test.run '^TestFamilyProfilesLiveBrowser$' -test.v
    rm reports/gameshelf-tests
    bash "$GITHUB_WORKSPACE/tooling/tests/test-publish-edge.sh"
    PUBLIC_RELEASE_SCRIPT="$GITHUB_WORKSPACE/candidate/.github/scripts/release.py" \
      python3 -m unittest discover -s "$GITHUB_WORKSPACE/tooling/tests" -p 'test_*.py' -v
    ;;
  browser)
    for file in web/*.js tests/*.cjs; do node --check "$file"; done
    # Discover every suite, including newly added profile regressions, without a hand-maintained list.
    node tests/browser-pool.cjs -- node --test --test-concurrency=1 tests/*.test.cjs
    ;;
  containers) python3 -u scripts/docker-smoke.py gameshelf:candidate ;;
  network)
    python3 -u scripts/network-smoke.py gameshelf:candidate
    python3 -u scripts/network-containment.py gameshelf:candidate --report reports/network-containment.json
    python3 -u scripts/network-containment.py gameshelf:candidate --server-boundary --report reports/network-server-boundary.json
    ;;
  smb) python3 -u scripts/smb-write-smoke.py gameshelf:candidate ;;
  scan) bash scripts/scan.sh ;;
  *) echo "Unknown verification lane: $1" >&2; exit 1 ;;
esac
