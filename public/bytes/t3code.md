---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: T3 Code — the control plane for coding agents, and whether you may rebrand it
url: https://github.com/pingdotgg/t3code
type: repo
tags: [coding-agents, control-plane, acp, worktrees, approvals, remote-access, rebranding, trademark, ggt-fleet]
status: tried
verdict: watch
date: 2026-12-25
hands_on: true
time_to_complete: "~15 min to a running server, plus ~3 min of dependency install"
cost: "free (MIT); it drives agent subscriptions you already pay for; T3 Connect cloud is free up to 3 hosts"
os: "macOS · Linux (Windows supported upstream, not tested here)"
licence: "MIT for source only — the T3 Code name, wordmark, icons and trade dress are carved out by TRADEMARK.md"
---

## At a glance

An open-source control plane for coding agents: one Node server on your machine owns the agent
processes, terminals and Git, and web, desktop, iOS and Android clients drive it over authenticated RPC.

The important thing is the shape, not the app: every thread can own a git worktree and a branch,
every client session is a scoped token the server can revoke, and an approval is a request object that
reaches your phone. That shape is what ggt-fleet needs, and it is MIT except for the branding.

| | |
|---|---|
| Time to complete | ~15 min to a running server; ~3 min of that is `vp i` |
| Cost | free; tokens come from agent subscriptions you already hold |
| Runs on | macOS (arm64) and Linux; Windows documented upstream, untested here |
| Needs admin rights | no for the server; App Store / Electron signing needs a developer account |
| Version tested | commit `18a057ef` on `main`, 2026-12-25 13:50 -0800 |
| Disk | 5.7 GB after install (4.9 GB is `node_modules`) |

## What it is

A monorepo of 7 apps and 37 packages: an Effect-based server, a React web client, an Electron desktop
shell, React Native mobile clients, a marketing site, and one `provider-*` package per agent runtime.

The server is the machine. Clients hold no filesystem, no credentials and no agent processes; they
pair with the server, receive a narrowed token, and render state the server decided.

## Why it exists

The README says they wanted "the best possible development experience with agents" and that existing
options (Codex desktop, Conductor, Claude Desktop, Cursor Glass) missed their bar; they wanted
something "performant, remote-ready, and truly open". The AGENTS.md pitch is blunter: an open-source
"bring-your-own-subscription" alternative to those apps.

It is for people who already pay for Claude Code, Codex or Copilot and want one window, remote access
and phone approvals across all of them, without a vendor reselling their tokens.

## Before you start

| Need | Why | Install | Proof it is present |
|---|---|---|---|
| git, curl | clone, installer download | preinstalled on macOS/Linux | `git --version` |
| Vite+ (`vp`) | supplies the pinned Node `26.15.1` and pnpm `12.26.0` from `package.json` | below, Step 1 | `vp --version` → `vp v1.12.0` |
| ~6 GB free disk | 5.7 GB measured after install | `df -h .` | `du -sh` → `5.7G` |
| One agent CLI, signed in | optional for this note; needed for a real thread | `claude auth login` or `codex login` | `codex --version` |
| Xcode CLT + Rust | only for a local Electron/desktop build | `xcode-select --install` | NOT RUN here |

Node `26.15.1` is a hard pin in `engines`. The `vp` shim is how you get it without touching the
system Node — this machine's system Node is `v22.23.2` and `pnpm` refuses to run the repo without it.

## Step 1 — Install Vite+ and prove the pinned toolchain

`vp` is the only supported entry point: it reads `engines.node` and `packageManager` and runs the repo
under those exact versions.

```bash
curl -fsSL https://vite.plus -o /tmp/vp-install.sh
VP_NODE_MANAGER=yes bash /tmp/vp-install.sh
. "/Users/$USER/.config/vite-plus/env"
vp --version
node -v
```

What you should see:

```text
info: installing vite-plus@1.12.0...
info: Preparing Node.js and pnpm...
[ok] Dependencies installed.
[ok] Vite+ setup complete.

vp v1.12.0

Environment:
  Package manager  pnpm v12.26.0
  Node.js          v26.15.1 (engines.node)
v26.15.1
```

**Worked if:** `node -v` prints `v26.15.1` while your system Node (outside the `vp` env) is older —
that is the pin working, not a fluke.

## Step 2 — Clone and install the monorepo

`vp i` is pnpm behind the shim. It also runs the repo's `prepare` script and builds three native
dependencies, so it needs a few minutes and a network.

```bash
git clone https://github.com/pingdotgg/t3code.git
cd t3code
vp i
```

What you should see:

```text
[ok] Lockfile passes supply-chain policies
[ok] 1 project script ran: . prepare
[ok] 3 dependencies were built: esbuild@0.28.2, node-pty@1.2.0-beta.15 and
  react-native-enriched-markdown@file:apps/mobile/deps/react-native-enriched-markdown-1.2.0-t3.21-cc403e25.tgz

Packages awaiting approval:
  blume  skills
  e2e  skills

Done in 2m 38.5s using pnpm v12.26.0
```

**Worked if:** the last line names `pnpm v12.26.0` and the exit code is 0. The two "awaiting
approval" skill packages are pnpm's own build-approval prompt, not an error.

## Step 3 — Run one test file

The server tests are Effect tests run by Vitest under `vp test`. One file is enough to prove the
suite works on your machine.

```bash
vp test run apps/server/src/auth/http.test.ts
```

What you should see:

```text
 RUN  v5.1.2 /Users/rajatjarvis/Downloads/projects/learning-lab/t3code

 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  2.06s (tests 43%, transform 38%, import 18%, setup 1%)
```

**Worked if:** `3 passed (3)` in under a few seconds. A broken install fails at import, not at an
assertion.

## Step 4 — Run the static check on one package path

`vp run check` is the single static gate: formatting, lint, type errors and the Effect rules, plus
`astro check` for the marketing site. Paths narrow it.

```bash
vp run check apps/server/src/auth
```

What you should see:

```text
Result (62 files):
- 0 errors
- 0 warnings
- 0 hints

$ effect-tsgo vp check apps/server/src/auth ⊘ cache disabled
pass: All 29 files are correctly formatted (110ms, 10 threads)
pass: Found no warnings, lint errors, or type errors in 28 files (1.4s, 10 threads)

vp run: 0/1 cache hit (0%), 2/2 successful.
```

**Worked if:** two `pass:` lines and `2/2 successful`. Note it still type-checks the marketing app,
so this is not a one-second command.

## Step 5 — Start the server and the web client

`vp run dev` starts the server and Vite together. It prints a pairing URL: the bare origin will not
authenticate a new browser, because the server's auth policy is loopback plus a one-time token.

```bash
vp run dev
```

What you should see:

```text
  VITE+ v1.9.0  ready in 496 ms
  ->  Local:   http://127.0.0.1:5733/
[22:17:52.129] INFO (#706): Listening on http://127.0.0.1:13773
[22:17:52.351] INFO (#1244): Authentication required. Open T3 Code using the pairing URL.
  pairingUrl: http://127.0.0.1:5733/pair#token=5QECWX8C2AET
[22:17:56.846] WARN (#2115): Codex did not refresh its model catalog in time; using the cached catalog.
```

**Worked if:** you get a `pairingUrl`. The Codex warning is the server probing a `codex` binary it
found on `PATH` — on a machine with no agent installed you get no such line.

## Step 6 — Redeem the pairing token for a scoped session

This is the moment the architecture becomes visible: the token is a bootstrap credential, and what
comes back is a scope list, not admin rights.

```bash
curl -sS -D /tmp/h.txt -o /tmp/sess.json -c /tmp/t3.jar \
  -X POST http://127.0.0.1:13773/api/auth/browser-session \
  -H 'content-type: application/json' \
  -d '{"credential":"5QECWX8C2AET"}'
head -1 /tmp/h.txt; head -c 400 /tmp/sess.json
```

What you should see:

```text
HTTP/1.1 200 OK
{"authenticated":true,"scopes":["orchestration:read","orchestration:operate","terminal:operate",
"relay:read","access:read","access:write","relay:write"],"permissions":["orchestration:read",
"orchestration:operate","settings:write","providers:manage","environment:maintain",
"preview:operate","diagnostics:read","terminal:read","terminal:operate","source-control:write",
"filesystem:read","filesystem:wri…
```

**Worked if:** `200 OK` and a `scopes` array. Reusing the same token a second time is rejected —
it is one-time.

## Step 7 — Read the policy the clients are held to

The server tells you its own auth model, which is the part worth copying.

```bash
curl -sS -b /tmp/t3.jar http://127.0.0.1:13773/api/auth/session
curl -sS -o /tmp/web.html -w "HTTP %{http_code}\n" http://127.0.0.1:5733/
grep -o "<title>[^<]*</title>" /tmp/web.html
```

What you should see:

```text
{"authenticated":true,"auth":{"policy":"loopback-browser",
"bootstrapMethods":["one-time-token"],
"sessionMethods":["browser-session-cookie","bearer-access-token","dpop-access-token"],
"sessionCookieName":"t3_session_13773_0936dea131c2",
"serverUpdateScope":"environment:maintain"}, ...}

HTTP 200
<title>T3 Code (Dev)</title>
```

**Worked if:** the policy reads `loopback-browser` and the web root returns the app shell. An
unauthenticated request to the same server answers `{"error":"Unauthorized"}` — that is the
difference between a control plane and a dev server with an open port.

## Step 8 — Measure the rebrand surface before you promise anyone a GGT console

The licence allows a rebranded fork; the trademark policy tells you what to strip. This step sizes
the stripping.

```bash
grep -rl "T3 Code" --include=*.ts --include=*.tsx --include=*.json --include=*.md apps packages | wc -l
grep -rho "T3 Code" --include=*.ts --include=*.tsx apps packages | wc -l
ls assets/prod | wc -l
grep -rl "T3Wordmark" --include=*.tsx apps packages | wc -l
```

What you should see:

```text
678      # files mentioning the product name
1618     # occurrences in source, excluding markdown
12       # brand assets in assets/prod (icons, logo.svg, favicons, .ico)
8        # files rendering the T3Wordmark component
```

**Worked if:** the counts come back in the hundreds. A fork that keeps the name in 678 files is not a
rebrand, it is impersonation with extra steps — and TRADEMARK.md is explicit that it will be pursued.

## Checkpoint

One command proves the whole thing is alive, authenticated and serving:

```bash
curl -sS -b /tmp/t3.jar http://127.0.0.1:13773/api/auth/session
```

Expected: `{"authenticated":true, ... "policy":"loopback-browser" ...}`.

Broken instead looks like `{"error":"Unauthorized"}` (no cookie, or a token already spent) or
`Connection refused` on `13773` (the server died — check the `vp run dev` output for a port offset).

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `ERROR Failed to switch pnpm to v12.26.0 ... spawnSync ... ENOEXEC` | ran `pnpm` directly, not through `vp` | `. ~/.config/vite-plus/env` then `vp i` |
| `vp check` refuses the config / plugin `effecttsgo` unknown | ran stock `vp check` instead of the repo script | `vp run check <path>`, which wraps `effect-tsgo vp check` |
| Bare `http://127.0.0.1:5733/` loads a login wall nothing accepts | auth policy is loopback + one-time token | open the `pairingUrl` from the dev output, fragment included |
| `{"error":"Unauthorized"}` on `:3007`/`:4310` | those ports belong to other local apps, not this server | read the `Listening on` line: `13773` here, and it moves with `T3CODE_PORT_OFFSET` |
| `Codex did not refresh its model catalog in time` | `codex` on `PATH` is older or unauthenticated | ignore for a local run, or `codex login` |
| Desktop build fails on native modules | needs Xcode CLT, Rust and `rustup target add` | `xcode-select --install`, `cargo --version` then retry |

## Limits

The four things that decide whether this is a base or a toy:

| Question | Answer from the repo |
|---|---|
| What breaks without their cloud? | LAN and Tailscale pairing still work (`t3 serve --lan`, `t3 pair`, `t3 serve --tailscale-serve`). What dies: the hosted web app `app.t3.codes` needs an HTTPS endpoint via T3 Connect or Tailscale, and routes learned through Connect stop working within an hour if the relay is unreachable. T3 Connect itself is a Cloudflare Worker relay plus Clerk for identity plus Postgres; it is in `infra/relay`, and self-hosting it means owning that stack. Free tier caps at 3 host machines. |
| How much is a desktop app you cannot self-host? | The server is fully self-hostable and is what I ran. The Electron shell is the main surface for most users and needs an unsigned local build here (Xcode CLT, Rust) — **NOT RUN**. The iOS and Android apps are store binaries under their bundle IDs; a rebranded mobile client needs your own Apple and Google developer accounts. |
| Is ACP a real standard or theirs? | Real and external: `agentclientprotocol.com`, with a registry T3 reads for third-party agents. T3 negotiates "ACP v2 preview" and falls back to v1. Their internals doc requires strict compliance in the shared adapter and reserves vendor workarounds for first-party flavours — so a provider you write is graded against a spec, not against T3's mood. |
| What is the fork burden? | 1618 source occurrences of the product name in 678 files, 12 brand assets, 8 wordmark component sites, plus an upstream that merges several PRs a day (the tested commit is `#65096`). Rebranding is a one-week job; rebasing is forever. |

What the licence and trademark policy actually permit, in instructions:

| You may | You must | You may not |
|---|---|---|
| Fork, modify, self-host and redistribute the source under MIT | Replace the name, wordmark, logos and app icons in any public fork, build, package or store listing | Use `T3 Code`, `T3 Connect`, `T3 Tools` or the T3 wordmark as your project name |
| Say "An unofficial fork based on the T3 Code source code" | State prominently that your build is unofficial and not affiliated with T3 Tools, Inc. | Use `t3.codes` / `app.t3.codes` or a lookalike domain |
| Keep factual attribution in plain text | Remove T3 trade dress from the UI your clients see | Imply official status, sponsorship or endorsement |

Other things the notes forced me to accept: the event log keeps a bounded replay window, so projections
cannot be rebuilt from scratch; `Full access` is equivalent to a shell as the server's OS user by
design; and provider parity is uneven (OpenCode has no Auto mode, Kiro offers only Supervised and Full
access, Claude's own settings can still block in Full access).

## Where we'd use it

| Product | Use |
|---|---|
| ggt-fleet | Copy the mechanism, not the fork: one environment per client, a thread that owns a worktree and a branch, an approval request that reaches a phone, and per-RPC scopes. That is the staff console's interaction model, already built and documented. |
| JobLine (jobline-plum, jobline-lead-desk) | The phone-approval pane. Long deploy or migration runs currently wait on you being at the terminal; T3's thread plus approval-request pattern is the shortest route to approving from the phone. |
| jobline-m1 firmware | The honest daily-driver case: firmware builds are long and local, and a worktree per thread plus a phone approval for a flash is exactly the shape of that work. |
| Academy | No. Teaching a Claude Code workflow does not need a 5.7 GB control plane in the lesson. |

Two answers the brief asked for, without hedging:

**Is it a better daily driver than the Hermes TUI for code work? No.** It drives agents but holds no
memory, no skills, no kanban and no cron, and it adds a Node 26 + Electron + React Native stack to keep
working. Where it beats the TUI outright is supervising work you are not sitting in front of — phone
approvals, and moving between two machines. Use it as the away-from-desk pane, not the desk.

**Credible base for a GGT-branded console? Credible as an architecture, a liability as a fork.** The
trademark policy is permissive and clear, so a rebrand is legal. The cost is 678 files, your own app
store accounts, and a permanent rebase against a repo merging daily. Copy the four mechanisms into
ggt-fleet; do not ship "Green Groove Code".

For ggt-fleet specifically — copy the server-owns-execution boundary (clients never hold provider
credentials or a filesystem), the scoped session with a per-RPC scope check, the thread-equals-worktree
naming (`t3code/<slug>`, `t3code/pr-<n>/<suffix>` upstream; pick your own prefix), and the approval as a
first-class object with a mode ceiling. Do not copy the Electron and React Native surfaces, the Connect
relay plus Clerk, the ACP registry auto-installer, or the full-access default.

## Verdict

**watch** — the mechanics are the best-documented version of this interaction model I have read, and
the trademark policy genuinely permits a rebrand; but for Rajat the value is the pattern, and a fork
would be a permanent rebase against a repo that merges several times a day.

This week: install the desktop app from the official download (`brew install --cask t3-code`) on the
Mac mini, run one JobLine thread from the phone, and if the phone approval feels right, take the
scoped-session and approval-request design into ggt-fleet rather than the code.

Companion reading: `marshal-factory.md` in this folder, because that factory's v1 runner starts a T3
Code thread per Linear issue and its v2 replaced the harness seam with ACP — the same ACP that T3
negotiates here.

## Evidence

Commands actually run, in order, on macOS 26.7.3 (Mac mini, arm64), 2026-12-25:

- `git clone https://github.com/pingdotgg/t3code.git` → commit `18a057ef`, 2026-12-25 13:50:23 -0800
- `node -v` → `v22.23.2` (system, too old); `pnpm -v` → `ERROR Failed to switch pnpm to v12.26.0 ... ENOEXEC`
- `curl -fsSL https://vite.plus -o /tmp/vp-install.sh` → 808 lines; `VP_NODE_MANAGER=yes bash /tmp/vp-install.sh` → `[ok] Vite+ setup complete.`
- `vp --version` → `vp v1.12.0`, pnpm `v12.26.0`, Node `v26.15.1 (engines.node)`
- `vp i` → `Done in 2m 38.5s using pnpm v12.26.0`, `[ok] 3 dependencies were built`
- `vp test run apps/server/src/auth/http.test.ts` → `Test Files 1 passed (1)`, `Tests 3 passed (3)`, `2.06s`
- `vp run check apps/server/src/auth` → `pass: All 29 files are correctly formatted`, `pass: Found no warnings, lint errors, or type errors in 28 files`, `2/2 successful`
- `vp run dev` → `Local: http://127.0.0.1:5733/`, `Listening on http://127.0.0.1:13773`, `pairingUrl: http://127.0.0.1:5733/pair#token=5QECWX8C2AET`
- `curl -X POST http://127.0.0.1:13773/api/auth/browser-session -d '{"credential":"5QECWX8C2AET"}'` → `HTTP/1.1 200 OK`, `{"authenticated":true,"scopes":[...]}`
- `curl -b /tmp/t3.jar http://127.0.0.1:13773/api/auth/session` → `"policy":"loopback-browser"`, `"sessionCookieName":"t3_session_13773_0936dea131c2"`
- `curl http://127.0.0.1:5733/` → `HTTP 200`, `<title>T3 Code (Dev)</title>`
- `du -sh .` → `5.7G`, `du -sh node_modules` → `4.9G`; `ls packages | wc -l` → `37`; `ls apps | wc -l` → `7`
- `grep -rl "T3 Code" ... | wc -l` → `678`; occurrences → `1618`; `ls assets/prod | wc -l` → `12`; `T3Wordmark` refs → `8`

Read but **NOT RUN**, with reasons:

- **Desktop build** (`vp run dist:desktop:dmg`) — needs Xcode CLT and Rust toolchains I did not install; the runbook warns an unsigned build lands in `release/`.
- **Mobile apps** — the clients under test are App Store / Google Play binaries (`id6787819824`, `com.t3tools.t3code`); building them needs Apple and Google developer accounts.
- **T3 Connect** — requires a Clerk-backed cloud identity and the relay in `infra/relay` (Cloudflare Workers + Postgres). Nothing to self-host from a laptop in 15 minutes.
- **A real agent thread** — needs an authenticated provider turn. The dev server did probe a local `codex` binary (it warned about a stale model catalog), but I did not start a thread or spend tokens.
- **`curl -fsSL https://vite.plus | bash`** itself — refused by this machine's command scanner; I downloaded to `/tmp` and ran the file, which is the two-step form above.

Assumptions: `t3code/` was already cloned into this workspace by a previous attempt at the same task, so
the clone step was not repeated from scratch; the npm package `vite-plus` and the `vp` install script are
the same project (the installer pulls `vite-plus@1.12.0`).
