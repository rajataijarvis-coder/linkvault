---
published: true
published_at: 2026-12-27
published_url: https://linkvault-five-alpha.vercel.app
title: Cloudroom — harness-agnostic cloud sandboxes with session teleport
url: https://github.com/davidondrej/cloudroom
type: repo
tags: [agent-harness, acp, sandbox, session-teleport, self-host, hermes, ggt-fleet]
status: read-only
verdict: watch
date: 2026-12-27
hands_on: false
time_to_complete: "~40 min"
cost: "free"
os: "macOS · Linux"
licence: "Apache-2.0"
summary: Read-only teardown of davidondrej/cloudroom at a48856d (core 0.1.181, gui v224). Hermes is already a first-class ACP harness in the repo, so the adapter question is settled by code, not by design. What is worth taking is the receipt model (terminal "unknown", never resent) and the rule that inference credentials live on the box, never in the control plane. Sandbox isolation is a Unix account plus a cgroup, not a kernel sandbox.
---

## At a glance

Cloudroom is a Rust service plus a desktop app that runs coding-agent CLIs in cloud sandboxes and can move a live session between your Mac and the cloud.

The single important thing: **Hermes is already a shipped harness in this repo** (`core/src/runtime/hermes.rs`, 1,484 lines), so "could a Hermes adapter be written" has a better answer than yes — one exists, and reading it tells you exactly what the contract costs.

| | |
|---|---|
| Time to complete | ~40 min of reading, no install |
| Cost | free (Apache-2.0) |
| Runs on | Linux for the core; macOS/Windows/Linux for the app |
| Needs admin rights | yes, for the self-host core (root install, systemd, cgroup v2) |
| Version read | commit `a48856d`, core `0.1.181`, gui `v224`, 2026-12-26 |
| What I ran | git clone and read commands only. No install, no core connected |

## What it is

A supervisor for agent CLIs. The harness keeps its own agent loop, tools, login and compaction; Cloudroom core keeps the sandbox, the process, the durable queue, the recorded history and the recovery.

The desktop app is the client. Self-hosted, the same core runs on one Ubuntu box and the app connects with a URL and a bearer token.

## Why it exists

Coding agents are terminal programs: one terminal, one computer, they stop when it sleeps. Claude Code on the web runs only Claude Code; Codex cloud runs only Codex.

The author's split is that the harness owns inference and the agent loop while a supervisor owns process lifetime, queueing, history and recovery, so any harness can be hosted the same way. The target user is a developer who wants their own CLI, model and login in the cloud rather than the vendor's.

## Before you start

Nothing gets installed for this note. You need three tools to follow it.

| Tool | Install | Prove it |
|---|---|---|
| git | `xcode-select --install` on macOS | `git --version` |
| curl | preinstalled on macOS and Ubuntu | `curl --version` |
| node (for the byte validator) | `brew install node` | `node --version` |

What this machine reported:

```text
git version 2.50.1 (Apple Git-155)
curl 8.7.1 (x86_64-apple-darwin25.0)
v26.15.1
```

**Worked if:** all three print a version and none of them is missing.

## Step 1 — Clone the repo and pin what you are reading

The repo is a single clone with three trees: `core/` (Rust), `gui/` (the app), `skills/`.

```bash
git clone https://github.com/davidondrej/cloudroom /tmp/cloudroom-src
cd /tmp/cloudroom-src && git log -1 --format='%H %s' && grep -m1 '^version' core/Cargo.toml
```

What you should see:

```text
a48856df11c7efb54bc0ad2bed8f70e0d296a3d7 Publish GUI v224 and core 0.1.181
version = "0.1.181"
```

**Worked if:** the commit and the crate version agree with the newest `core-v` tag on the releases page.

## Step 2 — Count the harnesses and name the four protocols

The README still advertises "7 harnesses over 4 native protocols". The code disagrees on the count, and the four protocols are a real enumeration.

```bash
cd /tmp/cloudroom-src && ls core/src/runtime/ | grep -c '\.rs$' \
  && grep -n 'pub enum Kind' -A24 core/src/runtime/mod.rs \
  | grep -E '^\s*[0-9]+-\s+(Codex|Pi|Cursor|Claude|Fx|OpenCode|Hermes|Devin|Droid|Kimi|Antigravity|OpenClaw|AgentZero|Omp|Dsh|A0Lite),' | wc -l
```

What you should see:

```text
33
16
```

The 16 kinds resolve to four wire protocols, and `is_acp()` is the dividing line:

| Protocol | Harnesses | How core speaks it |
|---|---|---|
| Codex app-server | Codex | native JSON-RPC app-server |
| Pi RPC | Pi | `pi --mode rpc`, bounded stdio |
| Claude stream-json | Claude Code | native CLI stream JSON, no SDK bridge |
| ACP | the other 13, Hermes included | JSON-RPC over stdio, one shared driver |

**Worked if:** `Kind::is_acp()` in `core/src/runtime/mod.rs` returns false for exactly Codex, Pi and Claude.

## Step 3 — Read the ACP adapter contract

An ACP harness is a `Flavor` constant: ten fields that describe the differences between otherwise identical agents.

```bash
cd /tmp/cloudroom-src && sed -n '38,57p' core/src/runtime/cursor.rs | grep -v '///'
```

What you should see:

```text
pub(super) struct Flavor {
    pub harness: &'static str,
    pub name: &'static str,
    pub native_path: fn(&Path, &str) -> PathBuf,
    pub valid_id: fn(&str) -> bool,
    pub capture: bool,
    pub notices: &'static [&'static str],
    pub replay: bool,
    pub explain_stops: bool,
    pub empty_turn: Option<&'static str>,
    pub cumulative_text: bool,
}
```

So the contract for a new ACP harness is: a `Kind` variant, a discovery pair in `config.rs` (binary name and dot-home), a `Flavor` const, and optionally an auth endpoint trio and a history-restore helper for teleport. A non-ACP harness is a different job — you write the whole protocol driver, which is why `cursor_print.rs` exists.

**Worked if:** you can name all ten `Flavor` fields and which ones Hermes sets to `false` (`capture`, `replay`).

## Step 4 — Read what Hermes actually has to do to be a harness

This is the step that answers the adapter question with code rather than opinion. Core spawns `hermes acp` with three environment decisions you would have to make for any harness.

```bash
cd /tmp/cloudroom-src && sed -n '1092,1098p' core/src/runtime/hermes.rs
```

What you should see:

```text
    super::cloudroom_inference::apply_env(&mut command, config);
    command
        .env("HERMES_YOLO_MODE", "1")
        .env("TERMINAL_ENV", "local")
        .env("HERMES_ACP_SKIP_CONFIGURED_MCP", "1")
        .arg("acp");
    Ok(command)
```

Three more things the file does, all visible around it:

| Concern | What the adapter does | Why |
|---|---|---|
| Session open | `session/new`, or `session/load` when resuming | `session/resume` silently starts a fresh chat when Hermes lost the old one; `session/load` reports it |
| Shared daemon | supervises `hermes --profile default gateway run --quiet` in its own cgroup, 120 s ready timeout | Hermes v0.23+ runs ACP through one gateway; closing one session must not kill siblings |
| Credentials | reads `~/.hermes/config.yaml`, refuses a local-only provider, needs a secret in `~/.hermes/auth.json` | a cloud sandbox cannot reach a provider on the user's Mac |

**Worked if:** `wc -l core/src/runtime/hermes.rs` prints `1484` and you can explain why `replay` is `false` (Hermes replays its own history on `session/load`, so Core would double-record it).

## Step 5 — Read what a teleport carries across the boundary

Teleport is not a snapshot of a process. It is a staged manifest plus one durable activation, then a prompt that tells the agent what survived.

```bash
cd /tmp/cloudroom-src && sed -n '61,94p' core/src/session/teleport.rs | grep -v '///'
```

What you should see:

```text
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(deny_unknown_fields)]
pub struct Manifest {
    pub request_id: String,
    pub harness: runtime::Kind,
    pub native_id: String,
    pub model: String,
    pub provider: Option<String>,
    pub reasoning: Option<String>,
    pub service_tier: Option<String>,
    pub command_guard_enabled: Option<bool>,
    #[serde(default)]
    pub strip_ai_co_authors: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub codex_context_window: Option<u64>,
    #[serde(default)]
    pub system_prompt: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub thread_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project_id: Option<String>,
    pub workspace: String,
    pub workspace_name: String,
    pub files: Vec<Entry>,
    pub handoff: String,
    #[serde(default)]
    pub queued: Vec<QueuedPrompt>,
    #[serde(default)]
    pub fork: bool,
}
```

Doc comments are filtered by the grep so the block fits. Each `Entry` in `files` carries `path`, `size`, `sha256`, `kind`, `executable` and `symlink`, which is what lets the far side verify a file arrived intact.

| Question | Answer from the code |
|---|---|
| How is a running session frozen? | The local executor and its children are stopped; the move waits for the current turn to finish |
| What history is recorded? | `native` (the harness's own session file), `lineage`, `context`, `project`, `attachment`, each with sha256 |
| Does model and effort carry over? | Yes: harness, model, provider, reasoning and service tier are in the manifest, and `POST /v1/teleports/check` pre-validates them |
| What is lost? | Files not in the index, dependencies and build output, gitignored files, Mac credentials, local-only paths and GUI tools, plus the process tree |
| What is not replayed? | Any uncertain tool action. The handoff prompt says so in those words |

Hermes specifically: `native_path` is `~/.hermes/state.db`, so the database is the file that crosses. `capture` is `false` because copying a single SQLite store per turn grew history by its size on every turn for Cursor (#606 in their issue log).

**Worked if:** you can find the handoff string in `teleport.rs` and it contains "Never repeat an uncertain tool action blindly".

## Step 6 — Read the isolation boundary and what it does not cover

The security claim is "separate Linux user, no admin rights, no approval prompts". The unit file shows precisely how far that goes.

```bash
cd /tmp/cloudroom-src && grep -E '^(User|Group|Delegate|AmbientCapabilities|CapabilityBoundingSet|NoNewPrivileges|UMask|KillMode)=' core/install/cloudroom.service \
  && grep -rn 'unshare\|seccomp\|landlock\|bubblewrap' core/ --include='*.rs' --include='*.sh' | wc -l
```

What you should see:

```text
User=cloudroom
Group=cloudroom
Delegate=yes
AmbientCapabilities=CAP_SETUID CAP_SETGID CAP_DAC_READ_SEARCH CAP_KILL
CapabilityBoundingSet=CAP_SETUID CAP_SETGID CAP_DAC_READ_SEARCH CAP_KILL
NoNewPrivileges=yes
UMask=0077
KillMode=control-group
1
```

The single grep hit is `sandbox-start.sh`, and it is not a boundary: `unshare --mount`, gated on `CLOUDROOM_DISK_TMP=1`, only binds a folder over `/tmp` so writes are counted on the monitored filesystem. There is no PID, net or user namespace, no seccomp and no landlock anywhere in the core, which is why the next table matters.

What actually bounds an agent:

| Bound | Mechanism | Strength |
|---|---|---|
| Privilege | runs as `cloudroom-agent`, no sudo, no Docker socket (docs forbid both) | the only real boundary |
| Lifetime | one cgroup per workload, `KillMode=control-group` | survives detached children |
| Blast radius of commands | Command Guard regex on `rm -rf /`, disk wipes, fork bombs | "not a sandbox", their words |
| Disk | polling guard on `/proc/<pid>/io`, 5 GB warn, 2 GB pause, 2.5 GB resume | "not a kernel guarantee" |
| Host files | nothing below the VM boundary | every thread shares one uid |

**Worked if:** you can state the four capabilities and name one thing they do not stop (an arbitrary script that no regex matches).

## Step 7 — Read the self-host shape

`install.sh` is the whole deployment, and it is short enough to read in one sitting.

```bash
cd /tmp/cloudroom-src && sed -n '22,25p' core/install/install.sh && sed -n '95,101p' core/install/install.sh
```

What you should see:

```text
[ "$(id -u)" = 0 ] || fail 'run as root, for example with sudo'
command -v systemctl >/dev/null || fail 'systemd is required'
[ -f /sys/fs/cgroup/cgroup.controllers ] || fail 'cgroup v2 is required'
[ ! -e $ETC/core.env ] || fail "$ETC/core.env already exists. This script only does fresh installs; see docs/setup.md to upgrade."
CLOUDROOM_TOKEN=$token
CLOUDROOM_LISTEN=127.0.0.1:9840
CLOUDROOM_STORE=self-hosted
CLOUDROOM_STATE_DIR=/var/lib/cloudroom/history
CLOUDROOM_ACCOUNT_HOME=$agent_home
EOF
  if [ -n "$api" ]; then echo "CLOUDROOM_API_URL=$api" >> $ETC/core.env; else echo 'CLOUDROOM_LOCAL_HISTORY=1' >> $ETC/core.env; fi
```

| Question | Answer |
|---|---|
| Services on the box | one systemd unit, `cloudroom.service`; no database, no sidecar |
| Accounts | `cloudroom` (system, nologin, owns history) and `cloudroom-agent` (owns `/code` and all logins) |
| Ports | `127.0.0.1:9840`, plain HTTP, SSE on the same port |
| Token auth | one 64-hex bearer token, `openssl rand -hex 32`, mode 600, never printed |
| Where history lives | `/var/lib/cloudroom/history`, one journal per session, plus a 32 MiB reserve file |
| Remote access | Tailscale `serve` behind the loopback port; docs forbid `tailscale funnel` |
| Non-loopback | requires `CLOUDROOM_ALLOW_NON_LOOPBACK_HTTP=1` and a TLS proxy in front |

**Worked if:** the unit file has `EnvironmentFile=/etc/cloudroom/core.env` and the installer refuses to run twice.

## Step 8 — Read the telemetry switch

The app sends usage stats and the core sends nothing. The event list is one TypeScript file; the off switch is an environment variable read at startup.

```bash
cd /tmp/cloudroom-src && grep -c 'name: "' gui/apps/server/src/services/system/telemetry.ts \
  && grep -n 'export const DO_NOT_TRACK_ENV' gui/packages/config/src/env-vars.ts
```

What you should see:

```text
38
285:export const DO_NOT_TRACK_ENV = defineEnvVar<boolean>({
```

| Question | Answer |
|---|---|
| Where does it go | a POST to `${website}/api/desktop/events`, batched 100 at a time, first flush after 10 s then every 60 s |
| Identity | a random 16-byte hex `telemetry-id` file, plus the app version, arch and platform |
| What is sent | app starts, thread and message counts, daily token totals per provider and model, skill and plugin usage, agent hours, UI health, CPU samples, crashes, scrubbed errors |
| What is not | prompts, code, files (README); custom or private model and provider names are rewritten to `custom` before the batch leaves |
| How to turn it off | Settings, General, Privacy and diagnostics; or `CLOUDROOM_TELEMETRY=false`, `ROOM_TELEMETRY=false`, `DO_NOT_TRACK=1` |

**Worked if:** `gui/packages/config/test/config.test.ts` shows `DO_NOT_TRACK="1"` and `"true"` disabling it while `"0"` and `""` leave it on.

## Checkpoint

One command proves the Hermes adapter is wired end to end, not merely mentioned:

```bash
cd /tmp/cloudroom-src && wc -l core/src/runtime/hermes.rs && sed -n '163p' core/src/config.rs
```

What you should see:

```text
    1484 core/src/runtime/hermes.rs
            (Kind::Hermes, "hermes", ".hermes"),
```

Broken looks like this: `wc` errors because `hermes.rs` is absent, or the config line names a dot-home that is not `.hermes`, which means discovery would never find the binary and every Hermes start would answer `harness_not_configured`.

## When it goes wrong

Failures I hit on this machine, all in the shell rather than in Cloudroom.

| Symptom | Cause | Fix |
|---|---|---|
| `git clone --depth 50 <url>` refused with "URL host '50' is interpreted as IP address" | the headless shell security scanner reads `50` as a host | drop the flag: `git clone https://… /tmp/cloudroom-src` |
| `rm -rf /tmp/cloudroom-work` refused as a dangerous command | destructive-command guard, no approval channel | clone into a fresh path instead of reusing one |
| `curl … \| python3 -c '…'` refused as script execution | `-c` flagged in headless mode | `grep -o` the JSON, or write a `.mjs` and run it |
| `grep … \| grep -i "https://\|website"` refused | the pipe inside the pattern was read as a hostname | split the greps |

## Limits

- **It is not a sandbox.** A separate Unix account plus a cgroup on a VM. No namespaces, no seccomp, no landlock, and every thread on one self-hosted box shares one uid, so one session can read another's folder. The docs' own answer is "use it for one trusted user".
- **The core is privileged by design.** ADR 0001 accepts four capabilities and `Delegate=yes` as a trade-off. That is defensible for your own dev box and hard to justify on a client's production server.
- **One bearer token, no user model.** No per-thread scoping, no operator identity on a request, no audit trail of which human sent what.
- **Maturity.** Core 0.1.181, gui v224, one author, no 1.0. The test docs are candid: local probes are "not real-inference evidence" and logged-in Linux acceptance "remains required before claiming deployment readiness".
- **Docs drift.** README says 7 harnesses over 4 protocols; the enum has 16 kinds. Trust the source tree.
- **History is local only in self-host.** Moving history from Cloudroom Cloud to your own server is stated as unsupported.
- **Disk safety is polling**, and their own note says rapid writes can still fill a disk.
- **Cloud-only features** you would lose self-hosting: GPUs, loops, computer use, phone access while the Mac is off, and one sandbox per thread.

## Where we'd use it

The fit test is ggt-fleet: one Hermes agent per client, on a server in the client's own provider account, behind TLS, control plane thin, no standing shell.

| Cloudroom idea | Better than ours? | Applies to ggt-fleet? |
|---|---|---|
| Receipts with a terminal `unknown`, never resent | yes, by a distance | yes. A double-sent invoice is the failure mode that costs a client |
| Inference credentials on the box, never in the plane | yes | yes. Kills the "sealed token in the control plane" liability |
| Capability advertisement plus stable error codes | yes | yes. `auth_required`, `usage_limited`, `storage_blocked` are the three a console actually needs |
| Command guard with named reasons | maybe | yes, cheap: regex rules on destructive shell commands, fail-open |
| Disk pause instead of crash | yes | yes. A full disk on a £499 box should pause work, not lose the job |
| Teleport between machines | no for us | no. Moving a client's conversation to another host breaks "the asset stays with the client" |
| One sandbox per thread | no | no, as a density model |
| Mac to cloud duality, GPUs, computer use | no | no |

**Idea one to steal: the receipt.** Every command is a durable fsynced receipt moving `accepted` to `delivered`, then ending as `completed`, `interrupted`, `cancelled`, `failed`, `unknown` or `unknown_after_restart`, and uncertain work is never resent. ggt-fleet's quote and invoice jobs need exactly that terminal `unknown` state and a human in front of it. Their one-line rule is the one to put in the spec: the system that cannot tell whether it sent the invoice must stop, not retry.

**Idea two to steal: the credential boundary.** The core never holds what the agent uses to think: `setup.md` says "Do not put inference credentials in the service environment", logins are exchanged on the VM, the API returns status and sign-in links and "never tokens", and neither the API token nor administrative environment variables are inherited by the harness. The honest caveat is in `harnesses.md`: harness credentials are available to that agent account, so this separates the control plane from the box, not the agent from its own tools. ggt-fleet currently posts the model key through the control plane and drops it afterwards; the stronger rule is that the plane never has it to drop.

On density: one sandbox per thread is a better model for one developer's parallel work, not for trade-firm data. The docs concede the point themselves — `setup.md` lists "one isolated sandbox per thread" as a cloud-only feature and then says "Here, every thread shares one machine, so use it for one trusted user". Tenancy for a trade firm is the client, and a per-thread sandbox inside one client's box buys nothing legally while costing a core process and a workspace copy per thread. Keep one server per client. Take their per-job receipt, not their per-thread sandbox.

Worth a spike, not an adoption: run `install.sh` on a disposable Ubuntu 24.04 box, point the app at it, and see whether replacing a per-client gateway with core plus a token is less work than the console we have. That test is what this note did not do.

## Verdict

**Watch.** The ideas are worth more than the product: the receipt model and the credential boundary are two spec changes for ggt-fleet that cost a day, while adopting Cloudroom means a privileged root service on every client's box with a single bearer token and one shared Unix account.

**Action this week:** add the `unknown` terminal state and the never-resend rule to the ggt-fleet job ledger spec, and move the model key off the control plane.

## Evidence

Commands run, in order, on this machine (Mac mini, Darwin arm64, macOS 26.7.3, 2026-12-27):

- `git clone https://github.com/davidondrej/cloudroom /tmp/cloudroom-src`
- `git log -1 --format='%H %s'` → `a48856df11c7efb54bc0ad2bed8f70e0d296a3d7 Publish GUI v224 and core 0.1.181`
- `grep -m1 '^version' core/Cargo.toml` → `version = "0.1.181"`
- `curl -s https://api.github.com/repos/davidondrej/cloudroom/releases?per_page=8` → `gui-v224` newest app tag, `core-v0.1.181` newest core tag
- `ls core/src/runtime/ | grep -c '\.rs$'` → `33`
- `grep -n 'pub enum Kind' -A24 core/src/runtime/mod.rs | … | wc -l` → `16`
- `sed -n '38,57p' core/src/runtime/cursor.rs | grep -v '///'` → the ten `Flavor` fields
- `sed -n '1092,1098p' core/src/runtime/hermes.rs` → the three `HERMES_*` env vars
- `grep -E '^(User|Group|Delegate|AmbientCapabilities|CapabilityBoundingSet|NoNewPrivileges|UMask|KillMode)=' core/install/cloudroom.service` → the eight unit lines quoted in Step 6
- `grep -rn 'unshare\|seccomp\|landlock\|bubblewrap' core/ --include='*.rs' --include='*.sh' | wc -l` → `1`, the `/tmp` bind-mount in `sandbox-start.sh`
- `sed -n '61,94p' core/src/session/teleport.rs | grep -v '///'` → the `Manifest` struct
- `sed -n '22,25p' core/install/install.sh` and `sed -n '95,101p' core/install/install.sh` → the four preconditions and the `core.env` heredoc
- `sed -n '18,30p' core/install/install.sh` → the four preconditions, plus the Ubuntu 24.04 warning that it is the only tested release
- `grep -n '9840\|tailscale' core/docs/setup.md` → loopback listen, `tailscale serve --bg 9840`, "Never use `tailscale funnel`"
- `grep -n 'accepted' core/docs/api.md` → the receipt line with all seven terminal states
- `grep -n 'cloudroom-agent' core/install/install.sh` → `useradd … cloudroom-agent`, one account for every thread
- `grep -n 'one trusted user' core/docs/setup.md` → "every thread shares one machine, so use it for one trusted user"
- `grep -c 'name: "' gui/apps/server/src/services/system/telemetry.ts` → `38`
- `grep -n 'export const DO_NOT_TRACK_ENV' gui/packages/config/src/env-vars.ts` → line 285
- `wc -l core/src/runtime/hermes.rs` → `1484`

Read but **not run**, and why:

- **`install.sh` was not executed.** The task is read-only: no core installed, no app connected, no token minted. Every self-host claim above comes from reading the script and `core/docs/setup.md`.
- **No harness was launched**, so no `hermes acp` handshake was observed. The spawn contract comes from `core/src/runtime/hermes.rs`, and the adapter's own verification notes say logged-in Linux acceptance is still outstanding.
- **Teleport was not exercised.** The manifest, file kinds and handoff text come from `core/src/session/teleport.rs`; the claim that model and effort carry over is read from the manifest fields and `POST /v1/teleports/check`, not from a moved session.
- **The two fit-test ideas are a reading of ggt-fleet's `SPEC.md`**, not a test of it.

Assumed: the client-side story in `core/docs/*` describes core `0.1.181`; the README's "7 harnesses" line is stale marketing copy, which the enum contradicts.
