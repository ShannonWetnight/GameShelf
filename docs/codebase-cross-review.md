# Codebase cleanup cross-review

Baseline: `76f22270a7ded2709763976468ecca8e24adc25f`.
Initial reviewed cleanup: `4b6e199906989dd8c2141e5c4d5f2485e76bb1cf`.
Integration: [Edge PR #128](https://github.com/ShannonWetnight/GameShelf/pull/128).

## Standards axis

AGY2 reviewed initial head `4b6e199906989dd8c2141e5c4d5f2485e76bb1cf` independently. Four findings were reported (three documented-contract issues, one heuristic); all are addressed in the follow-up patch:

1. **P2, same-origin recovery:** Both access/profile response hooks now ignore cross-origin responses, including consumed-permit headers. Integrated browser checks verify external 401/403/423/428 bodies are preserved without local approval or identity recovery.
2. **P3, punctuation encoding:** Restored UTF-8 punctuation in the edited guide, index, and test README.
3. **P3, stale handoff:** Updated the frontend pass record to distinguish the original local inspection from committed PR integration and coordinator guide updates.
4. **P3, possible Middle Man (heuristic):** Removed the two pure forwarding aliases and call the shared implementations directly.

Broad formatting and namespacing remain separate follow-ups.

## Spec axis

AGY4's independent backend cross-review is pending. It checks behavior preservation for authorization, backups/restore, persistence, cloning, and Wipe against the original implementation and documented contracts.

AGY2 also reported four frontend functional findings; all are addressed:

1. **P2, retry limits:** Invalid values now fail before transport; supported retry limits are 0 or 1, with a default of one. Removed the uninstrumented fallback transport call.
2. **P3, consumed Request with body override:** Explicit `init.body` skips cloning the consumed original body; the existing Request semantics test now covers replacement content.
3. **P3, normalized paths:** Credential-header selection uses the normalized pathname, including normalized file-fixture paths.
4. **P3, wrapped dynamic dialogs:** Section enhancement now observes dialogs inside newly added wrappers. The existing observer regression verifies subsections appended later become fieldsets.

Frontend verification: all 15 focused HTTP/Guardian browser checks passed, with no failures or skips. Updated PR CI must still complete.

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

Keep the PR draft until cross-review findings are resolved and full Linux verification passes. Merge into Edge only after those gates; then verify the Actions runs for that exact Edge push SHA. Stable promotion and image publication remain separate actions. Profile issues #122-#127 remain queued.
