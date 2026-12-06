#!/bin/sh
# Run Go vet/test against root package main using tests/go/*_test.go via Go's
# native -overlay mechanism. This keeps Go test files out of the repository
# root without restructuring production packages or duplicating source files.
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
test_dir="$root/tests/go"

cmd=${1:-test}
if [ "$#" -gt 0 ]; then
  shift
fi

if [ ! -d "$test_dir" ]; then
  echo "Backend Go tests are missing: $test_dir" >&2
  exit 1
fi

has_tests=0
for file in "$test_dir"/*_test.go; do
  if [ -f "$file" ]; then
    has_tests=1
    break
  fi
done

if [ "$has_tests" -eq 0 ]; then
  echo "Backend Go tests are empty: $test_dir" >&2
  exit 1
fi

overlay=$(mktemp "${TMPDIR:-/tmp}/gameshelf-go-overlay.XXXXXX")
trap 'rm -f "$overlay"' EXIT INT TERM

{
  printf '{"Replace":{'
  first=1
  for file in "$test_dir"/*_test.go; do
    [ -f "$file" ] || continue
    base=$(basename -- "$file")
    if [ "$first" -eq 1 ]; then
      first=0
    else
      printf ','
    fi
    printf '"%s/%s":"%s"' "$root" "$base" "$file"
  done
  printf '}}\n'
} > "$overlay"

case "$cmd" in
  test|vet|list|build)
    go "$cmd" -overlay "$overlay" "$@"
    ;;
  *)
    echo "Unsupported go subcommand for overlay wrapper: $cmd" >&2
    exit 2
    ;;
esac
