---
name: deslop
description: Final GameShelf PR-diff cleanup against edge, preserving deliberate project patterns.
---

# Remove AI code slop

Use as a final pass on the actual PR diff against `edge`. Resolve the PR base and head to exact SHAs and record them. Prefer the current remote `edge` ref; fetch it when available. Inspect `git diff <edge-sha>...<head-sha>` and the PR file list. If the PR targets another branch, report the mismatch instead of silently changing the comparison. Never substitute `main`. Distinguish uncommitted work from the PR head; include it only when requested as proposed PR work.

Edit only lines introduced by that diff, with minimal adjacent edits when required for correctness. Read surrounding code to recognize deliberate patterns, security/permission checks, compatibility work, and project conventions. Preserve these unless evidence establishes a defect within the authorized scope. This is not a repo-wide cleanup. Read repository AGENTS.md and any applicable UI/hygiene guides before edits. Re-run affected existing checks and inspect the resulting diff for unrelated changes.

## Focus Areas

- Extra comments that are unnecessary or inconsistent with local style
- Defensive checks or try/catch blocks that are abnormal for trusted code paths
- Casts to `any` used only to bypass type issues
- Deeply nested code that should be simplified with early returns
- Other patterns inconsistent with the file and surrounding codebase

## Guardrails

- Preserve behavior; report bugs needing a broader fix as separate findings.
- Prefer minimal, focused edits over broad rewrites.
- Keep the final summary concise (1-3 sentences).
