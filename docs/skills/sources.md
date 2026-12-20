# Skill sources and GameShelf adaptations

These project-local skills are reached through AGENTS.md. Repository guides and the user-defined scopes take precedence over upstream defaults.

| Source | Revision | Local adaptation |
| --- | --- | --- |
| https://github.com/mattpocock/skills | `3744ea927a04433bce380acf70dcb4e7aa18c217` | Architecture: explicit, read-only, initial browse/download permission trace; no mutation loop. |
| https://github.com/cursor/plugins | `dc596cc050ee187d0a3d67360e764e4c8238f543` | Deslop uses the PR diff against edge. Verification is a GameShelf-specific adaptation of Lauren Tan's create-verification-skill, not the generator or a new framework. |
| https://github.com/jakubkrehel/skills | `0a657eaee0c43cbc6ec32ccb92abe9a946c972a6` | One-screen reviews preserving themes; includes seven owning domain skills and references. |
