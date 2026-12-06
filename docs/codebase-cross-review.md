# Codebase cleanup cross-review

Baseline: `76f22270a7ded2709763976468ecca8e24adc25f`.
Initial reviewed cleanup: `4b6e199906989dd8c2141e5c4d5f2485e76bb1cf`.
Integration: [Edge PR #128](https://github.com/ShannonWetnight/GameShelf/pull/128).

## Standards axis

AGY2's independent frontend cross-review is pending. It covers project/UI contracts, shared ownership, and concrete maintainability concerns. Broad formatting and namespacing are intentionally separate follow-ups.

## Spec axis

AGY4's independent backend cross-review is pending. It checks behavior preservation for authorization, backups/restore, persistence, cloning, and Wipe against the original implementation and documented contracts.

## Coordinator findings and resolutions

1. **P1: Padded JSON could select the wrong permission action** (`access.go`, `accessRequestActions`). A valid small object followed by whitespace past 4096/8192 bytes was ignored by action classification, while a streaming handler could still decode that first object. This could bypass a disabled favorite-add, title-reset, or preference action. Classification now uses the complete body already validated and bounded by `accessGate`; downstream handler limits remain intact. The existing ambiguous-JSON regression also checks padded favorite, metadata-reset, and settings-event requests. The new assertion failed before the fix (favorite-add reached the handler as favorite-remove) and passed after it.
2. **P2: Missing relocated tests could silently pass verification** (`scripts/go-test.sh`). The wrapper previously fell back to bare Go when `tests/go/` was missing or empty. Because tests moved out of root, that fallback could succeed without backend tests. It now fails with an explicit missing/empty-suite error. One focused POSIX harness check covers both cases.

## Verification

- Focused padded-JSON denial regression: failed before the fix, passed after it.
- Non-root fixture-builder overlay Go vet and full Go test: passed (`ok gameshelf 55.276s`).
- Python verification-runner suite: all 5 tests passed on Linux, including missing/empty backend-suite coverage.
- Initial PR selective production build: passed; full PR verification and independent cross-review remain pending on the updated head.
- Live Go/Chrome profile journey, full frontend suite, production image build/startup, and initial promotion validation are recorded in the backend/frontend implementation reports and the codebase-review status.

## Integration gates

Keep the PR draft until cross-review findings are resolved and full Linux verification passes. Merge into Edge only after those gates; then verify the Actions runs for that exact Edge push SHA. Stable promotion and image publication remain separate actions. Profile issues #122?#127 remain queued.
