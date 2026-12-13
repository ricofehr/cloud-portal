---
name: post-impl-check
description: Run linters, tests, a dev-rules pass and two parallel review agents (quality + security) on the current branch diff of this repository, fixing and iterating until clean (max 5 attempts per phase), then chain into push-pr. Use when the user says the work is "done", "ready", "let's review", invokes /post-impl-check, or automatically after /opsx:verify. Do NOT use during active implementation.
---

# post-impl-check — verify before push

This repository's own copy of the gate: it needs nothing from the user's home directory. It is
idempotent.

## Step 1 — Scope

```
BASE="$(git merge-base HEAD "$(.claude/scripts/base-ref)")"
git diff --name-only "$BASE"...HEAD
git status --porcelain
```

Bucket the changed files: Go (`.go`, `go.mod`, `go.sum`, `.golangci.yml`), TypeScript (anything
under `web/` except `web/dist/`), Helm (`deploy/chart/`), Shell (`.sh`, `.bash`, plus the extensionless
`.claude/scripts/base-ref`), Dockerfile, CI (`.github/`), and OpenSpec — the changes this branch adds or edits:

```
{ git diff --name-only "$BASE" -- ':/openspec/changes/'
  git ls-files --others --exclude-standard --full-name -- ':/openspec/changes/'; } |
  sed -n 's|^openspec/changes/\([^/]*\)/.*|\1|p' | grep -vx archive | sort -u
```

## Step 2 — Lint per bucket (from the repository root)

| Bucket | Auto-fix | Verify |
|---|---|---|
| Go | `golangci-lint fmt` | `make lint-go` (`golangci-lint fmt --diff` + `golangci-lint run` on the Go packages) |
| TypeScript | `npm --prefix web run lint -- --fix` | `make lint-web` (eslint, zero warnings), `npm --prefix web run build` (`tsc --noEmit` + Vite); after an API description change, `make api-types` and commit `web/src/api/schema.d.ts` |
| Helm | — | `make chart-lint` (`helm lint`, then `helm template` of each `ci/*-values.yaml` through `kubeconform -strict`) |
| Shell | — | the shell commands below the table |
| Dockerfile | — | `docker build .` when Docker is available; keep the `node:<major>` of the `console` stage equal to `web/.nvmrc` (the `web` job checks it) |
| CI | — | `actionlint` when installed; every `uses:` pinned to a 40-character SHA with its `# vX.Y.Z` |
| OpenSpec | — | `openspec validate <change> --strict` |

Shell:

```
git ls-files -z --cached --others --exclude-standard '*.sh' '*.bash' | xargs -0 -r shellcheck
shellcheck .claude/scripts/base-ref
```

CI is the reference: `.github/workflows/ci.yml` lints in its `backend` (Go), `web` (TypeScript),
`chart` (Helm) and `shell` (shellcheck) jobs; run what they run. Fix what the
verifiers report and re-run, **at most 5 iterations per bucket**. Still failing → stop, report,
do not push. Never silence a rule (`# noqa`, `//nolint`, `# shellcheck disable`) unless it is
demonstrably wrong for that line, and say so.

## Step 3 — Tests

Run the smallest suite that exercises the diff: `make test-go` (`go test -race`) for Go,
`make test-web` (Vitest) for the console, `make test` for both. The chart install test
(`test/chart/install.sh`) needs a kind cluster and runs in CI's `install` job: run it locally only
when a cluster is at hand. Fix and re-run, at most 5 attempts; still failing → stop and report.

## Step 4 — Dev-rules pass (inline)

Re-read the diff against the development rules in `CLAUDE.md` (Clean Architecture, SOLID, Clean
Code, KISS). Fix clear violations; list judgment calls for the user. Grep the diff, the OpenSpec
change folder and the commit messages for personal or sensitive data as `CLAUDE.md` defines it.

## Step 5 — Dual review (two subagents, in parallel)

Spawn `quality-reviewer` and `security-reviewer` **in one message** so they run concurrently, in
the foreground, without a team name. Reviewing the diff yourself does not count: you wrote it.
Their prompt gives only what their definitions cannot know: the scope (`git diff
"$BASE"...HEAD` plus uncommitted changes — let them read it), the branch's OpenSpec
`proposal.md` and delta specs as acceptance criteria (each WHEN/THEN scenario needs a test or an
explicit check, else MEDIUM), and any WARNING from `/opsx:verify`.

| Severity | Action |
|---|---|
| HIGH / MEDIUM | Fix, re-run linters and tests, tell the user what changed. |
| LOW / NIT | Ask the user before changing. |
| INFO | Mention only. |

## Step 6 — Mark success

Only when every phase is clean:

```
touch "$(git rev-parse --absolute-git-dir)/.claude-post-impl-ok"
```

The marker is per worktree and never tracked. Report one line per phase and the files auto-fixes
touched.

## Chain

- Marker written → invoke `push-pr` without asking.
- Marker not written → stop the chain, report what is unresolved, state that nothing was pushed.
- The user opted out ("just the check", "don't push") → stop here.
