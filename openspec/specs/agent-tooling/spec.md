# agent-tooling Specification

## Purpose
Defines how the repository equips coding agents and contributors on its own: committed rules,
skills and agents for every supported harness, dependency update coverage and CI lint coverage.

## Requirements

### Requirement: Agent rules are self-contained
The repository SHALL hold every rule an agent needs to follow its workflow in committed files
(`CLAUDE.md`, with `AGENTS.md` and the harness notes pointing at it), and those files SHALL NOT
reference anything in a user's home directory.

#### Scenario: Fresh clone without home configuration
- **WHEN** an agent works in a clone on a machine with no user-level agent configuration
- **THEN** `CLAUDE.md` describes the workflow phases, development rules, coding style, specialist
  agents, PR discipline and the no-personal-data rule, and names only files inside the repository

#### Scenario: No home paths in the rules
- **WHEN** the committed rules, skills and agents are searched for home-directory paths
- **THEN** none is found

### Requirement: Workflow skills are committed for every harness
The chain skills (`new-task`, `post-impl-check`, `push-pr`) and the OpenSpec skills SHALL be
committed once in `.agents/skills/`, and Claude Code SHALL reach each of them through a relative
link in `.claude/skills/`.

#### Scenario: Claude Code resolves a shared skill
- **WHEN** `.claude/skills/<name>` is listed for any skill in `.agents/skills/`
- **THEN** it is a relative symbolic link to `../../.agents/skills/<name>` that resolves

### Requirement: Specialist agents per language in three harness formats
The repository SHALL provide a quality reviewer, a security reviewer and one implementation
agent per language it is written in (Go, TypeScript, Helm, Shell), each in the Claude Code
(`.claude/agents/`), opencode (`.opencode/agents/`) and Antigravity (`.agents/agents/`) formats.

#### Scenario: Every agent exists in every format
- **WHEN** the agent directories of the three harnesses are listed
- **THEN** each contains `quality-reviewer`, `security-reviewer`, `go-ic`, `typescript-ic`,
  `helm-ic` and `shell-ic`

### Requirement: Dependabot covers every dependency manifest
Dependabot SHALL check weekly the GitHub Actions workflows and every package ecosystem that has a
manifest in the repository, grouping minor and patch updates per ecosystem.

#### Scenario: Ecosystems with a manifest are covered
- **WHEN** `.github/dependabot.yml` is read
- **THEN** it has weekly entries for `gomod` (`/`), `npm` (`/web`), `docker` (`/`, `/test/chart`),
  `helm` (`/deploy/chart/cloud-portal`) and `github-actions` (`/`), each with a minor-and-patch
  group, and the npm entry still ignores TypeScript 7 and later

### Requirement: Every language is linted in CI
Each language of the repository SHALL be linted by a job of the `ci` workflow on every pull
request, and the agent rules SHALL name the jobs that do it.

#### Scenario: Shell scripts are linted on pull requests
- **WHEN** a pull request is opened
- **THEN** the `shell` job runs shellcheck on every tracked shell script, next to the `backend`,
  `web` and `chart` jobs that lint Go, the console and the chart
