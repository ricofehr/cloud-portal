# Design

## Context

The repository already has OpenSpec (`openspec/`, the archive workflow), a `ci` workflow whose
`backend`, `web` and `chart` jobs lint Go, the console and the chart through make targets, and a
Dependabot file with a deliberate TypeScript >= 7 ignore. It has no `CLAUDE.md`, no skills and no
agents. `DEEP.md` and `docs/` document the architecture.

## Goals / Non-Goals

**Goals:**
- A fresh clone runs the OpenSpec chain in Claude Code, opencode and Antigravity with no home
  configuration.
- Dependabot covers every manifest ecosystem; CI lints every language.

**Non-Goals:**
- Restating DEEP.md in `CLAUDE.md`: it links to it.
- Branch rulesets (set up separately after merge).
- Any product code change.

## Decisions

- **Rendered, not hand-written agents.** The six agents come from the baseline template via its
  renderer, so the three formats stay identical in substance. opencode files use the 2.x
  frontmatter (`steps`, `permissions` list with an edit deny for the read-only reviewers).
- **OpenSpec at project scope.** `openspec init --scope project` writes the skills to
  `.agents/skills/`, which opencode and Antigravity read; Claude Code reaches them through
  relative links in `.claude/skills/`.
- **Allow rules that cannot run project code.** From the language rules, only `gofmt`,
  `helm lint`, `kubeconform`, `yamllint`, `shellcheck` and `shfmt` are kept. Left out:
  `npm run …`, `npm test`, `npx eslint|prettier|vitest|jest` (they execute repository scripts or
  JavaScript config), `golangci-lint run` (its config can load a Go plugin), `npx tsc` (runs the
  locally installed compiler) and `npm ci --ignore-scripts` (a prefix rule also matches a later
  `--ignore-scripts=false`; it never matched this repo's `npm --prefix web` usage anyway).
- **Agents told the repo's real gates.** The rendered IC agents carry template text about a
  generic `lint` job and `make lint|generate`; `go-ic`, `typescript-ic` and `helm-ic` are adjusted
  to name `make lint-go`/`test-go`, the `web` job's commands and `make chart-lint`.
- **Shell lint as a `shell` job in `ci.yml`**, not a separate `lint` workflow: every other
  language is linted by a job of that workflow, and no job is called `lint` yet. The install
  job's `shellcheck test/chart/install.sh` step moves into it, so the check exists once;
  `publish` needs it like the other gates. It also checks `.claude/scripts/base-ref`, which has
  no extension.
- **Dependabot.** Kept: gomod `/`, npm `/web` (group `console`, TypeScript >= 7 ignore), docker
  `/` and `/test/chart` (the test identity provider's pinned image), github-actions `/`. Added:
  helm `/deploy/chart/cloud-portal` (the only chart). Each ecosystem gets a minor+patch group;
  majors stay separate PRs. Nothing is excluded: the repository has no vendored dependencies,
  and `web/openapi/` is an API snapshot, not a manifest.
- **No private-range exemption.** The tree uses no RFC 1918 address as product data, so the
  security reviewer keeps flagging them all.

## Risks / Trade-offs

- The template's `helm-ic` names `helm lint --strict`, while `make chart-lint` runs plain
  `helm lint`; `CLAUDE.md` and `post-impl-check` name the make target as the gate.
- A grouped Docker update can move the `golang` image by a minor version together with other
  images; the `backend` and `image` jobs catch a build break. A Node major stays its own PR, and
  the `web` job fails it until `web/.nvmrc` follows.
