# cloud-portal — agent rules

These rules are self-contained: they apply to every coding agent working in this repository
(Claude Code, opencode, Antigravity `agy`) and to every subagent, whatever is or is not
configured in the user's home directory. When home-level rules also exist, these win inside
this repository.

## This project

The web console of cloud-in-k8s: a Go backend (`cmd/portal`, `internal/`) that embeds a React +
TypeScript console (`web/`), shipped as one container image and one Helm chart
(`deploy/chart/cloud-portal`). [`README.md`](README.md) covers what it does and how to build it;
[`DEEP.md`](DEEP.md) holds the architecture, request flows, security model and code layout, and
[`docs/`](docs/) the install, configuration and console guides. Read the relevant part of
`DEEP.md` before changing a request flow or the security model; do not restate it here.

### Commands

| Command | What it does |
|---|---|
| `make build` | Build the console, then `bin/portal` embedding it |
| `make test` | Go (`go test -race`) and console (Vitest) unit tests; `make test-go` / `make test-web` for one side |
| `make lint` | `make lint-go` (golangci-lint format check + lint) and `make lint-web` (eslint, zero warnings) |
| `make chart-lint` | `helm lint`, then each `ci/*-values.yaml` rendered through `kubeconform -strict` |
| `make e2e-local` | Build the image, then drive the console with a browser against cloud-in-k8s and Keycloak on a kind cluster (Docker + kind; CI job `e2e`) |
| `make api-types` | Regenerate `web/src/api/schema.d.ts` from the vendored `web/openapi/cloud-in-k8s.json` |

### Conventions

- **Layering is enforced**: `.golangci.yml`'s `depguard` rules forbid `internal/domain` and
  `internal/application` from importing transports, infrastructure or the wiring. Fix the
  dependency, never the rule.
- **Go packages are named explicitly** (`./cmd/... ./internal/... ./web`) so tools never walk
  `web/node_modules`; do the same in new commands.
- **`web/src/api/schema.d.ts` is generated**: never edit it by hand; CI fails when it is stale.
- **Node major**: the `console` stage of the `Dockerfile` and `web/.nvmrc` name the same Node
  major; change both together (the `web` CI job checks it).
- **TypeScript stays below 7** until typescript-eslint and openapi-typescript support it (the
  Dependabot ignore in `.github/dependabot.yml` says so); do not remove that ignore early.
- **The browser never holds a token**, and the portal holds no service account: keep it that way
  (see DEEP.md, Security model).

## Workflow phases

Every non-trivial development request follows this sequence, driven by **OpenSpec**
(spec-driven development). Each OpenSpec step is an `openspec-*` skill committed in this
repository (`.agents/skills/`, linked into `.claude/skills/`): `/opsx:explore` below means the
`openspec-explore` skill, `/opsx:propose` the `openspec-propose` skill, `/opsx:apply`
`openspec-apply-change`, `/opsx:verify` `openspec-verify-change` and `/opsx:archive`
`openspec-archive-change`. Where
OpenSpec also generated `/opsx:<name>` (Claude Code) or `/opsx-<name>` (opencode, `agy`)
commands, they run the same skills. The chain skills (`new-task`, `post-impl-check`,
`push-pr`) sit next to them in `.agents/skills/`, linked into `.claude/skills/` too.

1. **Task intake** — `new-task`: create the local branch.
2. **Explore** — `/opsx:explore`: think the change through with the user until the requirements
   are agreed. *(user gate 1)*
3. **Propose** — `/opsx:propose`: write the change (proposal, specs, design, tasks). The user
   confirms the proposal. *(user gate 2 — this is the plan approval)*
4. **Apply** — `/opsx:apply`: implement the tasks without asking for further approval, unless
   the scope materially changes or a fork only the user can resolve appears.
5. **Verify** — `/opsx:verify`: check the implementation against the change artifacts.
6. **Post-implementation check** — `post-impl-check`: linters, tests, dev-rules pass, two
   parallel review agents (quality + security).
7. **Push** — `push-pr`: commit, push with `--force-with-lease`, open or update the PR.
8. **Archive** — automatic: when the PR merges, `.github/workflows/openspec-archive.yml` archives
   every complete change onto the rolling `chore/openspec-archive` PR and merges it.
9. **Release** — automatic: when a `feat`, `fix` or `<type>!` PR merges,
   `.github/workflows/release.yml` tags the merge commit `vX.Y.Z`, publishes its GitHub release from
   the notes the PR added to `CHANGELOG/unreleased.md`, and merges a `chore(release)` PR that moves
   them into `CHANGELOG/CHANGELOG-X.Y.md`. After each merge, check that the tag, the release and the
   notes PR came out (`gh run list --workflow release`, `gh release view`); report a red run, and
   never tag or release by hand on top of it.

Phases 4 → 7 run as one automatic chain after gate 2. If a step fails, stop: report what failed
and what was skipped, and wait for the user. A halt is a stop, not a retry. The user can opt out
("just the check", "don't push", "no chain").

### Diff base

Every diff and PR target follows the branch's base, printed by `.claude/scripts/base-ref`
(`--name` for the bare branch name). It uses the `mr-base` helper when installed, else the base
recorded in `git config branch.<branch>.mrbase`, else the remote default branch.

## Development rules — apply on every code change

- **Clean Architecture**: dependencies point inward (domain → application → infrastructure is
  the layering; inner layers never import outer ones). Ports live in the inner layer, adapters
  in the outer.
- **SOLID**: one reason to change per unit; extend by composition; honor supertype contracts;
  small interfaces; inject collaborators.
- **Clean Code**: meaningful names, small functions, no dead code, no commented-out blocks, no
  unused imports, no comments restating the code.
- **KISS**: the simplest implementation that meets the requirement. Rule of three before
  extracting an abstraction. No error handling for impossible states.

## Coding style

The **official** style guide of each language, enforced by its linters:

| Language | Style |
|---|---|
| Go | `gofmt` via `golangci-lint fmt`, `golangci-lint run` with the repository's `.golangci.yml` |
| TypeScript | the console's `eslint` config (`web/eslint.config.js`, zero warnings), `tsc --noEmit` |
| Helm / Kubernetes | `helm lint` + `kubeconform -strict` on every `ci/*-values.yaml` (`make chart-lint`) |
| Shell | Google Shell Style + `shellcheck` |

CI is the contract: `.github/workflows/ci.yml` lints in its `backend` (Go), `web` (TypeScript),
`chart` (Helm) and `shell` (shellcheck, `release-test.sh`) jobs, and what they run must pass
locally before a push.
A sub-package config never overrides the repository root config.

## Specialist agents

Delegate scoped implementation work to the language IC agent (`<language>-ic`) and reviews to
`quality-reviewer` and `security-reviewer`. Their definitions are in `.claude/agents/` (Claude
Code), `.opencode/agents/` (opencode) and `.agents/agents/` (agy).

## PR discipline

- Never push until linters pass and both review agents are clean of HIGH and MEDIUM findings.
- Update the commit message and PR description from the full diff on every push.
- Refresh README / docs in the same commit when a public interface, flag or config changes.
- Force-push only with `--force-with-lease`. No PR labels unless asked.
- The PR title's conventional type sets the release: `feat` → minor, `fix` → patch, `<type>!` →
  major (breaking), anything else → none. Choose it deliberately. While the major version is 0,
  never use a `!` title.
- A `feat`, `fix` or breaking PR adds its release notes as one-line bullets under `### Improvement`
  or `### Bug Fix` in `CHANGELOG/unreleased.md`. Never write a version number.
- `.github/workflows/release*.yml` and `.github/scripts/release*.sh` are verbatim copies of a shared
  source: don't edit them here.

## No personal or sensitive data — ever

**Absolutely never** commit personal or sensitive data to this repository, whatever its
visibility. This covers code, config, comments, OpenSpec artifacts, docs, commit messages,
branch names, and PR or issue text.

- **Personal data**: anything about the people working here or their machines and networks:
  host names, private IP addresses and subnets, SSH users and ports, MAC addresses, Wi-Fi
  names, hardware details, absolute paths containing a username (`/Users/<name>/…`,
  `/home/<name>/…`), and email addresses beyond the git author identity.
- **Sensitive data**: secrets, tokens, API keys and private keys, even revoked or
  placeholder-looking ones.
- **Write it generically**: `192.0.2.10` (RFC 5737), `example.com`, `~/…`, `<host>`. A value
  the code really needs goes in a variable, an ignored local file, or a CI secret.
- **Scan before committing**: grep the diff and the PR text for home paths, RFC 1918 addresses
  (10/8, 172.16/12, 192.168/16) and key prefixes. The security reviewer reports a hit as
  **HIGH** on a public repository and **MEDIUM** on a private one; both block the push.
- **Already pushed?** Stop and tell the user what is exposed and where. Never rewrite history
  on your own.
