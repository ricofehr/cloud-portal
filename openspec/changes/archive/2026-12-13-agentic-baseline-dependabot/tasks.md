# Tasks

## 1. Rules and docs

- [x] 1.1 Write `CLAUDE.md`: project section (pointers, commands, conventions) plus the template's sections, style table limited to Go, TypeScript, Helm, Shell; verify no home path, a heading for each required section, and that every repository path it names exists
- [x] 1.2 Add `AGENTS.md`, `.agents/rules/project.md`, `docs/agents/opencode-compat.md`, `docs/agents/antigravity-compat.md` from the template; verify they exist
- [x] 1.3 Add the "Agent-driven workflow" subsection to the README's Development section; verify by reading it

## 2. Skills

- [x] 2.1 Copy `new-task`, `post-impl-check`, `push-pr` into `.agents/skills/`; adapt `post-impl-check`'s buckets, lint table, tests and CI reference to the `backend`, `web`, `chart` and `shell` jobs; verify by reading
- [x] 2.2 Install the OpenSpec skills at project scope (`openspec init --scope project`); verify they are in `.agents/skills/`
- [x] 2.3 Link every shared skill from `.claude/skills/<name>` to `../../.agents/skills/<name>`; verify every link resolves

## 3. Agents and settings

- [x] 3.1 Render `quality-reviewer`, `security-reviewer`, `go-ic`, `typescript-ic`, `helm-ic`, `shell-ic` in the three formats (opencode 2.x frontmatter); verify 6 agents in each directory
- [x] 3.2 Write `.claude/settings.json` (template + language allow rules that run no project code + Stop reminder); add executable `.claude/hooks/stop-lint-reminder.sh` and `.claude/scripts/base-ref`; verify JSON parses, the hook prints JSON on stdout, and `base-ref --name` prints `main`
- [x] 3.3 Merge `.gitignore` with the template base and Go/TypeScript/Helm lines, dropping no existing line; verify `git check-ignore .claude/settings.local.json`

## 4. CI and Dependabot

- [x] 4.1 Merge `.github/dependabot.yml`: add `helm` and minor+patch groups, keep every existing entry, group and comment; verify it parses and lists the five ecosystems weekly with a group each
- [x] 4.2 Add the `shell` job to `ci.yml` (SHA-pinned checkout), move the install job's shellcheck step into it, add it to `publish.needs`; verify with `actionlint` and by running its commands locally

## 5. Verification

- [x] 5.1 Run the privacy scan on every added or changed file; verify no hit
- [x] 5.2 `openspec validate agentic-baseline-dependabot --strict` passes
