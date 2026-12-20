# Edge-to-Main promotion

Always use the selective promotion workflow in [.github/RELEASING.md](.github/RELEASING.md)
when moving Edge changes to Main. Never merge the entire `edge` branch into `main`
or copy its complete tree. Start the release PR from Main and promote only approved
files. Preserve public images and validate documentation links against the resulting
candidate; internal documentation and testing tools stay on Edge.

For screenshots and showcase media that feature one game, use a Star Wars title,
preferably Knights of the Old Republic or a classic Battlefront game (2004/2005).
Theme showcase images must include a full shelf of games, rather than one or two
cards, so readers can see the theme in normal library use.

# UI work

Before changing UI structure, styling, themes, interactions, help, accessibility,
or server behavior represented by the UI, read [the UI polish guide](docs/ui-polish-guide.md).
Apply its shared-component contracts and scope-appropriate theme/state checks.
Use [the review template](docs/ui-polish-review-template.md) for substantial UI passes.
The [UI audit](docs/ui-polish-audit.md) is historical evidence and remaining coverage.

# Repository layout and tests

Before adding, moving, or deleting files, changing build or promotion paths,
or consolidating tests, read [the repository hygiene SOP](docs/repository-hygiene.md).
Apply its ownership map, root allowlist, survivor-evidence bar, and path-change checklist.

# GameShelf skills

Project-local skills live under `docs/skills/` (Edge-only documentation).
Read the named SKILL.md when its scope applies; these pointers make the skills
available without adding a new root directory.

- Explicit read-only architecture review: [Improve Codebase Architecture](docs/skills/improve-codebase-architecture/SKILL.md). The first future review traces one browse and one download request through local/remote library permission enforcement. Installation does not run it.
- Verification of GameShelf changes: [Verify GameShelf](docs/skills/verify-gameshelf/SKILL.md). Includes disposable legacy-permission migration checks and separates automated from manual evidence.
- Final pass on an actual PR diff against `edge`: [Deslop](docs/skills/deslop/SKILL.md). Preserve deliberate patterns and keep edits within the diff.
- Focused review of one existing screen: [Better Interface](docs/skills/better-interface/SKILL.md). Preserve themes and identity; prioritize keyboard access, focus, labels and narrow layouts.

Upstream revisions and adaptations: [skill sources](docs/skills/sources.md).
