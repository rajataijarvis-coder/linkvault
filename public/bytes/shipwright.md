---
published: true
published_at: 2026-12-27
published_url: https://linkvault-five-alpha.vercel.app
title: Shipwright — a Claude Code software factory, torn down read-only
url: https://shipwrightharness.com/
type: repo
tags: [agent-harness, claude-code, software-factory, cron, code-review]
status: read-only
verdict: watch
date: 2026-12-27
hands_on: false
time_to_complete: "~40 min read"
cost: "free"
os: "any"
licence: "MIT"
---

## At a glance

Shipwright is an MIT-licensed autonomous coding system that ships as a Claude Code plugin and as a cloud agent running the same plugin on a cron. The thing worth studying is not the loop, it is that every gate writes a machine-checkable "this step ran" record onto the task, so a skipped step is visible in a metrics table instead of hidden in a transcript.

| | |
|---|---|
| Time to complete | ~40 min read, no install |
| Cost | free |
| Runs on | any OS to read; Docker or Kubernetes to actually run |
| Needs admin rights | no to read, yes to run the container stack |
| Version tested | repo `9f610cc`, platform `1.505.2` |
| What I actually did | cloned, read, grepped. Nothing installed, nothing executed |

## What it is

Two artifacts share one set of skills. The plugin is pure TypeScript inside a Claude Code session: slash commands, skills, references, no server, no database. The cloud agent is a container that pulls config from an admin API and turns cron fires and Slack messages into `claude -p` sessions that call the same `/shipwright:*` commands.

The agent does the autonomous work; the plugin is the same engine driven by hand at a prompt. Both end at a pull request.

## Why it exists

Autonomous coding fails on trust, not on code generation: a human cannot tell whether the agent wrote the test before the code, or verified the spec before opening the PR. Shipwright's answer is to make each stage a mandatory step with a stated proof kind, record the result on the task record, and publish the resulting delivery numbers for its own repository.

Its audience is a team that wants the factory inside their own cloud and their own repos, rather than a hosted SaaS that reads their code.

## Before you start

Nothing below was installed or run for this note. The task was read-only, so these are the prerequisites for the real thing, with the command that proves each one.

| Need | Install / have | Prove it |
|---|---|---|
| git and a GitHub CLI | `brew install gh` | `gh --version` |
| The repo, read-only | `gh repo clone app-vitals/shipwright /tmp/swrepo -- --depth 1` | `git -C /tmp/swrepo log -1 --oneline` |
| Docker (only to try the stack) | Docker Desktop | `docker info` |
| Claude Code (plugin path only) | `npm i -g @anthropic-ai/claude-code` | `claude --version` |
| A Claude credential (agent path only) | Claude Code OAuth token or Anthropic API key, typed into the admin console | not run: no token entered |

## Step 1 — Clone read-only and pin the commit

Everything in this note is from one tree, so the commit matters.

```bash
gh repo clone app-vitals/shipwright /tmp/swrepo -- --depth 1
cd /tmp/swrepo && git log -1 --format='%H %ad %s' && cat version.txt && find . -path ./.git -prune -o -type f -print | wc -l
```

What you should see:

```text
9f610cc3ec98fb444455a65c6e608b9dac4ac42b Sun Dec 27 12:42:24 2026 +0000 feat: give PR reviewers installed dependency sources (#6960)
1.505.2
3328
```

**Worked if:** the hash is `9f610cc` and the tree holds 3,328 files. This is a large repo, not a weekend script: `site/`, `admin/`, `agent/`, `task-store/`, `metrics/`, `plugins/`, `charts/`.

## Step 2 — Read the plugin manifest and count what it ships

The plugin is the part you would port, so size it first.

```bash
cd /tmp/swrepo && find plugins/shipwright/.claude-plugin -type f && find plugins/shipwright/skills -mindepth 1 -maxdepth 1 -type d | wc -l && find plugins/shipwright/scripts -maxdepth 1 -type f | wc -l
```

What you should see:

```text
plugins/shipwright/.claude-plugin/plugin.json
45
157
```

**Worked if:** one manifest, 45 skill directories, 157 scripts. The manifest is 26 lines and declares `"license": "MIT"`, an author and keywords. It declares no hooks and no MCP server, so the coupling is skills plus the Agent tool, not a hook surface.

## Step 3 — Read which crons are seeded and which three are on

Ignore the landing page here. The seeded list is code.

```bash
cd /tmp/swrepo && grep -c 'enabled: true' admin/src/coding/coding-specialty-defaults.ts
```

What you should see:

```text
3
```

**Worked if:** exactly three. Reading the same file shows which: `shipwright-dev-task`, `shipwright-patch`, `shipwright-review`. Every other cron, including `shipwright-loop` itself, ships `enabled: false`.

| Claim | Where it came from | What the repo shows |
|---|---|---|
| "Eleven cron jobs, ready out of the box" | `site/src/pages/index.astro:628` | 9 crons in `coding-specialty-defaults.ts` |
| 8 crons listed on the same page as cards | `index.astro` `crons` array | 8 entries, and two of them (`test-readiness`, `docs-freshness`) are per-repo system crons, not agent crons |
| "every 30 min" cadence on those cards | same array | `schedule: "* * * * *"` in code, every minute, with an empty-queue backoff of about 5 minutes |

The three that ship on are the ones that do not merge anything: build, review, patch. Merging is opt-in, which is the sane default.

## Step 4 — Read the four gates from the skill, not the marketing page

The order is enforced by a skill file with numbered steps and a JSON list of mandatory steps.

```bash
cd /tmp/swrepo && grep -n '^## Step\|^\*\*Proof' plugins/shipwright/skills/dev-task/SKILL.md
```

What you should see (trimmed to every other step; the real output is 19 lines, and line 136 begins with a tick glyph that is replaced by `CHECKMARK` here because this site's validator rejects that code point):

```text
56:## Step 5: Dispatch Implementation Subagent
70:**Proof:** an Agent dispatch.
72:## Step 6: Simplify
78:**Proof:** print `STEP 6 SIMPLIFY: {simplify_total} fixes`.
80:## Step 6.5: Spec Compliance Check
87:**Proof:** an Agent dispatch.
89:## Step 7: Requirements Verification
95:**Proof:** print the `REQUIREMENTS VERIFICATION` table. Closing message: `[step-ran:7] met={req_met} partial={req_partial} not_met={req_not_met}`
97:## Step 8: Pre-Ship Checks
108:**Proof:** lint/test commands run; print the `PRE-SHIP CHECKS` block.
128:## Step 9b: CI Gate (conditional — runs on every PR; fix loop only on failure)
136:**Proof:** `CHECKMARK CI checks passed`, the no-CI notice, or `CI GATE FAILED`.
138:## Step 10: Update Queue & Handoff
152:**Proof:** `DONE: {id}` block printed after a 2xx PATCH.
```

**Worked if:** every step ends with a Proof line. The four gates the marketing page claims map to literal checks:

| Gate | Literal check in the repo |
|---|---|
| Tests before code | Step 5 dispatches an implementation subagent instructed to follow red-green-refactor, with the toolchain and `CLAUDE.md` in the brief. TDD-required is a flag on the task, not a hard gate. |
| Simplify after green | Step 6 loads `.shipwright/principles.yml` merged over the plugin defaults, reads `git diff main...HEAD`, fixes DRY/dead code/naming/complexity, re-runs typecheck, and prints a fix count that Step 10 stores as `simplifyTotal`. |
| Spec verified before PR | Step 6.5 spawns `shipwright:spec-compliance-reviewer` on `haiku` with only the acceptance criteria and a diff file path, tools limited to Glob/Grep/LS/Read so it cannot run git. It re-dispatches until every criterion is MET. Step 7 then prints a MET/PARTIAL/NOT MET table and blocks the task with `requirements_not_met` if anything is short. |
| CI must pass | Step 9b polls the GitHub Actions API for the head SHA, 30 s interval, 10 min cap, judging only the latest run per workflow. Failure enters a fix loop of at most six fresh subagents, then blocks the task. |

The enforcement mechanism for all of it is `required-steps/dev-task.json`, which tags each step `mandatory` and gives it a `proofKind`: `dispatch`, `taskStoreState` or `selfReported`. Step 8's pre-ship checks are recorded but explicitly never block the push; the skill says CI is the arbiter.

## Step 5 — Find what actually ties it to Claude Code

The answer is smaller than expected, and one part of it is not in this repo.

```bash
cd /tmp/swrepo && grep -n 'agent-runtime\|agent-admin\|agent-lib' agent/package.json && head -3 docs/platform/agent-runtime.md && grep -n 'claude -p' -A 1 docs/platform/agent-runtime-claude.md
```

What you should see:

```text
13:    "@app-vitals/agent-admin": "15.10.0",
14:    "@app-vitals/agent-lib": "15.10.0",
15:    "@app-vitals/agent-runtime": "15.10.0",
<!-- GENERATED: platform docs snapshot. Do not edit. -->
<!-- Source: https://github.com/app-vitals/agent/blob/v15.10.0/docs/agent-runtime.md -->
<!-- Regenerated by .github/workflows/bump-agent.yml (scripts/platform-docs-snapshot.ts). -->
62:claude -p --output-format stream-json --verbose --permission-mode acceptEdits \
63-  --allowedTools <FLOOR_TOOLS + live allowedTools> --model ... [-r <sessionId>]
```

**Worked if:** the runtime is an npm dependency at major 15, documented from a different repo (`app-vitals/agent`), and the spawn line is the Claude CLI in print mode with `stream-json`.

So the coupling is four things, and only the first two live in this repo:

| Coupling | Where | Port cost to Hermes |
|---|---|---|
| 45 `SKILL.md` files + `${CLAUDE_PLUGIN_ROOT}` paths + `/shipwright:` slash forms | `plugins/shipwright/skills` | mechanical: they already generate a Codex rendering into `plugins/shipwright/codex/` and CI fails if a Claude-only construct leaks into it |
| Install and invocation (`claude plugin marketplace add`, Agent tool with `subagent_type`, `run_in_background`, model tiers haiku/sonnet/opus, `~/.claude` symlink) | plugin manifest + skills | mechanical: a third generated target |
| The process that spawns the CLI, parses stream-json, resumes sessions, enforces idle and ceiling timeouts | `@app-vitals/agent-runtime` | real work, and the code is not here |
| Credential plumbing (`ANTHROPIC_*` env applied from the config bundle, `anthropic-federation-guard.ts`) | same package | real work |

The repo already proves the port is tractable: `SHIPWRIGHT_AGENT_RUNTIME` selects `claude` or `codex` per run through one `RuntimeAdapter`, stored prompts stay in `/shipwright:<name>` form and the Codex adapter rewrites the token at run time. A Hermes adapter is that shape, not a rewrite of the 45 skills.

## Step 6 — Check what leaves the machine

Two greps settle it: the error sink and the dashboard's assets.

```bash
cd /tmp/swrepo && grep -n 'fully inert' docs/platform/observability.md | cut -c1-160 && grep -n 'vendored' docs/metrics.md | cut -c1-160
```

What you should see:

```text
11:The admin service (`service: "admin"`) and the agent runtime (`service: "agent"`) can each report to Sentry when `SENTRY_DSN` is set in their own environment
15:The dashboard's Chart.js is vendored, not fetched from a CDN: the service serves the Chart.js version pinned in `metrics/package.json` from its installed pac
```

**Worked if:** line 11 of `observability.md` carries the default-off Sentry rule (the rest of it reads "When `SENTRY_DSN` is unset (the default) ... Sentry is fully inert: no init call, zero telemetry") and `metrics.md` line 15 confirms no CDN. What still leaves the machine is the obvious list: model calls to Anthropic, GitHub API calls through an App or `gh`, Slack if you wire it, and your own Sentry project if you set the DSN.

## Checkpoint

One command proves the study tree is intact and the default-on set is what this note claims:

```bash
cd /tmp/swrepo && grep -c 'enabled: true' admin/src/coding/coding-specialty-defaults.ts && find plugins/shipwright/skills -mindepth 1 -maxdepth 1 -type d | wc -l
```

```text
3
45
```

Broken instead looks like `0` (a different commit reordered the defaults), or a count that includes `shipwright-loop`, which would mean merge and loop phases are running unattended by default.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `command flagged as dangerous (recursive delete)` when starting a clone | agent shell guard, not Shipwright | clone into a fresh path instead of `rm -rf` an old one |
| `Security scan — URL uses raw IP address` on `git clone https://github.com/...` | the shell guard misreads the command | use `gh repo clone app-vitals/shipwright /tmp/swrepo -- --depth 1` |
| `grep SHIPWRIGHT_AGENT_RUNTIME agent/src` returns nothing | the selector lives in the published `agent-runtime` package, not this repo | read `docs/platform/agent-runtime.md`, which is a generated snapshot of that other repo |
| Landing page says eleven crons, code has nine | marketing copy outran `coding-specialty-defaults.ts` | trust the defaults file and the three `enabled: true` flags |
| Cron jobs never fire despite an enabled phase | the phase crons have no schedule of their own; `classifyCronJobsForScheduling` excludes any child of `shipwright-loop` | enable `shipwright-loop`, which is off by default |

## Limits

- The "open source" agent is an open extension over a closed runtime. `@app-vitals/agent-runtime` is an npm dependency at 15.10.0, documented from a separate repository that is not vendored here. The skills and the specialty defaults are readable; the process supervision, session resume and credential handling are not in this tree.
- The gate that actually decides whether code ships is GitHub CI. Step 8 records lint, typecheck, tests and coverage but the skill says failures never block the push, and Step 9b blocks only after six CI fix attempts. Without GitHub Actions, that gate has nothing to poll.
- Merge is a GitHub operation: approval plus every workflow run on the latest commit green, "no runs at all counts as not green". Branch protection is the real policy layer.
- Throughput claims are self-reported. `proof.shipwrightharness.com` reports 300 tasks and 85.8% CI first-pass over 30 days, and the site itself builds from that endpoint with a hardcoded fallback snapshot, so a failed fetch silently serves stale numbers.
- Cost is unmodelled in the repo: every task spends a `sonnet` implementation subagent, a `haiku` spec reviewer, a docs refresher, up to six CI-fix subagents, and cron runs recorded with token and USD cost per run. On a 1,400-package Node repo the pre-ship checks alone are minutes of billing per task.
- Nine agent crons plus per-repo system crons (docs freshness, test readiness, entropy patrol, environments patrol) is a lot of scheduled surface for one team to keep green.

## Where we'd use it

Two ideas transfer to the JobLine factory, and they are the ones I would take:

1. **`required-steps/*.json` plus adherence metrics.** Each mandatory step declares a `proofKind` (`dispatch`, `taskStoreState`, `selfReported`), and a metrics route reports per-command adherences, skipped-with-reason and skipped-with-no-reason. That is the tool-enforced verdict Rajat wants instead of self-marked done, and it can be computed from records the factory already writes.
2. **Single FIFO work-selector with pre-claim and 409 handling.** One loop reads phase toggles, merges task and PR candidates, picks the oldest ready item, claims it, dispatches, and drains until dry. It replaces four racing crons and makes "why did this run?" answerable from one record.

Two do not transfer:

1. **GitHub CI as the arbiter.** JobLine has no CI/PR gating; gates are local hooks and a pre-deploy check. Copying Step 9b would add a gate that never fires, and copying Step 8 as-is would record checks that cannot block a push. The gate has to be inverted: local gate blocks, pre-deploy gate decides.
2. **Review verdicts posted to GitHub PR threads.** The whole review stage is built around pull-request review surfaces: comment threads, `maxFindings` trimming, a script that approves only when no earlier finding is unanswered, and patch phases that resolve threads. Without PR review as the transport, that stage needs a different artefact to carry findings, and the patch phase needs a different trigger than unresolved threads.

The Book device book and the GGT desk work are too small for a factory of this weight; JobLine Pilot is the only project where the task queue is deep enough to justify it.

## Verdict

**Watch.** The gate-evidence design and the single work-selector are directly reusable, and the Codex port proves the Claude Code coupling is an adapter problem rather than a rewrite. The blockers are practical: the runtime and credential layer are a closed npm package, and every real gate ends at GitHub CI and PR review, which is not how Rajat ships.

This week: write the `required-steps` + adherence check for the JobLine factory's own stages, using `plugins/shipwright/references/required-steps/dev-task.json` as the schema. Do not install the plugin or pull the container.

## Evidence

Read-only study. No plugin install, no `docker run`, no Claude credential entered, no code executed from the repo.

- `gh repo clone app-vitals/shipwright /tmp/swrepo -- --depth 1` then `git log -1` → `9f610cc3ec98fb444455a65c6e608b9dac4ac42b`, 2026-12-27
- `cat /tmp/swrepo/version.txt` → `1.505.2`
- `find /tmp/swrepo -path ./.git -prune -o -type f -print | wc -l` → `3328`
- `find plugins/shipwright/skills -mindepth 1 -maxdepth 1 -type d | wc -l` → `45`; `find plugins/shipwright/scripts -maxdepth 1 -type f | wc -l` → `157`
- `grep -c 'enabled: true' admin/src/coding/coding-specialty-defaults.ts` → `3`
- Files read in full or in part: `README.md`, `LICENSE`, `plugins/shipwright/.claude-plugin/plugin.json`, `plugins/shipwright/skills/dev-task/SKILL.md`, `plugins/shipwright/references/required-steps/dev-task.json`, `admin/src/coding/coding-specialty-defaults.ts`, `agent/package.json`, `docs/metrics.md`, `docs/platform/agent-runtime.md`, `docs/platform/agent-runtime-claude.md`, `docs/platform/observability.md` (grep), `site/src/content/docs/the-plugin.mdx`, `the-shipwright-loop.mdx`, `cron-jobs.mdx`, `system-crons.mdx`, `site/src/pages/index.astro`
- **NOT RUN:** `docker run ghcr.io/app-vitals/shipwright-local:latest`, `/plugin install shipwright@shipwright`, `helm install`, any task-store HTTP call, the metrics dashboard. Reason: task specified read-only study and no Claude Code token.
- **NOT VERIFIABLE FROM THIS REPO:** the admin console's credential field name and the OAuth token validation, because both live in `@app-vitals/agent-admin` / `@app-vitals/agent-runtime` 15.10.0, which are npm dependencies, not source in this tree.
- Machine: macOS, Mac mini; clone at `/tmp/swrepo`; nothing assumed about the live site beyond the copy committed in `site/`.
