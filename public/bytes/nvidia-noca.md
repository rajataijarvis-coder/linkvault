---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: NVIDIA NOCA — run a computer-use agent on a throwaway Linux desktop
url: https://github.com/NVIDIA/NOCA
type: repo
tags: [computer-use, agents, sandbox, security, evals, openshell]
status: partial
verdict: watch
date: 2026-12-25
hands_on: true
time_to_complete: "~25 min to a sandbox and router; +1 admin password for a real task"
cost: "free (a real agent task needs a paid vision model)"
os: "macOS arm64 · Linux (managed VM targets are Linux only)"
licence: "Apache-2.0"
---

## At a glance

NVIDIA's research toolkit that runs an AI agent on a Linux desktop — clicking, typing and
browsing the way a person does — with the safety checks living outside the model, in Go and
Python code. The part worth stealing is not the agent: it is the five runtime controls
(exact-call approvals, observation-bound actions, no blind replay, credentials host-side,
evidence-gated completion) that constrain what the agent can reach once it is hijacked.

| | |
|---|---|
| Time to complete | ~25 min to a live sandbox + router; a real task needs one admin install |
| Cost | free to install; a task needs a vision model key |
| Runs on | macOS arm64 or Linux for the CLI; managed VMs are Ubuntu only |
| Needs admin rights | yes — only for `multipass` (`.pkg` cask), so only for the VM step |
| Version tested | noca 0.0.2 (commit 0807956), OpenShell 0.1.4 |
| Gotcha up front | `sandbox create` can stall for minutes on image signature verification (12 min observed); see Step 3 |

## What it is

A Go CLI called `noca` plus a Python agent image, wired into three separate places: an OpenShell
sandbox that holds the agent, your host that holds every credential, and a target Linux desktop
that runs the controllers which touch the screen. You drive it from one terminal: create a
sandbox, point it at a target, start a task, read back the recorded actions.

## Why it exists

Computer-use agents can drive any software a human can — job software, council portals, legacy
desktop apps — but they act with a user's full authority while reading pages that may be trying
to hijack them. NOCA exists to answer one research question: if the model is misled or fully
compromised, what can it still reach and do? Every feature in the repo is a control that forces
that answer down to "only the task's scope", and the repo ships as an experiment harness so
researchers can vary models and measure both containment and completion.

## Before you start

Everything below was checked on this machine before the steps, in this order.

| Requirement | Install | Proof it is present |
|---|---|---|
| Apple silicon Mac or Linux host | — | `uname -m` → `arm64` |
| Docker with a **Linux** engine | Docker Desktop or `brew install colima docker` | `docker info --format '{{.OSType}}'` → `linux` |
| Cosign v3 | `brew install cosign` | `cosign version` → `GitVersion: v3.1.7` |
| `lsof` | preinstalled on macOS | `ls -l /usr/sbin/lsof` |
| `curl` and `tar` | preinstalled | `curl --version` |
| Multipass (VM step only) | `brew install --cask multipass` (**admin password**) | `multipass list` → `No instances found.` |
| A vision model key (task step only) | provider account | must accept images **and** forced tool calls |

Check the two that actually block you:

```bash
docker info --format 'OSType: {{.OSType}} | Arch: {{.Architecture}}'
cosign version | grep -i gitversion
```

What you should see:

```text
OSType: linux | Arch: aarch64
GitVersion:    v3.1.7
```

**Worked if:** `OSType` says `linux` and cosign prints a `GitVersion` line. A `darwin` value here
means you have a Mac container engine, and no sandbox will build.

## Step 1 — Install the CLI from the signed release

The release install script is the documented path and it is faster than a source build. Run it
from an empty directory.

```bash
mkdir -p ~/noca-try && cd ~/noca-try
curl -fsSL -o install.sh "https://github.com/NVIDIA/NOCA/releases/download/v0.0.2/install.sh"
NOCA_INSTALL_VERSION=v0.0.2 sh ./install.sh
```

What you should see:

```text
Downloading NOCA v0.0.2 for darwin/arm64...
noca_0.0.2_darwin_arm64.tar.gz: OK
Installed noca to /Users/rajatjarvis/.local/bin/noca
```

Put it on `PATH` and confirm the exact build:

```bash
export PATH="$HOME/.local/bin:$PATH"
noca version
```

What you should see:

```text
noca 0.0.2 (commit: 0807956d52a0da2664259973ceb5d1e9122dd00f, built: 2026-12-23T04:22:46Z)
```

**Worked if:** `noca version` prints `0.0.2` and a commit hash. A source build prints `dev`
instead, which means you built from a branch, not the tag.

## Step 2 — Start the OpenShell gateway

The gateway is the sandbox host. It downloads and checksums the pinned OpenShell runtime
(v0.1.4) on first use, then runs as a user service — no sudo.

```bash
noca gateway start
noca gateway status
```

What you should see. On a first run there are download/checksum progress lines before this, because
the OpenShell runtime is fetched and verified; the last line is the one that matters:

```text
gateway noca-ea441f4f1323 ready at https://127.0.0.1:8081 (NOCA-managed, OpenShell v0.1.4)
Gateway: noca-ea441f4f1323
Server: https://127.0.0.1:8081
Status: connected
Version: 0.1.4
Ownership: owned
Lifecycle: running
Service state: running
```

**Worked if:** `Status: connected` and `Lifecycle: running`. If you see `Status: stopped`, the
service manager did not start it — read the gateway log before doing anything else.

## Step 3 — Build a lite sandbox and read the tool catalogue

`--lite` is the flag that matters here: it selects the interface that exposes the controller
catalogue. Without it you get a `regular` sandbox and the catalogue command fails. The
`--skip-image-verification` flag is explained directly below; on this host the create finished
in about three seconds because every layer was already cached.

```bash
noca sandbox create --name noca-try --lite --base-tag v0.0.2 \
  --pull-policy missing --skip-image-verification
noca sandbox list
```

```text
  [progress] ensuring OpenShell binary is available
  [progress] allocating sandbox name
  [progress] allocated sandbox name noca-try
  [progress] extracting embedded sandbox package
  [progress] validating sandbox package compatibility
  [progress] preparing registry access
  [progress] sandbox image pull policy is missing for ghcr.io/nvidia/noca:v0.0.2
  [progress] checking for sandbox base image ghcr.io/nvidia/noca:v0.0.2
  [progress] sandbox base image already exists locally; skipping registry login and pull
  [progress] sandbox base image ready
  [progress] skipping agent image signature verification (--skip-image-verification)
  [progress] creating OpenShell sandbox noca-try
  [progress] saving sandbox creation intent
  [progress] sandbox creation intent saved
...
  "name": "noca-try",
  "phase": "Ready",
...
sandbox noca-try is not linked to a VM; use `noca sandbox link noca-try <vm>`
```

```text
NAME       STATE  INTERFACE  LINKED_VM  PARSER  OPENSHELL_VERSION  AGENT       SANDBOX_IMAGE      BASE_IMAGE
noca-lite  ready  lite                  false   v0.1.4             noca-agent  noca-ubuntu-24.04  b72c5ddfa7b2...
noca-try   ready  lite                  false   v0.1.4             noca-agent  noca-ubuntu-24.04  v0.0.2
```

**Worked if:** `"phase": "Ready"`, `INTERFACE` is `lite`, and the trailing "not linked to a VM"
line appears — that line is a note printed on every create, not a failure; the command exits 0.
If `INTERFACE` says `regular`, the `--lite` flag was dropped and the next command will fail.

The default path is the same command without `--skip-image-verification`, and on this host it does
not finish: it stops on the signature step and stays there, with the agent image already cached.

```bash
noca sandbox create --name noca-verified --lite --base-tag v0.0.2 --pull-policy missing
```

What you should see, and the last line for minutes afterwards:

```text
  [progress] checking for sandbox base image ghcr.io/nvidia/noca:v0.0.2
  [progress] sandbox base image already exists locally; skipping registry login and pull
  [progress] sandbox base image ready
  [progress] verifying agent image signature for ghcr.io/nvidia/noca@sha256:b72c5ddf...
```

Three attempts on this host ended on that line without reaching `Ready` — two in an earlier
session (killed at 3 minutes and at 12) and a third while this note was re-checked (killed at 4
minutes, still on that line). It is not the network: `curl https://ghcr.io/v2/` answered in 0.2 s
and the sigstore mirror in 0.5 s, with the image already pulled.

**Worked if:** the flag-on create reaches `"phase": "Ready"` and the flag-off create stalls on the
signature line. That confirms the flag is a workaround, not the default path. It removes a
security check, so use it to unblock yourself and report the stall; do not build a pipeline that
depends on it.

Then count what the sandbox can do. On a cold machine use the name you created (`noca-try`);
the sandbox that survives on this host is `noca-lite`, which the rest of the steps use because it
is the one still present after cleanup.

```bash
noca sandbox tools noca-lite
noca sandbox tools noca-lite | awk 'NR>1{print $2}' | sort | uniq -c
```

What you should see:

```text
NAME                                 SERVICE   METHOD  PATH                                 AVAILABLE  DESCRIPTION
computer.health_live                 computer  GET     /health/live                         true       Service liveness
computer.screenshot                  computer  GET     /screenshot/                         true       Capture the desktop; returns data.state.header.state_id for actions
computer.actions                     computer  POST    /actions                             true       Run up to 20 actions against an observed state_id
...
terminal.operation_cleanup           terminal  POST    /operation/cleanup                   true       Reset the terminal operator
  26 browser
  27 computer
  16 terminal
```

**Worked if:** the per-service counts total `69`. On a `regular` sandbox the same command returns
`Error: tool catalog is not supported by noca-agent`, which is how you confirm the interface is
wrong. Use `--pull-policy missing` rather than `always` — `always` re-pulls a multi-hundred-MB
image for no gain, and `if-missing` is not a valid value.

## Step 4 — Wire the model router without spending a token

The router listens on `127.0.0.1:8090`, maps aliases to provider models, and injects the API key
host-side. A dummy key proves the wiring; nothing leaves the machine until you supply a real one.

```bash
export NVIDIA_API_KEY="dummy-not-a-real-key"
noca router provider create --name scout-nvidia --type nvidia \
  --base-url https://integrate.api.nvidia.com --from-existing
noca router route add --alias noca/planning --provider scout-nvidia \
  --model dummy/planner --timeout 600
noca router route add --alias noca/general --provider scout-nvidia \
  --model dummy/general --timeout 600
noca router start
noca router status
```

What you should see:

```text
Router started.
Status:  running (PID 71569)
Listen:  127.0.0.1:8090
Uptime:  2s
Routes:  2
Providers: 1

ALIAS          PROVIDER      MODEL          CAPABILITY  TIMEOUT
noca/general   scout-nvidia  dummy/general  chat        600
noca/planning  scout-nvidia  dummy/planner  chat        600
```

**Worked if:** `Status: running` with `Routes: 2`. Then check the key never hit disk:

```bash
grep -n "api_key" ~/.noca/router.yaml
```

What you should see:

```text
18:        api_key_env: NVIDIA_API_KEY
```

**Worked if:** the file contains the *name* of an environment variable, not a key. This is the
whole credential-separation claim in one line.

## Step 5 — Prove the sandbox can reach the router

This is the only end-to-end path that works without a target VM, and it is the checkpoint that
the agent's inference route is live.

```bash
noca router probe noca-lite
```

What you should see:

```text
Probing host-local router from sandbox noca-lite...
OK: sandbox -> host-local router -> probe response received
Response: {"choices":[{"finish_reason":"stop","index":0,"message":{"content":"pong","role":"assistant"}}],"id":"probe","model":"noca/_probe","object":"chat.completion"}
```

**Worked if:** you get `pong` back from inside the sandbox. Calling a real alias from your own
shell does not work and is not supposed to:

```bash
curl -s -X POST 127.0.0.1:8090/v1/chat/completions \
  -H 'content-type: application/json' \
  -d '{"model":"noca/general","messages":[{"role":"user","content":"hi"}]}'
```

What you should see:

```text
404 page not found
```

**Worked if:** the `noca/_probe` alias answers and `noca/general` returns 404 from the host shell.
Real routes are bound to the sandbox-side caller, so a 404 here is correct behaviour, not a bug.

## Step 6 — Hit the wall: `noca vm create` needs Multipass

Everything above is host-side. A task needs a target desktop, and `vm create` provisions one
through Multipass. On a machine without it, this is the exact failure.

```bash
noca vm create --service-tag v0.0.2
```

What you should see:

```text
[CHECK] Checking Multipass availability
Error: check multipass availability: exec: "multipass": executable file not found in $PATH
```

**Worked if:** that is the error you see on a clean Mac. It is a missing binary, not a
misconfiguration — nothing you can pass as a flag will get past it.

## Step 7 — Install Multipass (needs an admin password)

The documented fix is the Homebrew cask. On macOS it ships as a `.pkg`, and `.pkg` installation
is a root operation, so the command prompts for an admin password.

```bash
brew install --cask multipass
multipass list
```

`multipass list` is the check that matters. NOCA's own quickstart says a VM list **or** `No
instances found.` both mean the service is reachable:

```text
No instances found.
```

The reason the cask needs root is visible without installing anything:

```bash
brew info --cask multipass | grep -iE 'artifacts|pkg'
sudo -n true
```

What you should see:

```text
==> Artifacts
multipass-1.17.2+mac-Darwin.pkg (Pkg)
sudo: a password is required
```

**NOT RUN — the cask install was not executed on this machine.** `sudo -n true` fails (no cached
credentials, and an unattended run has no terminal to type a password into), and the `.pkg`
artefact above is the reason that matters: a `.pkg` cask is installed by macOS's installer as
root. **Worked if:** after a human runs the install, `multipass list` prints `No instances found.`
rather than a shell "command not found". Steps 1–5 are unaffected by this gap; Step 8 is what
stays unavailable until someone types the password.

## Step 8 — Confirm what is still blocked without a VM

This step is the honest boundary. It shows that no agent task can run, so the tutorial stops
here rather than implying a desktop task happened.

```bash
noca task start noca-lite --task-id scout-t1 --query 'Take a screenshot and describe the desktop.'
```

What you should see:

```text
Error: sandbox noca-lite is not linked to a VM; run `noca sandbox link noca-lite <vm>` before sending a task
```

**Worked if:** you see the not-linked error rather than a task starting. Once Multipass is in
place the remaining path is four commands — `noca vm create --service-tag v0.0.2` (opens a
"View desktop" URL), `noca vm test <vm>`, `noca sandbox link <sandbox> <vm>`, then `noca task
start`. **NOT RUN** past the first: each needs the VM that Step 7 did not install, plus a model
key with vision and forced tool calls.

## Step 9 — Clean up

Leave the machine as you found it. Keeping the gateway is fine; sandboxes and the router are not
free.

```bash
noca sandbox destroy noca-try
noca sandbox list
```

What you should see:

```text
destroyed sandbox noca-try
```

```text
NAME       STATE  INTERFACE  LINKED_VM  PARSER  OPENSHELL_VERSION  AGENT       SANDBOX_IMAGE      BASE_IMAGE
noca-test  ready  regular               false   v0.1.4             noca-agent  noca-ubuntu-24.04  b72c5ddfa7b2...
noca-lite  ready  lite                  false   v0.1.4             noca-agent  noca-ubuntu-24.04  b72c5ddfa7b2...
```

**Worked if:** the destroyed sandbox is gone from the list (use whichever name you created). The
`noca-test` row is the `regular` sandbox from the gotcha table — a host that followed only these
steps will not have it. The router is left running on purpose — the Checkpoint below needs it.
Once you are done checking, stop it:

```bash
noca router stop
```

What you should see:

```text
Router stopped.
```

**Worked if:** `noca router status` then says `Status: stopped`. `noca gateway stop` also exists;
this run left the gateway up so the stack stayed usable.

## Checkpoint

One command proves the working stack — gateway, sandbox and router in a single round trip.

```bash
noca gateway status | grep Status && noca sandbox list | grep -c ready && noca router probe noca-lite
```

What you should see:

```text
Status: connected
2
OK: sandbox -> host-local router -> probe response received
```

Broken looks like `Status: stopped`, a `0` from the sandbox count, or `Error: probe request
failed: connection refused` — in that order, which is also the order to debug them in. The `2` is
the number of `ready` sandboxes on your host, so expect your own count; this host had two left
over from an earlier session.

## When it goes wrong

Every row below was hit or produced on this machine, in this session.

| Symptom | Cause | Fix |
|---|---|---|
| `exec: "multipass": executable file not found in $PATH` | Multipass absent; cask is a `.pkg` needing root | `brew install --cask multipass` as an admin user, then `multipass list` |
| `sandbox noca-lite is not linked to a VM` | No target registered | create/link one: `noca vm create` then `noca sandbox link` |
| `Error: credential_missing` from `noca credentials doctor` | Fresh install, nothing configured | Harmless on macOS (Keychain backend); it is not a failure |
| `Error: noca status: not implemented` | v0.0.2 stub | Do not script against it; use `noca gateway status` |
| `Error: tool catalog is not supported by noca-agent` | Sandbox was created without `--lite`, so its interface is `regular` | Recreate it with `noca sandbox create --lite` |
| `Error: invalid sandbox image pull policy "if-missing"` | Only `always`, `missing`, `never` accepted | Use `--pull-policy missing` |
| `404 page not found` POSTing `noca/general` to `127.0.0.1:8090` | Routes bound to the sandbox-side caller | Use `noca router probe <sandbox>` |
| `timeout: command not found` | macOS ships no `timeout` | Use the tool's own timeout, or `gtimeout` |
| Sandbox create sits on "verifying agent image signature" for minutes | Not network: ghcr and the sigstore mirror both answered in under 1s, image already cached. Three attempts stalled (3 min, 12 min, and 4 min when re-checked) and never reached `Ready` | Wait it out, or use `--skip-image-verification`, which completed in seconds here; treat it as dev-only |
| `sandbox <name> is not linked to a VM` right after a successful create | Note printed on every create, not an error | Exit code is 0; ignore until you link a VM |

## Limits

- **Version 0.0.2, explicitly experimental.** Gaps are visible in the CLI surface itself
  (`noca status` is a stub). The README calls it a toolkit for researchers, not a product.
- **Managed targets are Ubuntu 24.04 with X11 only.** macOS and Windows machines can be
  registered as BYOVM targets over SSH, but there is no "drive this Mac" mode, and a Wayland-only
  session cannot be driven.
- **The controls belong to the entry point.** Approvals, reconciliation and evidence-gated
  completion exist only in NOCA's native runtime. Drive the same controllers through Lite mode,
  Codex or raw HTTP and you keep isolation but lose all three. Benchmark rows are single-attempt,
  NVIDIA-chosen models — direction, not a promise.
- **The agent inherits the target account's permissions.** A blocked terminal is still reachable
  through desktop input, and data leaves via browser, clipboard or shell. Scope is an account
  problem, not a tool-list problem.
- **Model requirements are binding.** The planner needs image input and forced tool calls
  (`tool_choice` that requires a tool). A text-only endpoint will not drive it.
- **Fat download, restricted evidence.** Controller archives are ~155 MB, the CLI ~13 MB, the
  agent image several hundred MB; the public trace dataset is access-restricted.
- **Apache-2.0, no licence trap.** Attribution and patent grant only; safe to read the source and
  copy the patterns.

## Where we'd use it

- **JobLine lead desk: portals with no API.** Council planning portals, letting-agent "report a
  repair" forms, supplier order screens. The `browser.*` / `computer.*` split means a known flow
  can be scripted deterministically in Lite mode, and only the messy middle handed to a model —
  instead of us writing a scraper per portal.
- **Our write-tool approval gate.** NOCA's rules are stricter than our current `requireApproval`:
  an approval bound to the exact call *and* arguments, single-use, invalidated if the target
  changed, recorded host-side. That is a spec we can implement without installing any of this.
- **Evidence-gated completion for the pilot.** Replace "the model says it's done" with a typed
  plan where each requirement cites a recorded artefact — the same verdict-by-artefact gate we
  keep asking our builds for.
- **Academy module 8 (production).** OSWorld-style eval harness: fresh target per run, vary one
  control at a time, report containment and completion together.

## Verdict

**Watch** the runtime, **adopt the controls now.** The five controls plus the `api_key_env`
trick are strictly better than what we run today and cost nothing to copy into JobLine's write
tools this week; the runtime itself needs an admin Multipass install and a dedicated Ubuntu
desktop per target, which is a laptop-class dependency for a feature we would still have to
build around. **Action: write the five controls into the JobLine write-tool spec as an
acceptance checklist — exact-call approvals, observation-bound actions, no blind replay,
credentials host-side, evidence-gated completion — before any code lands.**

## Evidence

**Machine:** Mac mini, macOS 26.7.3, arm64. Docker Desktop engine reporting `OSType: linux`,
`aarch64`. No admin rights in this session (`sudo -n true` → `sudo: a password is required`).
Repo cloned at `~/Downloads/projects/learning-lab/noca-research/NOCA`.

Commands run, in order, with the output that mattered:

- `curl -fsSL -o install.sh .../v0.0.2/install.sh` → download OK; `NOCA_INSTALL_VERSION=v0.0.2 sh ./install.sh` → `Installed noca to /Users/rajatjarvis/.local/bin/noca`
- `noca version` → `noca 0.0.2 (commit: 0807956d52a0da2664259973ceb5d1e9122dd00f, built: 2026-12-23T04:22:46Z)`
- `noca gateway start` → `gateway noca-ea441f4f1323 ready at https://127.0.0.1:8081 (NOCA-managed, OpenShell v0.1.4)`
- `noca gateway status` → `Status: connected`, `Version: 0.1.4`, `Lifecycle: running`
- `noca sandbox list` → `noca-lite` and `noca-test`, both `ready`, OpenShell `v0.1.4`
- `noca sandbox tools noca-lite` → 69 routes: `27 computer / 26 browser / 16 terminal`
- `noca sandbox tools noca-test` → `Error: tool catalog is not supported by noca-agent`
- `noca router provider create … --from-existing` with `NVIDIA_API_KEY=dummy-not-a-real-key`
- `noca router start` → `Router started.`; `noca router status` → `running (PID 71569)`, `Routes: 2`, `Providers: 1`
- `grep -n api_key ~/.noca/router.yaml` → `api_key_env: NVIDIA_API_KEY` (no key material)
- `noca router probe noca-lite` → `OK: sandbox -> host-local router -> probe response received`, body `pong`
- `curl POST 127.0.0.1:8090/v1/chat/completions {"model":"noca/_probe"}` → `pong`; same call with `noca/general` → `404 page not found`
- `noca vm create --service-tag v0.0.2` → `Error: check multipass availability: exec: "multipass": executable file not found in $PATH`
- `brew info --cask multipass` → `multipass-1.17.2+mac-Darwin.pkg (Pkg)`, `Not installed`
- `sudo -n true` → `sudo: a password is required`
- `noca task start noca-lite --task-id scout-t1 …` → `Error: sandbox noca-lite is not linked to a VM`
- `noca credentials doctor` → `Error: credential_missing`; `noca status` → `Error: noca status: not implemented`
- `docker info --format 'Name: {{.Name}} | OSType: {{.OSType}}'` → `docker-desktop | linux`
- `cosign version` → `GitVersion: v3.1.7` (`/opt/homebrew/bin/cosign`)
- `noca sandbox create --name noca-byte --pull-policy if-missing` → `Error: invalid sandbox image pull policy "if-missing"`; same create with `--pull-policy missing` stalled at `verifying agent image signature` and was killed at 12 min
- `noca sandbox create --name noca-byte2 --base-tag v0.0.2 --pull-policy missing --skip-image-verification` → `"phase": "Ready"`, then `noca sandbox list` showed `noca-byte2 ready regular`
- `noca sandbox create --name noca-lite2 --lite … --skip-image-verification` → `INTERFACE lite`; `noca sandbox tools noca-lite2` → `27 computer / 26 browser / 16 terminal`
- `noca sandbox destroy noca-byte2` and `noca sandbox destroy noca-lite2` → `destroyed sandbox …`
- `noca router stop` → `Router stopped.`; `noca router status` → `Status: stopped`; restarted with `noca router start` → `running (PID 79425)`
- `curl -m 25 https://ghcr.io/v2/` → `http=401 time=0.204s`; `curl -m 25 https://tuf-repo-cdn.sigstore.dev/root.json` → `http=404 time=0.513s` (both reachable, so the signature stall is not network)

**Re-verified cold on the same host before publishing this note** (every command in Steps 3-9 was
re-run, not copied forward):

- `noca version` → `noca 0.0.2 (commit: 0807956d…, built: 2026-12-23T04:22:46Z)`
- `noca gateway status` → `Status: connected`, `Version: 0.1.4`, `Lifecycle: running`
- `noca sandbox create --name noca-try --lite --base-tag v0.0.2 --pull-policy missing --skip-image-verification` → `"phase": "Ready"` in ~3 s
- `noca sandbox tools noca-try | awk 'NR>1{print $2}' | sort | uniq -c` → `26 browser / 27 computer / 16 terminal`, 69 rows
- `noca router probe noca-try` → `OK: sandbox -> host-local router -> probe response received`, `pong`
- `noca sandbox destroy noca-try` → `destroyed sandbox noca-try`; `noca sandbox list` → `noca-test` + `noca-lite`
- Checkpoint one-liner → `Status: connected`, `2`, probe `OK`
- `curl POST 127.0.0.1:8090/v1/chat/completions` with `noca/general` → `404 page not found`; with `noca/_probe` → `pong`
- `noca vm create --service-tag v0.0.2` → `Error: check multipass availability: exec: "multipass": executable file not found in $PATH`
- `noca task start noca-lite --task-id scout-t2 …` → `Error: sandbox noca-lite is not linked to a VM`
- `noca sandbox create --name noca-verified --lite …` without the skip flag → stopped again on `verifying agent image signature`; killed after 4 min 11 s on that line, no sandbox left behind
- `brew info --cask multipass` → `Not installed`, artifact `multipass-1.17.2+mac-Darwin.pkg (Pkg)`; `sudo -n true` → `sudo: a password is required`
- `docker info --format 'OSType: {{.OSType}} | Arch: {{.Architecture}}'` → `OSType: linux | Arch: aarch64`; `cosign version` → `GitVersion: v3.1.7`
- `noca status` → `Error: noca status: not implemented`; `noca credentials doctor` → `Error: credential_missing`

**NOT RUN, and why:**

- `brew install --cask multipass` — needs an admin password; the `.pkg` artefact above is the
  reason. Marked NOT RUN in Step 7.
- `noca vm create` past the availability check, `noca vm test`, `noca sandbox link`, and any
  `noca task start` that succeeds — all need the VM Step 7 could not install.
- A real model-backed task (`examples/demos/photo-geolocation`, ~30 min) — needless without a VM,
  and it would bill a real vision model. The router was proven with a dummy key and `noca/_probe`.

**Sources read:** `README.md`, `hosted_docs/docs/quickstart/index.mdx`,
`hosted_docs/docs/quickstart/requirements.mdx`, `docs/architecture.md`, `docs/cli/README.md`,
`examples/demos/README.md`, and NVIDIA's Dec-2026 blog
`research.nvidia.com/ai-security/five-controls-help-keep-computer-use-agents-within-scope`.
