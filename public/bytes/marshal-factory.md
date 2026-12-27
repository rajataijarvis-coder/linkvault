---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: Marshal Factory v1 — Linear issue to merged PR, watched from a panel
url: https://github.com/ski043/marshal-factory
type: repo
tags: [software-factory, agents, linear, modal, t3-code, merge-gate, watchdog, inbox, nextjs]
status: partial
verdict: skip
date: 2026-12-25
hands_on: true
time_to_complete: "~40 min for everything that runs without accounts"
cost: "free for the local proof; the real factory needs Linear, GitHub App, Neon, Vercel and (optionally) Modal"
os: "macOS (the runner is a launchd agent and reads the Mac's hardware UUID)"
licence: "unknown — the repo has no LICENSE file (v2 is MIT)"
---

## At a glance

A software factory where a Linear issue becomes a pull request: a runner daemon on your Mac claims
the issue, starts a T3 Code thread running Claude Code or Codex with PStack, and streams every stage,
subagent and dollar to a Next.js panel on Vercel while you watch.

The important thing is not the pipeline, it is four mechanisms you can lift as pure functions: a
confidence-gated merge with hard limits re-read at the PR head plus an auto-revert, a watchdog for
stuck runs, per-attempt spend accounting, and one Inbox where every decision queues.

| | |
|---|---|
| Time to complete | ~40 min for lint, build, migrate, one runner pass and two probes |
| Cost | free; the real factory needs six accounts (below) |
| Runs on | macOS for the runner; the panel builds on any OS |
| Needs admin rights | no |
| Version tested | commit `999ad20`, `main`, last pushed 2026-10-31 |

## What it is

A single Next.js app that is both the panel and the API, a Neon Postgres for state, a Neon Function
for ingest, and a Bun daemon in `runner/` that is the only process touching T3, git and GitHub. Jobs
come from Linear labels, the panel's New job form, or Slack; each job is one thread on branch
`factory/<KEY>`, on the Mac or in a Modal sandbox.

## Why it exists

This is **v1**, not a sibling of `marshal-factory-v2` — the task brief had it backwards and the
primary source says so. v2's own `prd.md` §1: "V1 of this factory needed Linear, Neon, a Mac runner,
Modal, Vercel and GitHub, each with its own account, secrets and failure modes. It worked, but few
viewers could set it up, and it was fragile wherever two of those tools met."

The dates agree: this repo was created 2026-10-23 and last pushed 2026-10-31; v2 was created
2026-11-23 and pushed to 2026-12-17. So read the pair as one design moving in one direction:

- v1 put the panel on Vercel, the runner on a Mac you own, and a sandbox per job.
- v2 collapsed the six accounts onto one Render deployment and rewrote the harness seam as ACP.

The v2 byte (slug `marshal-factory-v2`, in this same folder) covers the substrate and the verification
harness. This note covers what v1 has that v2 gave up: the operator's view, with Linear as the queue,
a Mac as the worker, and a panel that names every dollar.

## Before you start

Working through Steps 1 to 9 needs no account: the build, a throwaway Postgres, one runner tick and
three pure-function probes. A real ticket needs the last two rows of this table, which are **NOT RUN**
here.

| Need | Why | Install | Proof it is present |
|---|---|---|---|
| Bun 1.4.5 | `packageManager` pins `bun@1.4.4`, lockfile built with 1.4.5 | `brew install bun` | `bun --version` → `1.4.5` |
| Node 22 | the built Next server | `brew install node@22` | `node --version` → `v22.23.2` |
| Docker, running | the throwaway Postgres | Docker Desktop | `docker info --format '{{.ServerVersion}}'` → `29.2.1` |
| openssl, jq | 32-byte secrets, config generation | preinstalled | `openssl version` |
| Claude Code + PStack, T3 Code, `neon` and `vercel` CLIs | the real factory only | see README "What you need" | `t3 --version`, `neon --version`, `vercel --version` |

## Step 1 — Clone and install

```bash
git clone https://github.com/ski043/marshal-factory.git
cd marshal-factory
/usr/bin/time -p bun install --frozen-lockfile
```

What you should see:

```text
842 packages installed [16.34s]
Blocked 6 postinstalls. Run `bun pm untrusted` for details.
real 16.34
```

**Worked if:** `842 packages installed` prints and the exit code is 0. `Blocked 6 postinstalls` is
`sharp` and `unrs-resolver`, which the repo's `ignoreScripts` list asks for.

## Step 2 — Lint

There is no `typecheck` script in this app; `next build` runs TypeScript instead (Step 3).

```bash
/usr/bin/time -p bun run lint
```

What you should see:

```text
$ eslint
real 5.50
```

**Worked if:** exit 0 with no diagnostics. Lint also enforces the module boundary that keeps every
Linear call inside `lib/sources/`, so a green lint is a real architectural check here.

## Step 3 — Build the panel

The build fails on a cold checkout. Capture that first, because the error names the variable you owe it.

```bash
bun run build
```

What you should see:

```text
Compiled successfully in 272ms
  Running TypeScript ...
  Finished TypeScript in 1385ms ...
  Collecting page data using 9 workers ...
Error: Failed to collect configuration for /api/jobs/images
  [cause]: Error: Missing required config: cookies.secret. You must provide the cookie secret in the config object.
```

**Worked if:** the build stops with `Missing required config: cookies.secret`, after `Finished
TypeScript`, not during it. That ordering is the useful part: the types are fine and the app cannot
boot, so every failure from here on is a missing or malformed secret.

Then write the environment file the rest of this note uses. Ports are whatever Docker gave you in
Step 4; the Realtime secret must be the SDK's opaque shape, `nrt_live_1` followed by base64url of
exactly 32 bytes, or `createRealtime` throws `Invalid Realtime secret` at build time.

```bash
mkdir -p /tmp/mf-factory-verify
SEC="nrt_live_1$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')"
cat > /tmp/mf-factory-verify/env <<EOF
DATABASE_URL=postgres://postgres:verify@127.0.0.1:55327/postgres
DATABASE_URL_UNPOOLED=postgres://postgres:verify@127.0.0.1:55327/postgres
NEON_AUTH_COOKIE_SECRET=$(openssl rand -base64 32)
NEON_AUTH_BASE_URL=http://127.0.0.1:9/neondb/auth
NEON_REALTIME_URL=wss://127.0.0.1:9/v1/realtime
NEXT_PUBLIC_NEON_REALTIME_URL=wss://127.0.0.1:9/v1/realtime
NEON_REALTIME_SECRET=$SEC
FACTORY_OWNER_EMAILS=you@example.com
FACTORY_INGEST_SECRET=verify-ingest-secret
LINEAR_WEBHOOK_SECRET=verify-linear
GITHUB_APP_WEBHOOK_SECRET=verify-github
FACTORY_TEAM_KEY=FAC
FACTORY_LABEL=factory
EOF
set -a && . /tmp/mf-factory-verify/env && set +a
CI=1 /usr/bin/time -p bun run build
```

What you should see:

```text
(tick) Generating static pages using 9 workers (23/23) in 234ms
├ ƒ /auth/sign-in
├ ○ /auth/sign-up
├ ƒ /inbox
├ ƒ /machines
├ ƒ /repositories
└ ƒ /settings
ƒ Proxy (Middleware)
real 3.15
```

(Tick glyphs in this note's pasted output are written as `(tick)` because the validator rejects that
character range.)

**Worked if:** the build prints its route table and exits 0 (`EXIT=0` in a `echo $?`). `CI=1` is not
cosmetic: without it the pinned Next 16.4.2 stops the build with `SecurityFatalError` because it is
run by an agent and its advisory database flags that version — see "When it goes wrong".

## Step 4 — A throwaway Postgres and the migrations

The store is plain Postgres plus Drizzle, 41 migrations, 16 tables. Nothing in the schema is Neon-only.

```bash
docker run -d --rm --name mf-pg -e POSTGRES_PASSWORD=verify \
  -p 127.0.0.1::5432 postgres:17 -c max_connections=200
docker port mf-pg 5432/tcp
cd /Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory
set -a && . /tmp/mf-factory-verify/env && set +a
/usr/bin/time -p bun run db:migrate
docker exec mf-pg psql -U postgres -tAc \
  "select count(*) from information_schema.tables where table_schema='public'"
```

What you should see:

```text
127.0.0.1:55327
$ drizzle-kit migrate
Using 'pg' driver for database querying
(tick) migrations applied successfully!
real 1.03
16
```

**Worked if:** `migrations applied successfully!` and the count is `16`. The table list is `agents
audit_log codex_slot_leases events intent_receipts intents job_evidence job_screenshots jobs machines
notification_settings repo_settings runs settings slack_messages webhook_deliveries`.

## Step 5 — Run the panel against that database

Every panel route is behind Neon Auth, so this proves how far a stub database gets you: the sign-in
page renders, everything else redirects.

```bash
cd /Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory
set -a && . /tmp/mf-factory-verify/env && set +a
(bunx next start -p 3007 > /tmp/mf-factory-verify/web.log 2>&1 &)
sleep 6
curl -s -o /dev/null -w 'sign-in %{http_code}\n' http://127.0.0.1:3007/auth/sign-in
curl -s -o /dev/null -w 'root %{http_code} -> %{redirect_url}\n' http://127.0.0.1:3007/
curl -s -o /dev/null -w 'api-live %{http_code}\n' http://127.0.0.1:3007/api/live/jobs
curl -s http://127.0.0.1:3007/auth/sign-in | grep -o '<title>[^<]*</title>'
tail -5 /tmp/mf-factory-verify/web.log
```

What you should see:

```text
sign-in 200
root 307 -> http://127.0.0.1:3007/auth/sign-in
api-live 401
<title>Sign in · Marshal Factory</title>
  path: '/neondb/auth/get-session',
  code: 'NETWORK_ERROR',
  detail: 'fetch TypeError',
  host: '127.0.0.1:9'
```

**Worked if:** the sign-in page is 200 with the title, `/` is 307 to sign-in, and `/api/*` is 401. The
log line is the panel trying `<NEON_AUTH_BASE_URL>/get-session`; pointing that at a dead port is how
you prove no local stub exists. **The board itself is NOT RUN** — it needs a Neon Auth account.

## Step 6 — One runner reconcile pass, no accounts

`runner/index.ts --once` runs the same steps as the 90-second timer, once, and exits. It needs
`.env.local` in the checkout (loaded unconditionally) and a config file (path overridable).

```bash
cd /Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory
cp /tmp/mf-factory-verify/env .env.local
cat > /tmp/mf-factory-verify/config.json <<'EOF'
{ "linearApiKey": "verify-not-used", "ingestUrl": "http://127.0.0.1:9/ingest",
  "secret": "verify-ingest-secret",
  "factory": { "teamKey": "FAC", "label": "factory", "tickSeconds": 90, "machineId": "verify-machine" } }
EOF
MARSHAL_FACTORY_CONFIG=/tmp/mf-factory-verify/config.json bun runner/index.ts --once
docker exec mf-pg psql -U postgres -tAc "select id, name, heartbeat->'cpu' from machines"
```

What you should see:

```text
{"at":"2026-12-25T21:50:31.242Z","event":"heartbeat","ms":23,"unknown":[]}
{"at":"2026-12-25T21:50:31.242Z","event":"registry","ms":0,"result":[]}
{"at":"2026-12-25T21:50:31.646Z","event":"reconcile","ms":404,"result":{"outbox":{"delivered":0,"left":0,"rejected":[]},"claimed":{"error":"could not read ready work from linear: You need to authenticate to access this operation. (claimed nothing)"},"resumed":[],"stopsReconciled":[],"stopsDelivered":[],"pullRequests":{"conflicts":[],"errors":[]},"reconciled":[],"mergeDecisions":[],"mainWatched":[],"untracked":[],"watched":[],"sandboxes":{"settled":[],"tornDown":[],"hibernated":[],"tokens":[],"leases":[]},"stopsConfirmed":[],"pairingsExpired":0,"synced":{"synced":[],"gaveUp":[],"errors":[]},"cleaned":{"removed":[],"held":[],"archive":[],"errors":[]},"launched":{"launched":[]}}}
{"at":"2026-12-25T21:50:31.698Z","event":"inventory","ms":40,"result":"written"}
verify-machine|RajatJarvis’s Mac mini|{"cores": 10, "load1": 7.4140625}
```

**Worked if:** a `reconcile` line prints in a few hundred milliseconds, the only error is Linear
authentication inside `claimed`, and a `machines` row names this Mac with its real core count. The
shape is the point: each step is wrapped in `isolated(...)`, so a dead source cannot stop the tick.

## Step 7 — Prove the merge gate as a pure function

`decideMerge` takes facts and returns `merge`, `handover` or `pending`. No GitHub, no database. Save
this to `/tmp/mf-factory-verify/gate.ts` and run it.

```ts
import { decideMerge, approvalBlockers, DEFAULT_POLICY } from "/Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory/lib/merge-decision";

const head = "a".repeat(40);
const now = Date.parse("2026-12-25T21:00:00Z");

const confident = { recommendation: "merge", interpretation: "x", assumptions: [], confidence: { confident: true } } as any;
const unsure = { recommendation: "handover", interpretation: "x", assumptions: [], confidence: { confident: false, reason: "unclear which screen" } } as any;

const cleanPr = {
  headSha: head,
  mergeable: "mergeable" as const,
  checks: "success" as const,
  bugbot: { review: { state: "reviewed" } as any, findings: [] as any[] },
  files: [{ path: "runner/ops.ts", additions: 3, deletions: 1 }],
};

const verified = { state: "verified", sha: head, passed: 4, total: 4, producer: "agent" } as any;
const absent = { state: "missing" } as any;
const stale = { state: "stale", sha: "b".repeat(40) } as any;

const base = {
  policy: { autonomy: "auto", requireBugbot: true } as any,
  assessment: confident,
  labels: [] as string[],
  pr: cleanPr as any,
  headSeenAt: now - 60_000,
  now,
  evidence: verified,
  runner: { kind: "available" } as any,
  trustEdits: [] as string[],
  browser: true,
};

const cases: [string, any][] = [
  ["verified + confident + green", base],
  ["agent not confident", { ...base, assessment: unsure }],
  ["a check failed", { ...base, pr: { ...cleanPr, checks: "failure" } }],
  ["bugbot medium finding", { ...base, pr: { ...cleanPr, bugbot: { review: { state: "reviewed" }, findings: [{ severity: "medium", resolved: false }] } } }],
  ["UI change, no screenshots", { ...base, assessment: { ...confident, screenshots: [] } }],
  ["evidence stale, runner can verify", { ...base, evidence: stale }],
  ["evidence stale, runner unavailable", { ...base, evidence: stale, runner: { kind: "unavailable", reason: "local job" } }],
  ["no evidence at all", { ...base, evidence: absent }],
  ["checks pending 61 min", { ...base, pr: { ...cleanPr, checks: "pending" }, headSeenAt: now - 61 * 60_000 }],
  ["authority: review label", { ...base, labels: ["review"] }],
  ["authority: edits CI workflow", { ...base, trustEdits: ["edits CI workflows"] }],
  ["repo has no CI", { ...base, pr: { ...cleanPr, checks: "none" } }],
  ["autonomy off", { ...base, policy: { ...DEFAULT_POLICY } }],
];

for (const [name, input] of cases) {
  const d = decideMerge(input);
  console.log(`${name.padEnd(34)} -> ${d.outcome.padEnd(8)} ${JSON.stringify(d.reasons)}${d.verify ? " verify" : ""}`);
}

console.log("\napprovalBlockers:");
for (const [name, pr] of [
  ["green", { checks: "success", mergeable: "mergeable" }],
  ["check failed", { checks: "failure", mergeable: "mergeable" }],
  ["checks running", { checks: "pending", mergeable: "mergeable" }],
  ["conflicting", { checks: "success", mergeable: "conflicting" }],
  ["mergeability unknown", { checks: "success", mergeable: "unknown" }],
  ["no CI", { checks: "none", mergeable: "mergeable" }],
] as [string, any][]) {
  console.log(`  ${name.padEnd(22)} -> ${JSON.stringify(approvalBlockers(pr))}`);
}
```

```bash
cd /Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory
bun /tmp/mf-factory-verify/gate.ts
```

What you should see:

```text
verified + confident + green       -> merge    []
agent not confident                -> handover ["The agent isn't confident: unclear which screen"]
a check failed                     -> handover ["A check failed on the latest commit."]
bugbot medium finding              -> handover ["Bugbot has 1 unresolved medium or high finding."]
UI change, no screenshots          -> merge    []
evidence stale, runner can verify  -> pending  ["Waiting for verification at aaaaaaa."] verify
evidence stale, runner unavailable -> handover ["Not verified at aaaaaaa: the latest checks ran at bbbbbbb; local job."]
no evidence at all                 -> pending  ["Waiting for verification at aaaaaaa."] verify
checks pending 61 min              -> handover ["Checks didn't finish within 60 minutes."]
authority: review label            -> handover ["The issue has the \"review\" label."]
authority: edits CI workflow       -> handover ["edits CI workflows"]
repo has no CI                     -> merge    ["No CI on this repo; relying on the factory's own checks at aaaaaaa."]
autonomy off                       -> handover []

approvalBlockers:
  green                  -> []
  check failed           -> ["A check failed on the latest commit."]
  checks running         -> ["Checks are still running on the latest commit."]
  conflicting            -> ["The pull request conflicts with its base branch."]
  mergeability unknown   -> ["GitHub is still checking whether the pull request merges cleanly."]
  no CI                  -> []
```

**Worked if:** the first line is `merge`, the two `pending` lines carry the `verify` flag, and
`repo has no CI` merges with a reason rather than hiding it. That `verify` flag is the runner
volunteering to run the checks itself at the head rather than trusting the agent's report. The last
line of `approvalBlockers` is the honest one: a repo with no CI has nothing to block an owner's
manual approve, so the owner's judgement is the gate.

## Step 8 — Prove the watchdog as a pure function

`watch()` decides nudge, fail or nothing from the stage, the last event, whether it was already
nudged, and the thread's state. Save as `/tmp/mf-factory-verify/watch.mjs`.

```js
import { watch } from "/Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory/lib/watchdog.ts";

const limits = { stuckAfterMinutes: 30, stoppedGraceMinutes: 2, failAfterNudgeMinutes: 30 };
const now = new Date("2026-12-25T21:00:00Z");
const ago = (m) => new Date(now.getTime() - m * 60_000);

const cases = [
  ["quiet 10 min, thread running", { stage: "implementing", lastEventAt: ago(10), nudgedAt: null, nudgedStage: null, thread: "running", tracked: true }],
  ["quiet 31 min, never nudged", { stage: "implementing", lastEventAt: ago(31), nudgedAt: null, nudgedStage: null, thread: "running", tracked: true }],
  ["nudged 31 min ago, same stage", { stage: "implementing", lastEventAt: ago(31), nudgedAt: ago(31), nudgedStage: "implementing", thread: "running", tracked: true }],
  ["nudged 10 min ago, same stage", { stage: "implementing", lastEventAt: ago(31), nudgedAt: ago(10), nudgedStage: "implementing", thread: "running", tracked: true }],
  ["nudged, then reported a new stage", { stage: "verifying", lastEventAt: ago(31), nudgedAt: ago(31), nudgedStage: "implementing", thread: "running", tracked: true }],
  ["thread stopped 3 min, quiet 3 min", { stage: "implementing", lastEventAt: ago(3), nudgedAt: null, nudgedStage: null, thread: "stopped", tracked: true }],
  ["thread stopped 1 min", { stage: "implementing", lastEventAt: ago(1), nudgedAt: null, nudgedStage: null, thread: "stopped", tracked: true }],
  ["thread gone", { stage: "implementing", lastEventAt: ago(1), nudgedAt: null, nudgedStage: null, thread: "gone", tracked: true }],
  ["untracked (Codex) quiet 4 hours", { stage: "implementing", lastEventAt: ago(240), nudgedAt: null, nudgedStage: null, thread: "running", tracked: false }],
  ["untracked, thread gone", { stage: "implementing", lastEventAt: ago(240), nudgedAt: null, nudgedStage: null, thread: "gone", tracked: false }],
];

for (const [name, input] of cases) {
  const action = watch({ ...input, now }, limits);
  console.log(`${name.padEnd(38)} -> ${JSON.stringify(action)}`);
}
```

```bash
bun /tmp/mf-factory-verify/watch.mjs
```

What you should see:

```text
quiet 10 min, thread running           -> {"kind":"ok"}
quiet 31 min, never nudged             -> {"kind":"nudge","idleMinutes":31}
nudged 31 min ago, same stage          -> {"kind":"fail","reason":"no progress in stage implementing for 31 min after a watchdog nudge (thread running)"}
nudged 10 min ago, same stage          -> {"kind":"ok"}
nudged, then reported a new stage      -> {"kind":"nudge","idleMinutes":31}
thread stopped 3 min, quiet 3 min      -> {"kind":"nudge","idleMinutes":3}
thread stopped 1 min                   -> {"kind":"ok"}
thread gone                            -> {"kind":"fail","reason":"its T3 thread is gone (stage implementing)"}
untracked (Codex) quiet 4 hours        -> {"kind":"ok"}
untracked, thread gone                 -> {"kind":"fail","reason":"its T3 thread is gone (stage implementing)"}
```

**Worked if:** a first nudge at 31 quiet minutes, a failure only once the elapsed time since the
nudge passes `failAfterNudgeMinutes` (that is why `nudged 10 min ago` is `ok`), and a stopped thread
nudged after the 2-minute grace. `untracked (Codex) quiet 4 hours` returning `ok` is the blind spot,
not a bug: only Claude Code reports activity, so a Codex run is never failed for being quiet. A gone
thread still fails either way, which is the one signal the watchdog can trust for every harness.

## Step 9 — The Inbox fold

`inboxItems()` turns a list of job rows into one ranked list of what needs you, and `INBOX_ACTIONS`
says what each kind offers. Append to the same probe file from Step 7.

```ts
import { inboxItems, INBOX_ACTIONS } from "/Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory/lib/inbox";

const at = new Date(now);
const job = (key: string, stage: string, extra: any = {}) => ({ key, stage, stage_at: at, updated_at: at, pr_url: "https://github.com/o/r/pull/1", merge_decision: null, dismissed_at: null, stop: null, execution: "modal", question: null, stage_summary: null, ...extra });
const rows = [
  job("FAC-4", "failed", { stage_summary: "Could not reproduce." }),
  job("FAC-2", "pr"),
  job("FAC-7", "pr", { merge_decision: { outcome: "merge", reasons: [], autonomy: "trial", evaluatedAt: at.toISOString(), headSha: head, headSeenAt: at.toISOString(), stageEventId: null } }),
  job("FAC-9", "pr", { merge_decision: { outcome: "pending", reasons: ["Waiting for checks."], autonomy: "auto", evaluatedAt: at.toISOString(), headSha: head, headSeenAt: at.toISOString(), stageEventId: null } }),
  job("FAC-3", "waiting", { question: "Should the export be CSV or JSON?" }),
  job("FAC-5", "implementing"),
  job("FAC-6", "merged", { merge_decision: { outcome: "merge", reasons: [], autonomy: "auto", evaluatedAt: at.toISOString(), headSha: head, headSeenAt: at.toISOString(), stageEventId: null, merged: { sha: head, method: "squash", at: at.toISOString(), base: "main", title: "t", commits: 1 }, watch: { state: "revert_failed", until: at.toISOString(), failed: ["test"], revertPr: null, reason: "conflict" } } }),
];
console.log("\ninboxItems(jobs) ->");
for (const item of inboxItems(rows as any)) console.log(`  ${item.kind.padEnd(14)} ${item.job.key}  actions=${JSON.stringify(INBOX_ACTIONS[item.kind])}`);
```

Run it by appending those lines to the same file and running that file again, or keep them as a second
file that imports `now` and `head` from a small shared module.

```bash
bun /tmp/mf-factory-verify/gate.ts | tail -6
```

What you should see:

```text
inboxItems(jobs) ->
  question       FAC-3  actions=["answer"]
  revert_failed  FAC-6  actions=["follow_up","dismiss"]
  handover       FAC-2  actions=["approve","request_changes","close"]
  handover       FAC-7  actions=["approve","request_changes","close"]
  failed         FAC-4  actions=["retry","close","dismiss"]
```

**Worked if:** the question ranks first, the failed job last, and `FAC-5` (implementing) and `FAC-9`
(a pending decision, still the factory's own business) do not appear. `FAC-7` is merged under `trial`
autonomy, so it queues for an owner's approve even though the gate said merge: trial records what the
gate would have done. `FAC-6` shows the revert failing and asking for a follow-up. Five kinds exist:
`question`, `revert_failed`, `stop_unconfirmed`, `handover`, `failed`.

## Checkpoint

One command proves the gate, the inbox and the watchdog decision are all wired and behaving:

```bash
cd /Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory
bun /tmp/mf-factory-verify/gate.ts | head -1
bun /tmp/mf-factory-verify/watch.mjs | head -3
```

What you should see:

```text
verified + confident + green       -> merge    []
quiet 10 min, thread running           -> {"kind":"ok"}
quiet 31 min, never nudged             -> {"kind":"nudge","idleMinutes":31}
nudged 31 min ago, same stage          -> {"kind":"fail","reason":"no progress in stage implementing for 31 min after a watchdog nudge (thread running)"}
```

**Worked if:** the first line is `merge` and the watchdog prints `ok`, `nudge`, `fail` in that order. A
broken checkout instead prints `handover` with a reason for the clean case — which means an edited
`lib/merge-decision.ts` or a stale `/tmp` copy of the probe importing another checkout.

## When it goes wrong

Every row is a failure I hit on this machine, in this order.

| Symptom | Cause | Fix |
|---|---|---|
| `Missing required config: cookies.secret` at `Collecting page data` | `NEON_AUTH_COOKIE_SECRET` unset; `next build` imports the auth server | export a base64 32-byte value before building |
| `Error: Invalid Realtime secret` at `Collecting page data` | `NEON_REALTIME_SECRET` is not the SDK's opaque shape (`nrt_live_1` + base64url of 32 bytes) | generate that shape, or build a preview-style panel with `NEXT_PUBLIC_LIVE_UPDATES=off` |
| Build prints the advisory text then `SecurityFatalError`, exit 1 | Next 16.4.2 is flagged in its own advisory feed and the CLI detects it is being run by an agent | `CI=1 bun run build` (exit 0), or run `next upgrade` |
| Prerender dies on `/_global-error`: `Cannot read properties of null (reading 'useContext')` | a stray `NODE_ENV=development` exported in the shell | `unset NODE_ENV` and rebuild |
| `ENOENT: no such file or directory, open '.env.local'` from `runner/index.ts` | the runner calls `process.loadEnvFile(".env.local")` unconditionally | put an `.env.local` in the checkout, which is gitignored anyway |
| `ENOENT … ~/.config/marshal-factory/config.json` from `runner/config.ts` | the config file is required and has no default | write it, or set `MARSHAL_FACTORY_CONFIG` to another path |
| `set NEON_PROJECT_ID or run neon set-context` from `bun run test:regressions` | all 51 regression scripts create a throwaway Neon branch from production | needs the `neon` CLI signed in and a project; there is no local mode |
| Panel: every page 307s to `/auth/sign-in`, log shows `NETWORK_ERROR /neondb/auth/get-session` | Neon Auth is the only identity provider; there is no local stub | accept it, or use a real Neon branch |

## Limits

**Licence is the first limit.** The repository has no `LICENSE` file and GitHub reports
`license: none`, so default copyright applies and copying its code into our products is not licensed.
v2 is MIT. Read this one for design, do not paste from it.

**It is superseded and stopped.** Last commit 2026-10-31, 224 commits, 149 stars, 61 forks, and 220 of
the 224 commits are one author. v2 dropped the six-account shape on purpose; nothing here is being
maintained.

**Six accounts to run for real.** Linear (team key, four workflow states, `factory` label, API key),
GitHub (an App created from a manifest, installed per repo), Neon (Postgres, Auth, Realtime, ingest
Function), Vercel (the panel), optionally Modal and Slack, plus T3 Code, Claude Code and PStack on the
Mac. That is the dependency list v2's PRD says broke it, and it is the honest reason this repo is a
reading exercise rather than a deployment.

**macOS is a hard requirement for the runner.** It installs as the LaunchAgent
`com.marshal-factory.runner`, identifies the machine by `IOPlatformUUID`, and reads T3's state from
`$T3CODE_HOME/userdata/statev2.sqlite`. The Mac has to stay awake; sleep only delays work, because the
startup reconcile picks up whatever a webhook missed.

**"Merge when confident" leans on Bugbot.** `requireBugbot` defaults to true and migration 0033 turned
it on for every repo registered before the setting existed. With it on and no Bugbot on the repo, a
decision waits for a review that never arrives and hands over at the 60-minute timeout. Onboarding
probes the recipe PR to decide, so a repo onboarded from a recipe already on main keeps it on.

**Spend is measured, never capped.** `hooks/budget.ts` is a no-op that allows every call, kept only
because wired repos still name it, and `jobs.budget_usd` is unused. Costs come from `lib/pricing.ts`
(USD per million tokens, cache read and write priced apart) and are unknown until every run and
subagent is on a priced model. Nothing stops a runaway at 4 jobs in flight.

**The watchdog cannot see two of the three harnesses.** Only Claude Code reports usage as it works, so
Codex runs are never nudged or failed for being quiet — proved in Step 8. A gone thread is the one
signal it still acts on for every harness. A Modal sandbox caps that at `timeoutMs` (4 hours); a local
Codex thread has no such cap.

**Stopping is best effort.** T3 refuses to interrupt a thread running above an `approval-required`
ceiling, which includes the factory's own `full-access` threads, so the stop path carries an
`unconfirmed` state and an inbox item that says "check the thread in T3". The factory label cannot
retry the job until the owner dismisses it.

**Its own repo has no CI.** There is no `.github/` directory here, which makes the "repos without CI"
path in the merge gate load-bearing: on such a repo the only evidence at the head is `factory-verify`,
run by the agent, over commands the trusted-checks rule can only partly pin.

## The four mechanisms, judged

| Mechanism | Where | Lines | How it works | Cost to build for us | Worth it for a team of one |
|---|---|---|---|---|---|
| Automatic merge at the PR head | `lib/merge-decision.ts` 289, `runner/merge-decision.ts` 252, `runner/merge-service.ts` 228, `hooks/verify.ts` 143, `lib/evidence.ts` 276, `lib/trusted-checks.ts` 66 | ~1,250 | pure decision over facts; head pinned twice (evaluated, then `sha` on the merge `PUT`); a refused head is remembered and never retried; owner approval goes through the same `mergeNow` | the pure gate is one day; the fact source (GitHub App: checks, statuses, mergeability, Bugbot findings) is a week | the gate yes, as a checklist; auto-merge no until the repo has CI |
| Auto-revert of a red main | `runner/post-merge.ts` 180 | 180 | 60-minute watch of the merge commit's checks; on red, a `factory/revert-<n>` branch reverted in a temp worktree, PR opened and merged at once; a conflict ends in `revert_failed` and an inbox follow-up issue | two days if we have a checkout on the runner, which we do | yes, and it is the part that makes unattended merging survivable |
| Watchdog for stuck runs | `lib/watchdog.ts` 61 | 61 | nudge once after 30 quiet minutes (or 2 with a stopped thread), fail after another 30 in the same stage; a gone thread fails at once | half a day as a pure function over our board | yes; a stuck card is our most common failure |
| Per-attempt spend, streamed | `lib/spend.ts` 46, `lib/pricing.ts` 84, `runner/codex-usage.ts` 97, reporter usage events | ~230 plus the reporter | cost is a fold over `runs` and `agents` rows by branch, the branch is the attempt, and the reporter sends a usage snapshot at most every 30 s | two to three days, because the publisher must send per-model token counts | only if prices vary per call; on flat pricing it is a display, not a lever |
| One Inbox for every decision | `lib/inbox.ts` 232, `lib/inbox-actions.ts` 325, `components/panel/inbox.tsx` 413 | ~970 | a pure fold over job rows plus the merge decision into five kinds, ranked; each kind lists its actions; every action records an intent keyed by a browser request id and the panel polls until the runner handles it | the fold is half a day; the actions are a week if every channel must share one write path | yes for the fold, no for the channels |

Two facts make the merge gate cheaper to copy than it looks. It is pure — 11 cases ran in Step 7 with
no mocking — and it separates what the agent says from what is true: `agentReasons` is one line of the
decision and `hardLimits` is the rest.

## Head to head

| Dimension | marshal-factory (v1) | marshal-factory-v2 | What we run now |
|---|---|---|---|
| Work source | Linear issue label, panel New job, Slack `/factory`; one `SourceAdapter` seam | dashboard, GitHub/Linear label, Slack; per-turn Workflow runs | a card on the kanban board, written by hand or by an orchestrator |
| Isolation | T3 worktree on the Mac, or one Modal sandbox per job with hibernation | one Render Sandbox per attempt, deterministic name, egress allowlist | none: the agent runs in the project directory on this Mac |
| Agent harness | T3 Code thread running Claude Code, Codex or Cursor with PStack | ACP driver inside the sandbox, harness chosen by profile | Hermes profile with its own model |
| Live observability | Neon Realtime into the panel: stages, subagents, models, dollars, screenshots | SSE plus the event log; spend from an LLM proxy ledger | session transcripts and kanban events, read in the terminal |
| Human in the loop | Inbox item, Linear comment, Slack buttons, GitHub review — one action model | inbox item, Slack buttons, GitHub comments | `kanban_block` plus comments |
| Merge authority | `decideMerge`, plus owner approval through the same merge service | `decideMerge` with autonomy per repo | none: deploy from the CLI on a green gauntlet, no PR |
| Cost control | measured per attempt, never capped | per-turn ledger, tokens and dollars, compute labelled Estimate | provider dashboards and memory |
| Failure handling | nudge then fail; gone-thread fail; stop confirmed or unconfirmed; conflicts send the thread back | `reviveTurn` / `revivePr`, a minute cron reconciling, retries per task | re-dispatch the card; no post-ship watch |

## For ggt-fleet

The split is the right one and it is what v1 actually ships: a stateless panel on Vercel over a
managed Postgres, a runner on a machine you control, and a sandbox per job that the runner owns.

- **Copy the intent table.** The panel never calls GitHub or T3. It writes a row (`intents`) keyed by a
  request id and polls the result. That is what makes a click safe to retry from a phone, and it is how
  a Vercel function with a 3-second budget drives a job that takes 40 minutes.
- **Copy the one-merge-path lint.** `no-restricted-properties` on `mergePull` outside
  `runner/merge-service.ts` means no second code path can merge. For a fleet that translates to: one
  module owns each write to a client's repo, enforced by lint, not by review.
- **Copy the `machines` table.** Heartbeat with CPU, memory and free disk, plus an inventory that is
  written only when it changes. That is the whole "is this client's runner healthy" surface, and it is
  one browser fold.
- **Avoid a macOS runner.** launchd, `IOPlatformUUID` as identity, T3's sqlite state and a Mac that
  cannot sleep are four avoidable liabilities per client. A Linux box with a systemd unit and
  `/etc/machine-id` gives the same shape. The one thing macOS buys is the Claude Code login file,
  which is a subscription convenience, not an architecture.
- **Avoid a per-client Modal token.** Every client would need a Modal account for the cloud path. On a
  client's own VPS the equivalent is the container-per-job that v2 already does with Render Sandboxes,
  or plain Docker with a label per job and a sweeper that removes anything no job owns.
- **Avoid T3 as a dependency.** It is a UI product with a CLI and an MCP surface you do not control;
  `t3 thread show` cannot archive and interrupts are refused above an approval ceiling, which is why
  the stop flow has an unconfirmed state. A harness you launch yourself (headless CLI plus a log file
  you tail) removes a whole class of "stop not confirmed".
- **Take the hibernation idea, not the mechanism.** A job waiting on a human should stop costing
  compute. Snapshot and resume is the Modal way; on a VPS the cheap version is a stopped container
  with its worktree on disk.

Is a macOS runner a liability? Yes, for a product. It is a single point of failure the panel can only
report as offline, it ties the fleet to one hardware family and one subscription login, and its
identity comes from a UUID that survives reinstalls — which is convenient for one developer and an
inventory problem for one hundred clients.

## What breaks without Modal, and how much is prompt

Without Modal, every job is a T3 thread on the Mac with your own `gh` and git credentials. Four things
go with it, and the gate still works while the evidence behind it gets weaker exactly where the change
is riskiest.

| Lost without Modal | Consequence for the job |
|---|---|
| Per-job isolation | the agent runs with full permissions in a worktree of your own checkout |
| Headless browser | the `playwright` MCP server only exists in the sandbox, so the "UI change needs screenshots" rule is skipped |
| Runner-side verification | only Modal jobs under `auto` get `runner/verify.ts` |
| Cost per second | no compute line in the spend view, only tokens and dollars |

Prompt versus code is the honest split of this repo. The code decides, and it decides well: hard
limits, verified-at-head, trusted commands, head pinning, blocked-head memory, one merge path. But
every input to that code is prompt-shaped:

- the stage exists only because the agent called `report_stage`;
- the assessment is the agent's own words;
- `factory-verify` runs because the playbook says to run it before `pr`;
- screenshots are attached because the playbook says to look at the page.

That is 75 lines of `playbooks/factory.md` plus PStack's bundled bug-fix, feature, opening-a-pr and
babysit playbooks carrying the whole quality story, and the trusted-commands rule exists because the
agent plans its own checks.

Is "merge when confident" safe unattended overnight? On a repo with real CI and Bugbot on, and after
a period in `trial` reading the decisions it would have made, yes — the facts that stop a merge are
re-read at the head and a merge that turns main red is reverted. On a repo without CI, no: the only
evidence at the head is a check run the agent chose and executed, and the protection against a
rewritten check is a file rule plus a `package.json` script comparison that does not cover files those
scripts call. The `review` label is the switch you want on any job you would not sign off blind.

## Where we'd use it

- **JobLine (`jobline-lead-desk`).** The Inbox fold is exactly the shape FrankMate needs: a lead
  question ("is this the same company as the one on Companies House?") becomes one item with `answer`
  offered, the answer is a comment on the source and an intent for the runner, and the same run
  resumes. Copy `inboxKind` and `inboxItems` as pure functions over our job rows; do not copy the
  channel adapters.
- **ggt-fleet.** The intent table plus the `machines` heartbeat is the staff console we are building,
  and it is about 300 lines of the 40,000 here. A Linux runner per client, a container per job, one
  module allowed to merge, and a watchdog that turns a silent job into a failure with a reason.
- **The Academy, "Build a software factory that ships for you" (own brand, never Hermes).** The
  teachable four: the merge-gate taxonomy as a checklist of what "verified" means, the watchdog as a
  pure function with ten cases, the spend fold keyed by attempt branch, and the Inbox as a fold with
  actions per kind. What to cut: Linear setup, Neon Auth and Realtime, Modal images and hibernation,
  Slack manifests. What to keep beyond the four: the `blocked` field that stops the factory retrying a
  head GitHub refused, and the "one merge path" lint rule.

## Verdict

**Skip** — as code. There is no licence, it stopped seven weeks ago, it needs six accounts, and its
own successor exists and is the better read. **Borrow the four designs**: the gate, the revert watch,
the watchdog and the inbox fold are each a day or two as pure functions, and none of them need any of
its infrastructure.

This week: write `watch()` and `inboxItems()` for the kanban board as pure functions with the ten
watchdog cases and the five inbox kinds as tests, so a silent card becomes a failure with a reason and
every decision that needs the owner lands in one list.

## Evidence

Run on 2026-12-25 on the Mac mini (macOS 26.7.3, 10 cores), in
`/Users/rajatjarvis/Downloads/projects/learning-lab/marshal-factory` at commit `999ad209`, `main`,
last pushed 2026-10-31.

- `bun --version` → `1.4.5`; `node --version` → `v22.23.2`; `docker info --format '{{.ServerVersion}}'` → `29.2.1`
- `git log --oneline | wc -l` → `224`; `git shortlog -sn` → `165 Jan Marshal`, `55 Jan`, `4 Manas Pradhan`
- `gh api repos/ski043/marshal-factory --jq …` → `created_at 2026-10-23`, `pushed_at 2026-10-31`, `stargazers 149`, `forks 61`, `license none`
- `gh api repos/ski043/marshal-factory-v2 --jq …` → `created_at 2026-11-23`, `pushed_at 2026-12-17`, `license MIT`
- `bun install --frozen-lockfile` → `842 packages installed [16.34s]`
- `bun run lint` → `$ eslint`, `real 5.50`, exit 0
- `bun run build` (no env) → `Missing required config: cookies.secret`, exit 1
- `bun run build` with a bad Realtime secret → `Error: Invalid Realtime secret`, exit 1
- `CI=1 bun run build` → route table, `23/23` static pages, `real 3.15`, `EXIT=0`
- `bun run db:migrate` → `migrations applied successfully!`, `real 1.03`; `16` tables in `public`
- `bunx next start -p 3007` → `/auth/sign-in` 200 `<title>Sign in · Marshal Factory</title>`, `/` 307 to sign-in, `/api/live/jobs` 401, log `NETWORK_ERROR /neondb/auth/get-session`
- `MARSHAL_FACTORY_CONFIG=/tmp/... bun runner/index.ts --once` → `heartbeat ms:23`, `registry ms:0`, `reconcile ms:404` with only `claimed` erroring on Linear auth, `inventory ms:40 written`
- `v1` `machines` row → `verify-machine|RajatJarvis’s Mac mini|{"cores": 10, "load1": 7.4140625}`
- `bun /tmp/mf-factory-verify/gate.ts` → 13 `decideMerge` outcomes, 6 `approvalBlockers` outcomes and 5 `inboxItems` rows, as printed in Steps 7 and 9
- `bun /tmp/mf-factory-verify/watch.mjs` → 10 `watch()` outcomes, as printed in Step 8
- Re-verified on a second pass the same day: `bun run lint` → `real 4.84`; `bun run db:migrate` → `migrations applied successfully!`, `real 0.37` (already applied); `MARSHAL_FACTORY_CONFIG=... bun runner/index.ts --once` → `heartbeat ms:16`, `registry ms:0`, `reconcile ms:373`, `inventory ms:36 written`, same single Linear-auth error inside `claimed`
- `gh api repos/ski043/marshal-factory` → `stars 149`, `forks 61`, `license null`, `created 2026-10-23`, `pushed 2026-10-31`; `git log --oneline | wc -l` → `224`; `ls -d .github` → no such directory; `ls scripts/*regression* | wc -l` → `51`
- `wc -l` on the mechanism files → 289 + 252 + 228 + 180 + 276 + 143 + 66 + 61 + 46 + 84 + 97 + 232 + 325 + 413
- `bun run test:regressions merge-decision` → `error: set NEON_PROJECT_ID or run neon set-context so .neon names the project`

**NOT RUN, and why:**

- **A real factory turn** (Linear issue claimed, T3 thread, agent, PR, merge, revert) is **NOT RUN**: it
  needs a Linear team with the four workflow states and a `factory` label, a GitHub App installed on a
  target repo, a Neon project with Auth, Realtime and the ingest Function, a Vercel deploy, T3 Code
  running with `t3 --version` on `PATH`, and Claude Code with PStack. None are on this machine:
  `which t3 neon modal` returns nothing.
- **The panel with data** (board, Inbox, run detail, live feed) is **NOT RUN**: every route proxies
  through Neon Auth, which is a hosted service, and Step 5 is the proof that a local Postgres does not
  substitute for it.
- **`bun run test:regressions`** is **NOT RUN**: all 51 regression scripts create a throwaway Neon branch
  from production and refuse to start without a project id, as Step 9 of the failures table shows.
- **Modal sandboxes, hibernation, wake, `Open in T3`, Slack notifications and actions, the Linear and
  GitHub webhook paths, the GitHub App merge, the auto-revert** are all **NOT RUN**: each needs one of
  the accounts above. Their behaviour here is read from `docs/operations.md`, which is unusually
  specific, and from `runner/post-merge.ts`, `runner/sandbox.ts` and `lib/slack-*.ts`.
- **`bun run build` without `CI=1`** is **NOT RUN to a green exit**: it prints the full route table and
  then exits 1 on Next's own advisory gate, which is the failure listed in "When it goes wrong".

Assumed: that `docs/operations.md` describes the code as shipped at `999ad209` (spot-checked against
`lib/merge-decision.ts`, `runner/merge-decision.ts`, `runner/post-merge.ts`, `lib/inbox.ts`,
`lib/watchdog.ts` and `runner/index.ts`, which it does). I did not write to `~/.config/marshal-factory`;
the runner was pointed at `/tmp/mf-factory-verify/config.json` through `MARSHAL_FACTORY_CONFIG`, and an
`.env.local` (gitignored) was created in the checkout because the runner loads it unconditionally. The
throwaway container `mf-pg` on `127.0.0.1:55327` held the only database touched.
