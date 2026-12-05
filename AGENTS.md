# SmartBILL — Agent Rules (binding)

1. English only.
2. All changes in the main project root. No side projects, forks, sandboxes, draft copies. Never edit generated `software/` — regenerate with `bun run software:sync`.
4. Post-task version & zip packaging (mandatory after every completed task): ensure gates green (`bunx tsc --noEmit` clean, `bun run lint` 0 errors, `bun run lint:ratchet` PASS) → bump patch semver (`1.0.x → 1.0.(x+1)`) in `BUILD-VERSION.txt` and `package.json` → run `bun run package:source` to create/update `public/SmartBILL {semver}.zip` (owner download path; supersedes prior zip) → verify `public/SmartBILL {semver}.zip` exists → `git add` updated/new zip artifacts (plus any `upload/` mirror emitted by script, staging stale zip removals; never gitignored) and commit. If missing after reset: restore via `git checkout` or re-run `bun run package:source` (idempotent, no version bump) and commit.
5. UI/theme work: screenshot affected views before → fix → re-screenshot after → delete ALL screenshots immediately. Never keep or compare stale screenshots.
6. Pre-flight: verify gates green and list pre-existing failures → git commit rollback point → change → re-run gates → roll back if green turned red. Stop and report if the tree is dirty without explanation.

---
### PROJECT-STRUCTURE.md — Binding Protocol (every task)

- **Pre-task:** read `PROJECT-STRUCTURE.md` first → resolve targets via `Quick task lookup` + `Features` + `File-by-file` (open target files only; no full-repo scan) → check `Change impact map` for downstream effects. Conflict rule: code = truth → fix doc in same task.
- **Post-task** (trigger: any `code | config | deps | schema | file add/rename/delete`): update all affected sections in-place (`directory tree`, `file-by-file reference`, `features`, `routes`, `API`, `data layer`, `state`, `business rules`, `impact map`, `quick lookup`, `known issues`) → remove/fix stale entries (deleted files, renamed functions, changed fields; zero stale entries) → update header (`date`, `task`, `commit hash`) + add `Changelog` entry.
- **No-junk rule (owner directive):** when updating `PROJECT-STRUCTURE.md`, add ZERO filler — no repeated statements, no per-version history narratives (git log owns those), no restated changelogs, no stale counts, no decorative prose. Every edit refreshes facts in place and deletes superseded wording in the same pass; keep every section at reference density (paths, contracts, counts).
- **Completion gate:** task incomplete until `PROJECT-STRUCTURE.md` updated. End final message with exact string: `PROJECT-STRUCTURE.md updated — sections: [list]`.