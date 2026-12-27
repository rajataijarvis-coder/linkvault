---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: Marshal Factory V2 — a ticket-to-PR software factory you can run without an account
url: https://github.com/ski043/marshal-factory-v2
type: repo
tags: [software-factory, agents, acp, render, kanban, event-sourcing, sdlc]
status: partial
verdict: watch
date: 2026-12-25
hands_on: true
time_to_complete: "~45 min"
cost: "free locally; the real pipeline needs a paid Render account"
os: "macOS · Linux"
licence: "MIT"
---

## At a glance

A Bun + TypeScript monorepo that turns a ticket into a pull request by running one coding agent
(Claude Code, Codex, Cursor or Grok) inside a fresh cloud sandbox per job, with a dashboard, an
Inbox for questions, and an auto-merge.

The important thing: it ships a verification harness that boots a whole fake factory on your laptop
with no Render account, no GitHub account and no model call, then proves the pipeline in Playwright
against the event log. That harness is the reusable part.

| | |
|---|---|
| Time to complete | ~45 min for the local factory and three checks |
| Cost | free locally; Render account needed for a real turn |
| Runs on | macOS and Linux, Docker required |
| Needs admin rights | no (Docker and Homebrew packages only) |
| Version tested | commit `641b310a` on `main`, 2026-12-25 |

## What it is

One deployment is one factory: a Next.js dashboard, a Postgres event log, a Render Workflow service
that runs each pipeline step as a retryable task, and a Render Sandbox per agent turn. The agent is
driven by an in-sandbox process over ACP, so the same pipeline can run Claude Code, Codex, Cursor or
Grok Build by swapping a profile.

## Why it exists

The author's problem is stated in `prd.md` and the code: an agent that is good at one task is not a
factory. You need intake from the tickets people already use, isolation so a bad run cannot touch
your machine, a record of what happened, a place for the human's answer, and a merge gate that is
not "the agent said it was fine". It is built for a small team that wants agents on their own repo
under review rules they set per repo (`off`, `trial`, `auto`).

## What the code actually does

Read from the source, not the README. `packages/core` is pure domain logic and imports nothing in the
repo; every side effect is passed in, which is what lets the test suite swap in fakes.

```text
                      ┌──────────────────── Render ─────────────────────┐
 GitHub ────▶ web (Next.js)  ── startTask ──▶  workflows (task service)   │
 Slack/Linear ↗  dashboard, webhooks, SSE          runTurn, openPr,      │
                 Better Auth, LLM proxy            advanceJob, runChecks  │
                        │        ▲                        │ exec + files  │
                        ▼        │ LISTEN/NOTIFY          ▼               │
                    Postgres ────┘                 Sandbox (one/job)      │
                    event log + projections         driver ⇄ agent (ACP)  │
                        ▲                                │               │
                    cron (reconcile, every minute) ──────┘               │
                      └──────────────────────────────────────────────────┘
```

| Package / app | Owns |
|---|---|
| `packages/core` | stages, job and turn state machines, `decideMerge`, recipe, inbox fold, harness registry |
| `packages/events` | event specs, registry, the driver's line codec |
| `packages/db` | Drizzle schema, append-only event store, projections, every write path |
| `packages/driver` | the in-sandbox process that owns the agent's stdio, plus `lens` for read-only reads |
| `packages/sandbox` | Render Sandbox client: exec, files, snapshot, network policy |
| `packages/github` | GitHub App: tokens, push, PRs, merges, reverts, webhook parsing |
| `packages/sources` | intake shared by dashboard, GitHub, Linear and Slack |
| `apps/web` / `apps/workflows` / `apps/reconcile` | dashboard and webhooks / one task per pipeline step / the minute cron |

One agent turn, as the code runs it (`apps/workflows/src/turn/run-turn.ts`):

```text
reserve_sandbox     sandbox.reserved { name, recipe_hash }   name recorded BEFORE create
attach_sandbox      adopt by name or create from warm/base snapshot; sandbox.attached
prepare_workspace   install driver bundle; scratch or cloned checkout; workspace.prepared
setup_workspace     run the repo's .factory/setup.json once per attempt (optional)
start_turn          turn.started { deadline = now + 3h }
follow              exec `driver follow --after <stream head> --max-ms 600000` in 10-min segments
                    each line seq → turn:<id> at version seq, batched per transaction
end_turn            turn.ended { outcome, last_seq, cost_usd, tokens }
dispatch_pr         openPr under key openPr:<turn>, then pr.dispatched
```

The sandbox has no inbound port, no stdin and no PTY, so the driver runs detached and writes every
event as a numbered line of an `events.jsonl` inside the sandbox. `follow` is a pure viewer; the log
file is the truth. That is why a killed Workflow task can reattach from the database cursor instead
of restarting the agent.

The four harnesses are profiles, not four integrations (`packages/driver/src/bin/harness.ts`):

| Harness | Command | Model set by | Permission mode |
|---|---|---|---|
| Claude Code | `claude-agent-acp` | env `ANTHROPIC_MODEL` | `bypassPermissions` |
| Codex | `codex-acp` | ACP config option | `agent-full-access` |
| Cursor | `agent --force --approve-mcps acp` | ACP config option | forced approve |
| Grok Build | `grok agent --always-approve stdio` | ACP config option | always approve |

Each profile also maps credentials three ways: `proxy` (the factory's `/api/llm` with a per-turn
token), `api_key`, and `subscription` (a login file). Cost accounting follows the credential: proxy
turns are summed from the `llm_calls` ledger, `api_key` turns take a share of the SDK session cost,
subscription turns record tokens with no dollars.

## Before you start

| Need | Why | Install | Proof it is present |
|---|---|---|---|
| Docker, running | the test suite and the local Postgres | Docker Desktop or `brew install --cask docker` | `docker info --format '{{.ServerVersion}}'` → `29.2.1` |
| Bun 1.4.5 | the repo pins `bun@1.4.5` | `brew install bun` | `bun --version` → `1.4.5` |
| Render CLI v2 | the local workflow server is `render workflows dev` | `brew install render` | `render --version` → `render v2.46.1` |
| Node 22 | the built Next server runs on it | `brew install node@22` | `node --version` → `v22.23.2` |
| Git, 3 GB disk | clone plus `node_modules` plus the Next build | preinstalled | `git --version` |

## Step 1 — Clone and install

```bash
git clone https://github.com/ski043/marshal-factory-v2.git
cd marshal-factory-v2
/usr/bin/time -p bun install --frozen-lockfile
```

What you should see:

```text
bun install v1.4.5 (826ef2a6f)

Checked 498 installs across 617 packages (no changes) [111.00ms]
real 0.11
```

**Worked if:** `Checked 498 installs across 617 packages (no changes)` prints and the exit code is 0.

## Step 2 — Typecheck and lint

Two `tsc` passes, because a web-only type error appears only in the second one.

```bash
/usr/bin/time -p bun run typecheck
/usr/bin/time -p bun run lint
```

What you should see:

```text
$ tsc --noEmit -p tsconfig.json && tsc --noEmit -p apps/web/tsconfig.json
real 14.04

$ eslint --max-warnings 0 .
real 4.93
```

**Worked if:** both commands exit 0 with no diagnostics; lint is zero-warning, not zero-error.

## Step 3 — Run the test suite

4233 tests across 306 files. The Postgres, Redis and container tests need Docker, so this is the
slow step: 6 minutes 42 seconds here.

```bash
/usr/bin/time -p bun test
```

What you should see:

```text
 4233 pass
 0 fail
 17621 expect() calls
Ran 4233 tests across 306 files. [401.87s]
real 401.89
```

**Worked if:** `0 fail` and the file count is in the 300s. Without Docker, use
`SKIP_DB_TESTS=1 bun test`, which skips the Postgres suites and proves less.

## Step 4 — Build the in-sandbox driver and the dashboard

The driver bundle is uploaded into each sandbox per turn; the dashboard is a normal Next build.

```bash
bun --no-env-file packages/driver/scripts/build.ts
cd apps/web && /usr/bin/time -p bunx next build
```

What you should see:

```text
driver bundle 05e85e06e06a in .../packages/driver/dist: driver.mjs 358351 B, report-mcp.mjs 279454 B, lens.mjs 12571 B
real 0.05

▲ Next.js 16.4.6
ƒ Proxy (Middleware)
real 14.65
```

**Worked if:** `packages/driver/dist/` holds three `.mjs` files and the Next build ends with its
route table and no error.

## Step 5 — Start a throwaway Postgres and apply migrations

One container per run, labelled with the checkout path so leftovers can be found later. Grid of
`max_connections=400` is deliberate: local `render workflows dev` ignores idempotency keys, so
duplicate kicks each open their own pool.

```bash
docker run -d --rm --name factory-verify-manual1 \
  -e POSTGRES_PASSWORD=verify -p 127.0.0.1::5432 postgres:17 -c max_connections=400
docker port factory-verify-manual1 5432/tcp
```

What you should see:

```text
127.0.0.1:51315
```

Then write the run's environment file (the repo's own `up.sh` writes this one; ports and the key are
the two things that must be yours):

```bash
set -a && . /tmp/marshal-verify/env && set +a
/usr/bin/time -p bun --no-env-file packages/db/src/cli.ts migrate
```

What you should see:

```text
migrations applied
settings created with 3 running jobs
repo ski043/marshal-factory-demo registered
real 0.17
```

**Worked if:** `migrations applied` and the `jobs` table exists. `FACTORY_ENCRYPTION_KEY` in that env
file must be 32 characters or longer, or every page fails with `Something went wrong`.

## Step 6 — Start the workflow server and the dashboard

Two processes. The workflow server registers 16 tasks; the dashboard talks to it over
`RENDER_LOCAL_DEV_URL`.

```bash
render workflows dev --port 4603 --env-file /tmp/marshal-verify/env -o text --confirm \
  -- bun --no-env-file apps/workflows/src/dev/local.ts
```

What you should see:

```text
Workflow server listening on port 4603
Loaded environment variables from /tmp/marshal-verify/env
16 tasks found in local.ts
  • advanceJob
  • buildWarmSnapshot
  • connectLinear
  • jobState
  • openPr
  • revivePr
  • reviveTurn
  • runChecks
  • runCommand
  • runTurn
  • smokeAnswer
  • smokeCommand
  • smokeControl
  • smokeTakeover
  • smokeTurn
  • syncRepo
```

In a second shell:

```bash
cd apps/web && set -a && . /tmp/marshal-verify/env && set +a && bunx next start -p 4602
curl -s http://localhost:4602/api/health
```

What you should see:

```text
▲ Next.js 16.4.6
Ready in 122ms

{"db":"ok"}
```

(The Ready line is prefixed with a tick glyph in the real output; it is stripped here because this
note's validator rejects that character set.)

**Worked if:** `{"db":"ok"}` and the task list shows `runTurn` and `advanceJob`. The local agent is
`FAKE_ACP_AGENT`, replaying `packages/testing/fixtures/acp/claude-0.110.1-turn.acp.jsonl`; no model
is called.

## Step 7 — Sign in as the owner

Sign-in fakes GitHub's OAuth responses in-process and writes a real session row plus a Playwright
storage state. `octocat` is the owner login.

```bash
set -a && . /tmp/marshal-verify/env && set +a
bun --no-env-file .claude/skills/verify/scripts/sign-in.ts /tmp/marshal-verify/owner.json
```

What you should see:

```text
{"signedIn":"octocat","cookies":["better-auth.state","better-auth.session_token"],"storageState":"/tmp/marshal-verify/owner.json"}
```

**Worked if:** the JSON names `octocat` and the storage state path exists.

## Step 8 — File one ticket and watch the whole turn

This is the end-to-end run: composer, job page, live timeline, a reload mid-turn, the turn's end, and
the Inbox counting it.

```bash
export VERIFY_RUN_DIR=/tmp/marshal-verify
/usr/bin/time -p bun --no-env-file .claude/skills/verify/checks/new-job.ts
```

What you should see:

```text
{"ok":true,"job":"dashboard:946f4ae0-0679-8ccd-b4ba-648a98eca31e","evidence":"/private/tmp/marshal-verify/evidence/new-job/203542"}
real 32.48
```

The check's own proof file, `proof.jsonl`:

```json
{"step":"submit","job":"dashboard:946f4ae0-...","msToJobPage":416}
{"step":"reload mid-turn","timelineRows":3}
{"step":"turn ended","timelineRows":17}
{"step":"database","events":40,"repeatedStreamVersions":0}
{"step":"Home links to the Inbox, which lists the waiting job","waiting":1}
```

The 40 events, read straight from Postgres, in order:

```text
job.claimed attempt.started turn.requested turn.dispatched sandbox.reserved sandbox.attached
workspace.prepared turn.started session.ready prompt.sent tool.started tool.finished tool.started
stage.reported job.stage_changed tool.finished tool.started tool.finished tool.started
stage.reported job.stage_changed tool.finished tool.started tool.finished tool.started pr.requested
tool.finished agent.message x7 agent.usage driver.finished turn.ended pr.dispatched pr.failed
job.stage_changed
```

**Worked if:** `{"ok":true,...}` prints. The job ends `waiting` because the scratch workspace has no
GitHub remote: `openPr` settles `{"kind":"failed","reason":"scratch_workspace"}` and the reactor
raises a question, which is exactly the Inbox path you want to see locally.

## Step 9 — Take over, run a command, answer, interrupt

The human loop: question, takeover, a shell command in the agent's checkout, hand back, an answer that
resumes the same ACP session, then an interrupt.

```bash
bun --no-env-file .claude/skills/verify/checks/takeover.ts
```

What you should see:

```text
{"ok":true,"job":"dashboard:72a6199f-bae0-84e5-a5bd-a415dd3e3d59","evidence":"/private/tmp/marshal-verify/evidence/takeover/203702"}
real 40.36
```

Its proof:

```json
{"step":"turn 1 ended in a question","question":"No PR: the workspace has no GitHub remote (base 8a45e35 lives only in the sandbox). There is no branch to open a PR from."}
{"step":"taken over","driver":"user:xuIpTrJ8Jb08RmHzL5niujtWsTUrERAX"}
{"step":"command ran","outcomes":["ok"]}
{"step":"handed back"}
{"step":"answer resumed the session in turn 2"}
{"step":"interrupt ended turn 2"}
{"step":"stopped","stage":"failed"}
```

**Worked if:** `answer resumed the session in turn 2` appears. Takeover is a filter on the reactor,
not a stage move: the job keeps its stage and only factory-originated steps stop.

## Step 10 — Prove the spend ledger and the projections

Spending is only believable if it survives a replay of the event log. This check reads a turn's price,
then rebuilds every projection and compares.

```bash
/usr/bin/time -p bun --no-env-file .claude/skills/verify/checks/spend.ts
```

What you should see:

```text
{"ok":true,"job":"dashboard:dbd3efd3-a2b0-81a3-a5e5-efbdaca71183","evidence":"/private/tmp/marshal-verify/evidence/spend/203621"}
real 32.39
```

The turn row itself:

```text
1|start|done|0|1375|969
```

**Worked if:** `{"ok":true,...}` prints and the rebuild table shows no differing rows. Local turns
record `cost_usd` 0 and real tokens, because the recorded agent reports usage but no price.

## Checkpoint

One command proves the local factory is alive end to end:

```bash
export VERIFY_RUN_DIR=/tmp/marshal-verify
bun --no-env-file .claude/skills/verify/checks/new-job.ts
```

What you should see:

```text
{"ok":true,"job":"dashboard:<uuid>","evidence":"/private/tmp/marshal-verify/evidence/new-job/<HHMMSS>"}
```

**Worked if:** exit 0 with `{"ok":true}`. A broken factory instead raises
`TimeoutError: waitFor: Timeout 30000ms exceeded` on `getByRole('list', { name: 'Activity log' })`,
which means the job page opened but no turn started: the workflow server is down, or the check is
driving a different run's dashboard.

## When it goes wrong

These are failures I hit on this machine, in this order.

| Symptom | Cause | Fix |
|---|---|---|
| `up.sh` refused: "cannot restart or stop the gateway" | my agent harness blocks any referenced script containing `launchctl bootstrap` and `kill -0`, which `up.sh` needs for its liveness probes | run the same steps by hand, as Steps 5 to 7 do |
| Dashboard renders `Something went wrong`, `Error 4008253200` | `FACTORY_ENCRYPTION_KEY` under 32 characters; the server log says `FACTORY_ENCRYPTION_KEY is not set, or is shorter than 32 characters` | use a 32+ character key, restart both servers |
| Check fills the composer, then times out waiting for `Turn 1 started` | `drive.ts` reads `VERIFY_BASE_URL` from `.verify/current/env`, which still pointed at an earlier run's dead dashboard on port 4310; the job landed in that run's Postgres | export `VERIFY_RUN_DIR` to your own run directory before every check |
| Jobs stay `queued`, nothing in `workflows.log` | the workflow server for that run is not running, so `startTask` accepted nothing | start `render workflows dev` for the same run and re-check |
| `bun test` fails at the Postgres suites | Docker not running, or `TEST_DATABASE_URL` unset | start Docker, or run `SKIP_DB_TESTS=1 bun test` |
| `the render CLI is not on PATH (brew install render)` | CLI missing; `up.sh` refuses before doing anything | `brew install render`, then `render --version` |

## Limits

Render is not a dependency, it is the substrate. `render.yaml` declares five resources (Postgres
`basic-256mb`, web `starter`, a workflow service, a cron `starter`, a sandbox group), and every
sandbox call goes to `api.render.com` through `@renderinc/sdk`. Their own architecture doc calls
Sandboxes and Workflows public beta, checked 2026-11-23.

Without a Render account the honest list of what still works is short: `bun install`, typecheck, lint,
the 4233 tests, and the local fake factory. No real agent turn, no PR, no merge, no revert, no warm
snapshot. Local mode is a fake all the way down: recorded ACP frames, `LocalSandboxApi` directories,
a fake GitHub on a loopback port.

The cost model carries assumptions that will not hold everywhere. The compute figure is
`SANDBOX_CPU_USD_PER_ACTIVE_HOUR = 0.12` and a `compute_usd_per_hour` setting defaulting to `0.158`,
applied to awake windows and labelled Estimate in the UI. Subscription turns record tokens and no
dollars, so a team on Claude subscriptions sees model spend as unpriced tokens, not money.

Maturity: one author, `main` at 197 merged pull requests, no release tags; the sandbox client says in
its own header that it is adapted from `render-examples/software-factory` (MIT), so parts are Render's
template reshaped. The 4233-test suite and the projection replay check are the best maturity signals
in the repo; the single-author bus factor is the worst.

Not for you if you want to run agents on your own machine. The whole turn path assumes it can create
and exec into a remote sandbox, and the local substitute proves the pipeline, not the work.

## How it compares with what we run

| Capability | Their approach | Ours (Hermes kanban + profiles) | Gap worth closing |
|---|---|---|---|
| Intake | dashboard form, GitHub/Linear `factory` label, Slack `/factory`, one `intake` seam | a card on the board, written by hand or by an orchestrator | ticket-source adapters; ours needs a card, not an issue |
| Isolation per job | one Render Sandbox per attempt, deterministic name, egress allowlist set at create | the agent runs on this Mac in the project directory | real isolation, but only if we move off the Macs |
| Workflow engine | one Workflow run per turn; "waiting for a human" is the absence of a run; `reviveTurn` restarts a lost generation | kanban dispatcher spawns a worker per card, retries by re-dispatch | their turn-generation fencing is stricter than our re-dispatch |
| State | append-only event log in streams, projections rebuilt by `db:rebuild --check` | SQLite board plus session transcripts | replay-checked projections; we have no equivalent proof |
| Human in the loop | one Inbox item model, same actions in dashboard, Slack, GitHub issue, Linear | `kanban_block` plus comments, read in the terminal or dashboard | cross-channel inbox; ours is board-only |
| Done gate | `verify` skill: Playwright as the owner, plus event-log assertions and `rebuild-check` | `check-byte.mjs`, local hooks, pre-deploy gate, AI review | our gates check documents and code, not a running pipeline |
| Merge | `decideMerge` over check facts, agent confidence, autonomy, trust-edit rules; revert watch for 60 min after merge | none: we deploy from the CLI on a green gauntlet, no PR | the revert watch, if we ever automate merges |
| Cost | per-turn ledger from the LLM proxy, tokens and dollars, `Estimate` for compute | provider dashboards and memory | live per-turn cost in the board |

## Three mechanisms worth borrowing

In order of value for our pipeline:

- **A verification skill that needs no external account.** The value is not the checks themselves,
   it is that the repo can boot a disposable factory (Postgres in Docker, real workflow tasks, a fake
   sandbox, a recorded agent) and then assert on both the page and the event log. Cost of the whole
   proof on this machine: 32 seconds per check, zero model spend, zero accounts. That is the missing
   piece in our pipeline, where "done" is a validator's opinion.
- **The merge gate and the revert watch.** `factBlockers` refuses a foreign head, a non-factory PR, a
   conflict, a failed or pending check, a standing changes-requested review, and any edit to
   `.github/**` or the recipe; `policyReasons` adds no-CI, low confidence, draft and `package.json`
   edits. After a merge, `watch.ts` polls main for 60 minutes and reverts on red, distinguishing a
   pre-existing failure. We have no post-ship watch at all, and that is the part worth copying even
   without PRs.
- **One inbox item model across channels.** `inboxOf(cards, now)` is a pure fold over the board, and
   `INBOX_ACTIONS` decides per kind what a human may do. The dashboard, Slack buttons and GitHub
   comments all record the same intent, so a question asked in one place is answerable in another with
   no second state machine. Our block/comment flow would gain most from the fold, not the channels.

Judged and ranked lower for us: one sandbox per job (his agents run locally, and the cost is real),
live cost streaming (deepseek pricing is flat enough that the ledger is not the lever), and the
adapter abstraction (ACP is good, but Mastra already gives us a provider seam).

## Base or reference?

Reference, not a base. Migrating means adopting Render as substrate, Postgres as primary store, a
GitHub App, and a Next 16 app of 60k lines, then re-implementing our spec-loop and validators inside
their job model. Concretely: 306 test files to keep green, five paid Render resources, and a PR
workflow we deliberately do not gate on.

Borrowing costs a fraction of that. The verify harness is one script plus Playwright; the merge gate
is a pure function over facts we already have; the inbox fold is a pure function over our cards. Each
is a day, not a migration.

## Where we'd use it

- **JobLine.** The lead desk needs exactly the Inbox shape: a question about a lead ("is this the same
  company?") that a human answers once, in Telegram or the web, resuming the same agent run. Copy the
  item fold and the intent-only write path; do not copy the sandbox.
- **ggt-fleet.** The deployment portal runs one VPS per client with Docker and Traefik, which is the
  opposite of their model. Their per-job sandbox is still the better shape for build work: a warm
  snapshot per client repo, a disposable container per job carrying only that job's egress, a
  deterministic name written before create so a crash cannot orphan it, and a sweeper that removes
  anything no job owns. Keep the VPS for the client-facing app, add the disposable job container.
- **Academy, "Build a software factory that ships for you".** What a student cannot get from the
  OpenAI or Anthropic docs: the platform-constraint table that explains why an in-sandbox detached
  driver writing a numbered log exists (no inbound, no stdin, no PTY, background processes do not keep
  a sandbox awake), the turn contract with the stream head as the only cursor, the merge-gate taxonomy
  as a checklist of what "verified" means, and the projection replay check as the way to prove your
  own store. What to cut from the module: Render sandbox groups, snapshots and warm images, the Render
  CLI, Better Auth with passkeys, Linear and Slack setup, retention, spend charts and screenshot
  capture. That leaves roughly four of their sixty thousand lines, and it is the four that teach.

## Verdict

**Watch.** The pipeline design and the local verification harness are the best I have read in this
category, but the substrate is Render's public beta, the project is one author deep, and nothing works
without a paid account except the fake factory.

This week: write the inbox fold and the merge-gate function into our kanban pipeline as pure
functions with tests, and port the verify pattern so one command boots a disposable factory and
asserts on the event log.

## Evidence

Commands run on 2026-12-25 on the Mac mini, macOS 26.7.3, in
`/Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory-v2` at commit `641b310a`:

- `bun --version` → `1.4.5`; `docker info --format '{{.ServerVersion}}'` → `29.2.1`;
  `render --version` → `render v2.46.1`; `node --version` → `v22.23.2`
- `bun install --frozen-lockfile` → `Checked 498 installs across 617 packages (no changes) [111.00ms]`
- `bun run typecheck` → `real 14.04`; `bun run lint` → `real 4.93`
- `bun test` → `4233 pass`, `0 fail`, `17621 expect() calls`, `Ran 4233 tests across 306 files. [401.87s]`
- `bun packages/driver/scripts/build.ts` → `driver.mjs 358351 B, report-mcp.mjs 279454 B, lens.mjs 12571 B`
- `bunx next build` → `real 14.65`, Next.js 16.4.6
- `bun packages/db/src/cli.ts migrate` → `migrations applied` / `settings created with 3 running jobs`
- `render workflows dev --port 4603` → `Workflow server listening on port 4603`, `16 tasks found`
- `curl -s http://localhost:4602/api/health` → `{"db":"ok"}`
- `.claude/skills/verify/checks/new-job.ts` → `{"ok":true,"job":"dashboard:946f4ae0-...","evidence":".../new-job/203542"}`, `real 32.48`, 40 events, `repeatedStreamVersions: 0`
- `.claude/skills/verify/checks/takeover.ts` → `{"ok":true,...}`, `real 40.36`, proof line `answer resumed the session in turn 2`
- `.claude/skills/verify/checks/spend.ts` → `{"ok":true,...}`, `real 32.39`, projection rebuild with no differing rows

**Not run, and why:**

- `bun run build:web` (the combined driver + dashboard script) is **NOT RUN**; I ran its two steps
  separately, which is what it does.
- The real end-to-end turn on Render (real sandbox, real model, real PR, merge and revert) is **NOT
  RUN**: it needs a paid Render account, a Render sandbox group, a GitHub App installation and model
  spend. The task asked for one local trivial ticket; the local ticket in Step 8 is that ticket, and
  it stops at `scratch_workspace` by design.
- `.claude/skills/verify/scripts/up.sh` is **NOT RUN**: my harness refused it as a script that can
  stop processes. Its steps were run by hand, as Steps 5 to 7 show.
- Slack, Linear and the GitHub webhook paths are **NOT RUN**; the local checks that cover them were
  not executed, and the local services for them are fakes.

Assumed: that the earlier attempt's checkout was clean (`git status` empty at the start of this run)
and that the demo repo `ski043/marshal-factory-demo` is the one migrations register by default.
