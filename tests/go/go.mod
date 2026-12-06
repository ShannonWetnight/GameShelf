// Marker module so `go build ./...` and `go vet ./...` at the repository root
// skip tests/go directly. Run these package-main tests with `sh scripts/go-test.sh`.
module gameshelf-staged-tests

go 1.24
