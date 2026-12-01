# UI polish review: <surface or shared component>

Copy this template into the task/PR or a pass report. Replace placeholders;
mark every applicable check Passed, Failed, Open, or Not Applicable with a reason.
Follow the [standing guide](ui-polish-guide.md) for the standards themselves.
Keep that link valid for the report's destination when copying this file.

## Scope and outcome

- User task and observable improvement:
- Source baseline / final SHA, including uncommitted changes:
- Affected surfaces and shared owners:
- Intentional behavior changes:
- Product/permission/data implications, if any:
- Overall result and remaining limits:

## Environment and fixtures

- OS, Node, browser/version, screen reader if used:
- Backend: mocked frontend fixture / live disposable app / other:
- Game/data fixture size and relevant content:
- Viewports, browser zoom, and app UI scale:
- Input methods and motion settings:
- Actor: shared shelf / member / owner / profile / Guardian:
- Permission, source-availability, and setup states:

## Checks

| Check | Status | Evidence or reason |
| --- | --- | --- |
| Shared-owner fix and clean cascade | | |
| All affected explicit palettes | | |
| Representative light/dark/expressive renders | | |
| System and Randomize behavior, if affected | | |
| Narrow, intermediate, desktop, and relevant wide layouts | | |
| Zoom, app scaling, short viewport/on-screen keyboard | | |
| Default, hover, focus, selected, busy, disabled, error, success | | |
| Enter/Space, arrows/type-ahead, Escape, Tab/Shift+Tab | | |
| Focus return, visible focused field, nested dialogs | | |
| Accessible names, help, validation, dynamic-description cleanup | | |
| Touch targets and deliberately bounded click regions | | |
| Real foreground/background contrast in affected states | | |
| Motion off, reduced motion, interrupted/rapid interactions | | |
| Empty/no matches, loading, offline, failed refresh, long content | | |
| Cancellation, draft retention, persistence, recovery | | |
| Allowed and denied server paths, if affected | | |
| Real artwork/assets, image loading, transforms, if affected | | |
| Performance and cleanup, if affected | | |
| Physical screen-reader/browser check, if required | | |

## Theme coverage

- Source of the supported palette list:
- Palettes checked and affected states:
- Captured representatives and why they cover the visual risks:
- Theme-switching or effect-specific checks:
- Unchecked combinations and next action:

## Verification log

| Command or manual path | Result | Artifact / reproduction |
| --- | --- | --- |
| | | |

- Visual inspection batch:
- Corrections made together:
- Confirmation batch:
- Detector candidates accepted/rejected, if used, with reasons:
- Harness limitations distinguished from application defects:

## Findings and decisions

| Severity | Finding / user impact | Owner or next action | Status |
| --- | --- | --- | --- |
| | | | |

## Handoff

- Changed files / shared contracts:
- Guide, regression, and release-note updates:
- Remaining P0/P1 failures:
- Other follow-ups with reproduction and scope:
- Working tree / commit / Edge push status:
- CI status and link, if checked:
- Image publication or stable-release status, if requested:

Do not describe a push as image publication, fixture rendering as live-server
coverage, or passing accessibility probes as a full conformance certification.
