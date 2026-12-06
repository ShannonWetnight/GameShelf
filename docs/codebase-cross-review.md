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

AGY4 independently reviewed initial head `4b6e199906989dd8c2141e5c4d5f2485e76bb1cf`, then confirmed the padded-JSON fix on `568fe98476d423d4d71d296276860be8f1d62d3e`. Three findings were reported:

1. **P0 on the initial reviewed head, resolved in 568fe98:** Independently reproduced all three padded-JSON authorization bypasses against real handlers, verified the baseline denied them, and confirmed the fix denies them. This is the same defect found and fixed by the coordinator; the severity labels reflect the independent reviews. The settings-event regression now uses POST, matching its real handler.
2. **P3, Wipe coverage:** Seed health sources/events in memory before Wipe, then assert their removal, cache-home reset, and generation change. The check no longer passes on an initially empty fixture.
3. **P3, documentation encoding:** Corrected punctuation and a corrupted issue-range separator in the index/cross-review record.

No additional backend behavioral regression or unasked feature scope was found. AGY4 verified route/member-policy parity, atomic persistence/restore rollback, backup-selection semantics, deep-clone/default-rule parity, Wipe confinement/lock order, and build-input coverage. Intended route/Wipe/formatting deferrals remain documented.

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
- Final backend review follow-ups: non-root fixture-builder overlay Go vet and full Go test passed (`ok gameshelf 58.698s`), including the seeded Wipe health-state check and POST settings-event regression. Command: `docker run --rm --user 10002:10003 --env HOME=/tmp --env GOCACHE=/tmp/gocache --env GOMODCACHE=/tmp/gomodcache --mount "type=bind,src=C:\Users\ShannonWetnight\Documents\GameShelf,dst=/src,readonly" --workdir /src --entrypoint sh gameshelf:containment-test-builder -ec 'sh scripts/go-test.sh vet ./...; sh scripts/go-test.sh test -count=1 ./...'`.
- Python verification-runner suite: all 5 tests passed on Linux, including missing/empty backend-suite coverage.
- Initial PR selective production build: passed; independent cross-review is complete; full PR verification must pass on the updated head.
- Live Go/Chrome profile journey, full frontend suite, production image build/startup, and initial promotion validation are recorded in the backend/frontend implementation reports and the codebase-review status.

## Roadmap security checks

The roadmap had no explicit Daybreak dependency. Its open security work now names checks available through Codex and the existing Edge harness: source review with reproducible behavior regressions, Go/browser permission checks, network/SMB containment, restricted containers, and Trivy builder/runtime scans. Daybreak/Codex Security Cloud is deferred until the maintainer has access and explicitly requests its use. No hosted scan was requested or run.

## Review summary

Standards axis: 4 AGY2 findings (worst P2), addressed. Spec/functional axis: 4 AGY2 frontend findings and 3 AGY4 backend findings (worst P0 on the initial head), addressed. Coordinator: 2 confirmed findings, fixed and regression-checked. The independent backend P0 report duplicates the coordinator's padded-JSON finding rather than identifying a new unresolved defect.

## Integration gates

Keep the PR draft until cross-review findings are resolved and full Linux verification passes. Merge into Edge only after those gates; then verify the Actions runs for that exact Edge push SHA. Stable promotion and image publication remain separate actions. Profile issues #122-#127 remain queued.
