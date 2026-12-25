---
title: NVIDIA NOCA (NVIDIA-Labs Open Computer Agent)
url: https://github.com/NVIDIA/NOCA
type: repo
tags: [computer-use, agents, sandbox, security, evals, openshell]
status: tried
verdict: watch
date: 2026-12-25
hands_on: true
---

## What it is
NVIDIA's open research toolkit for running an AI agent on a real Linux desktop — it clicks,
types and browses the same screens a person does — with the safety checks (sandbox, credential
separation, tool approvals, recorded evidence) living *outside* the model, in Go and Python code.
It ships a Go CLI (`noca`), a Python agent image, and a set of desktop/browser/terminal services
that get installed onto a throwaway Ubuntu VM.

## The problem it solves
Computer-use agents can drive any software a human can — case management systems, job software,
supplier portals, legacy desktop apps — but they act with a user's full authority while reading
pages and emails that may be trying to hijack them. NOCA exists to answer one research question:
if the model is misled or fully compromised, what can it still reach and do? Everything in the
repo is a control that makes that answer "only the task's scope".

## How it works
- **Three domains, one function each.** An **OpenShell** sandbox (`v0.1.4`) holds the agent and
  enforces filesystem/network policy; the **host** holds every credential (model keys, SSH, image
  tokens); the **target VM** runs the controllers that actually touch the desktop.
- **The Go CLI** (`noca`) provisions the VM (Multipass, or BYOVM over SSH), creates the sandbox,
  links them, starts tasks and reads back events. Command groups: `gateway`, `router`, `sandbox`,
  `vm`, `task`, `guardrail`, `mcp`, `transfer`, `tui`, `credentials`.
- **NOCA Model Router** listens on `127.0.0.1:8090`, maps aliases (`noca/planning`,
  `noca/general`) to provider models, and injects the API key host-side. `~/.noca/router.yaml`
  stores only `api_key_env: NVIDIA_API_KEY` — no key material on disk, and the sandbox never sees it.
- **Controllers** on the target expose 69 HTTP routes: 27 `computer.*` (screenshot with `state_id`,
  mouse/keyboard, accessibility snapshots), 26 `browser.*` (sessions, navigate, click element,
  dropdowns, clipboard) and 16 `terminal.*`. Ports 8000/8001/8002.
- **The agent** (Pydantic AI, image `ghcr.io/nvidia/noca`) runs a planner → executors
  (computer/browser/terminal) → assessor loop. Completion is accepted only when every typed
  requirement cites an observation recorded during the run.
- **Five controls** (from the Dec 2026 security blog): separation of authority; observation-bound
  actions (optimistic concurrency on `state_id`, live pre-flight on focus/geometry/occlusion);
  reconciliation instead of replay (never re-dispatch an action with an uncertain outcome);
  exact-call approvals (bound to the call + arguments + the observation it was chosen from);
  evidence-gated completion.
- **Lite mode** lets any agent, or you by hand, drive the same controllers with raw HTTP and
  **no model in the loop** — `noca task session start` / `noca task send --service computer --path /screenshot/`.

## What we'd use it for
- **JobLine / lead desk: portals that have no API.** Council planning portals, letting-agent
  "report a repair" forms, supplier order screens. The `browser.*` + `computer.*` split means a
  task can be scripted deterministically (Lite mode) where the flow is known, and hand the same
  screens to a model only for the messy middle — instead of us writing a scraper per portal.
- **The approval and audit model, copied before the code.** Our write tools already have
  `requireApproval`; NOCA's rules are stricter and worth adopting as our standard: an approval is
  bound to the exact call and arguments, invalidated if the target changed, single-use, and
  recorded host-side. "Observation-bound actions" is the same idea for our UI agents: every click
  carries the `state_id` of the screenshot it came from and is refused if the screen moved.
- **Evidence-gated completion for our own agents.** Replace "the model says it's done" with a
  typed plan where each requirement must cite a recorded artifact (screenshot, page state,
  command output). That is exactly the verdict-by-artifact gate we keep asking our builds for.
- **Academy module 8 (production):** OSWorld-style eval harness — fresh target per run, controls
  varied one at a time, and the score reported as containment *and* completion, not just "it worked".

## What breaks
- **You cannot run a task on a Mac without an admin install.** `noca vm create` needs Multipass,
  which on macOS is a `.pkg` cask — it needs an admin password. `sudo -n true` fails here, so
  every VM-dependent path (`vm create`, `task start`, `task session`, `task send`) stops at
  `exec: "multipass": executable file not found in $PATH`. Blocks — but for a human at the keyboard
  it's a two-minute `brew install --cask multipass`.
- **Linux targets only.** The desktop has to be Ubuntu 24.04 with an X11 session; macOS and
  Windows machines can only be operated by registering a *different* Linux box over SSH (BYOVM).
  There is no "point it at my own Mac" mode.
- **v0.0.2, experimental, gaps in the surface.** `noca status` returns `Error: noca status: not
  implemented`; `noca credentials doctor` returns bare `Error: credential_missing` on a fresh
  install; `noca sandbox tools` works only on `lite`-interface sandboxes (`tool catalog is not
  supported by noca-agent` on a regular one).
- **Controls depend on the entry point.** Approvals, reconciliation and evidence-gated completion
  exist only in NOCA's native runtime. Drive the controllers via Lite mode, Codex, or raw requests
  and you get isolation but none of the three. The blog says this plainly; don't quote the
  benchmark numbers as if they applied to your own Lite/E2E harness.
- **The agent inherits the target account's permissions.** A blocked terminal is still reachable by
  opening a terminal with desktop input, and data can leave by browser, command or clipboard.
  Scope has to be enforced at the account, not the tool.
- **Model requirements are real:** vision + forced tool calls (`tool_choice` requiring a tool); the
  planner, executor and assessor can use different OpenAI-compatible endpoints (types: `nvidia`,
  `openai`, `anthropic`, `local`). Vendor benchmark rows (OSWorld 1.0 88.1%, WebArena-Verified
  76.4%) are single-attempt runs with NVIDIA-chosen models — direction, not a promise.
- **Fat download, thin ops:** controller archives are 155 MB, the CLI 13 MB, and OpenShell + the
  agent image get pulled on first use. The public trace dataset is access-restricted.

## Try this
Ran on the Mac mini (macOS 26.7.3, arm64, Docker Desktop providing a Linux engine, no admin rights).

1. Read the sources: `README.md`, `hosted_docs/docs/quickstart/index.mdx`, `docs/architecture.md`,
   `docs/cli/README.md`, `examples/demos/README.md`, and the blog
   `research.nvidia.com/ai-security/five-controls-help-keep-computer-use-agents-within-scope`.
2. Install the documented way (release v0.0.2, not a source build):
   ```
   curl -fsSL -o install.sh "https://github.com/NVIDIA/NOCA/releases/download/v0.0.2/install.sh"
   NOCA_INSTALL_VERSION=v0.0.2 sh ./install.sh
   ```
   Saw: `Downloading NOCA v0.0.2 for darwin/arm64... / noca_0.0.2_darwin_arm64.tar.gz: OK /
   Installed noca to /Users/rajatjarvis/.local/bin/noca`
3. `export PATH="$HOME/.local/bin:$PATH"; noca version`
   → `noca 0.0.2 (commit: 0807956d52a0da2664259973ceb5d1e9122dd00f, built: 2026-12-23T04:22:46Z)`
   `noca credentials doctor` → `Error: credential_missing` (nothing configured yet)
   `noca status` → `Error: noca status: not implemented`
4. Start the OpenShell gateway (it downloads OpenShell on first use):
   `noca gateway start` then `noca gateway status` →
   ```
   Gateway: noca-ea441f4f1323
   Server: https://127.0.0.1:8081
   Status: connected
   Version: 0.1.4
   Lifecycle: running
   ```
5. Build a sandbox from the agent image — this really works and takes the image pull:
   `noca sandbox create --name noca-lite --base-tag v0.0.2 --pull-policy always`
   `noca sandbox list` →
   ```
   NAME       STATE  INTERFACE  LINKED_VM  OPENSHELL_VERSION  AGENT
   noca-lite  ready  lite                  v0.1.4             noca-agent
   ```
6. Look at the tool surface it exposes (this is the part worth reading):
   `noca sandbox tools noca-lite` → 69 routes, `27 computer / 26 browser / 16 terminal`, e.g.
   `computer.screenshot GET /screenshot/`, `computer.actions POST /actions`,
   `browser.click POST /interaction/click_element`, `browser.clipboard_get GET /interaction/clipboard/{session_id}`.
   On the `regular` sandbox the same command fails: `Error: tool catalog is not supported by noca-agent`.
7. Wire the router without spending anything — provider pointing at NVIDIA, dummy key, aliases created:
   ```
   export NVIDIA_API_KEY="dummy-not-a-real-key"
   noca router provider create --name scout-nvidia --type nvidia --base-url https://integrate.api.nvidia.com --from-existing
   noca router route add --alias noca/planning --provider scout-nvidia --model "dummy/planner" --timeout 600
   noca router route add --alias noca/general  --provider scout-nvidia --model "dummy/general"  --timeout 600
   noca router start
   ```
   `noca router status` → `Status: running (PID 56539) / Listen: 127.0.0.1:8090 / Routes: 2 / Providers: 1`
   `~/.noca/router.yaml` keeps `api_key_env: NVIDIA_API_KEY` — the key itself is not written down.
8. Prove the sandbox→router path without a model provider: `noca router probe noca-lite` →
   `OK: sandbox -> host-local router -> probe response received`
   `{"choices":[{"message":{"content":"pong","role":"assistant"}}],"model":"noca/_probe",...}`
   A plain `curl POST 127.0.0.1:8090/v1/chat/completions` with `{"model":"noca/_probe"}` returns the
   same `pong`; the same call with a real alias (`noca/general`) returns `404 page not found` — real
   routes are not callable from a host shell, only the probe alias is open.
9. Where it stops — the wall:
   ```
   noca vm create --service-tag v0.0.2
   [CHECK] Checking Multipass availability
   Error: check multipass availability: exec: "multipass": executable file not found in $PATH
   noca task start noca-lite --task-id scout-t1 --query 'Take a screenshot and describe the desktop.'
   Error: sandbox noca-lite is not linked to a VM; run `noca sandbox link noca-lite <vm>` before sending a task
   ```
   `brew install --cask multipass` needs an admin password (`sudo -n true` → "a password is required"),
   so **no agent task ran in this session**. What did run for real: CLI install, gateway, sandbox image
   and tool catalog, router config/start/probe. That is the honest boundary — a demo task needs one
   admin password and one API key with vision + forced tool calls, then:
   `noca vm create --service-tag v0.0.2` → open the "View desktop" URL → `noca sandbox link noca-test "$TARGET_VM"` → run
   `examples/demos/photo-geolocation` (~30 min, no downloads) or `gimp-color-grade` (~30 model requests).
10. Left the machine clean-ish: `noca router stop`; sandboxes `noca-test` and `noca-lite` and the gateway
    are still up — `noca sandbox destroy noca-lite` / `noca gateway stop` when done.

## Verdict
**Watch** the toolkit, **adopt the controls now**. The five controls (exact-call approvals,
observation-bound actions, reconciliation instead of replay, evidence-gated completion, credentials
host-side) are better than anything we currently run and can be copied into JobLine's write tools
this week without installing anything. The runtime itself is a v0.0.2 research framework that needs an
admin install and a dedicated Ubuntu desktop VM per target — that is a laptop-class dependency for a
feature we would still have to build around, so it is not today's answer for driving a client's
supplier portal.
