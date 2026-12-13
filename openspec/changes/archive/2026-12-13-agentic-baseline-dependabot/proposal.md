# Proposal

## Why

The repository has no agent configuration: the rules, chain skills (`new-task`,
`post-impl-check`, `push-pr`), reviewers and language agents its OpenSpec workflow relies on live
only in the maintainer's home directory, and the OpenSpec skills are not committed. A contributor
or agent working from a fresh clone cannot run the documented workflow. Dependabot covers Go,
npm, Docker and GitHub Actions but not the Helm chart, and only the console groups its minor and
patch updates. CI shellchecks one script, not every one.

## What Changes

- New `CLAUDE.md`: a project section (pointers to README, DEEP.md and docs, the make targets,
  the conventions an agent cannot infer) plus the self-contained agent sections (workflow phases,
  diff base, development rules, coding style for Go / TypeScript / Helm / Shell, specialist
  agents, PR discipline, no personal or sensitive data). New `AGENTS.md`,
  `.agents/rules/project.md`, `docs/agents/opencode-compat.md`, `docs/agents/antigravity-compat.md`.
- Chain skills `new-task`, `post-impl-check` (lint table adapted to the `ci` workflow's jobs and
  make targets) and `push-pr` committed in `.agents/skills/`; OpenSpec skills installed there at
  project scope; every shared skill linked from `.claude/skills/`.
- Agents `quality-reviewer`, `security-reviewer`, `go-ic`, `typescript-ic`, `helm-ic`, `shell-ic`
  in the Claude Code, opencode (2.x format) and Antigravity formats.
- New `.claude/settings.json` (baseline permissions, language allow rules that cannot run
  project code, soft Stop-hook reminder), `.claude/hooks/stop-lint-reminder.sh`,
  `.claude/scripts/base-ref`.
- `.gitignore` merged with the baseline (local agent state, editors, Go/TypeScript/Helm lines).
- `.github/dependabot.yml`: new `helm` entry for the chart; minor+patch groups for gomod, docker,
  helm and github-actions; the npm entry, its `console` group and the TypeScript >= 7 ignore are
  kept as they are.
- `.github/workflows/ci.yml`: new `shell` job running shellcheck on every tracked shell script
  (the install job's single-script step moves there); `publish` also needs it.
- README: an "Agent-driven workflow" subsection under Development.

## Capabilities

### New Capabilities

- `agent-tooling`: how the repository equips coding agents and contributors — committed rules,
  skills and agents for every supported harness, dependency update coverage, and lint coverage
  in CI.

### Modified Capabilities

None.

## Impact

Repository tooling only: `CLAUDE.md`, `AGENTS.md`, `README.md`, `.gitignore`, `.agents/`,
`.claude/`, `.opencode/`, `docs/agents/`, `.github/`. No Go, console, chart or image change.
