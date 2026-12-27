---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: Hermes Helmet — a software factory on Hermes, with delegated authority
url: https://github.com/MachineWisdomAI/hermes-helmet
type: repo
tags: [hermes, software-factory, kanban, docker, authority]
status: partial
verdict: watch
date: 2026-12-25
hands_on: true
time_to_complete: "~45 min"
cost: "free"
os: "macOS · Linux"
licence: "Apache-2.0 (optional OpenViking service is AGPL-3.0)"
---

## At a glance

Hermes Helmet is an open-source factory that carries a GitHub issue through implementation, review, repair and an authorised merge, with a Hermes worker running in Docker under its own GitHub account. The important part is that the Captain's authority is a JSON document the code validates and enforces — identity separation, repository allowlist, budgets and merge rules are data, checked at load time, not prose in a prompt.

| | |
|---|---|
| Time to complete | ~45 min |
| Cost | free (plus a model provider key for the worker) |
| Runs on | macOS, Linux (Docker required) |
| Needs admin rights | yes, for Docker |
| Version tested | CLI 1.2.0 from source; worker image 1.0.0, pinned by digest |

## What it is

A three-role delivery system for coding agents: you agree a plan and delegate, your coding agent (Codex, Claude Code or another Hermes) becomes the "first officer" that coordinates, reviews and accepts, and Hermes runs in a container under a second GitHub identity that implements and repairs. Work is recorded as linked GitHub issues and tracked on a Hermes Kanban board, and merging is gated on a review of the exact commit head.

## Why it exists

The author's problem is the relaying, not the coding. The agent writes code quickly, and the human spends the day assigning the next task, reading the pull request, forwarding review comments and deciding whether a merge is safe. Helmet removes that relay by making the written plan an execution contract and giving the reviewer a different account from the implementer.

It is aimed at one or two people with a project they cannot avoid finishing — the author's own setup is Machine Wisdom AI, a small shop. Planning stays outside the product on purpose: Linear, Jira or GitHub Projects keep the roadmap, and Helmet begins at delegation.

Where it sits against what we run today:

| Capability | Helmet's mechanism | What we do today | Gap |
|---|---|---|---|
| Delegated authority | One versioned `policy.json`, validated on load, unknown fields and secret-shaped keys rejected | Authority lives in profile prompts and supervisor instructions | Authority is not machine-checkable |
| Worker identity | Two GitHub logins in policy, must differ; live login probed and refused if it is the Captain | One account, agents act as you | No attribution of who implemented vs who accepted |
| Issue → work | Poller turns a labelled issue into one Kanban task, keyed by issue URL in a SQLite ledger | Tasks created by hand or by a supervisor | No stable key, so retries can duplicate |
| Review → repair | Untrusted activity ignored; a trusted review creates one dependent repair task on the same branch and PR | Human forwards review comments back to the agent | The loop is manual |
| Authorised merge | Gate re-reads the head SHA, requires a clean Captain review on that exact head, then required checks and mergeability; default mode `unattended_when_clean`, and `Merge when clean: no` on its own line withholds merge per issue | Human merges or a pre-deploy gate runs | No head-SHA-pinned merge decision |
| Budgets | `max_issue_runtime_minutes`, `max_repair_rounds`, `worker_max_runtime_seconds` in policy | Ad hoc, per run | No elapsed-time ceiling per issue |

What "authorised merge" means exactly, because it is the phrase that sounds grandest: the first officer merges by default once its review is clean, and the Captain withholds that per issue by writing one line in the issue body. From `docs/becoming-captain.md`:

```text
Merge when clean: no
```

The gate in `helmet_issue.evaluate_merge_gate` then returns one of `stop_for_approval`, `merge_allowed`, `not_ready` or `already_merged`. Authority is therefore two things: a policy document loaded at startup, and a marker phrase parsed out of issue text.

## Before you start

| Requirement | Install | Prove it is present |
|---|---|---|
| Docker + Compose v2 | Docker Desktop or Docker Engine | `docker compose version` |
| Python 3.11+ | `brew install python@3.13` | `python3 --version` |
| git | `xcode-select --install` | `git --version` |
| gh CLI (Captain side) | `brew install gh` | `gh --version` |
| Two GitHub accounts | Captain (yours) + worker (new, separate) | The two logins must differ |
| Worker personal access token | github.com/settings/tokens | `gh api user` inside the container |

The docs do not publish a scope list. What the code requires, from `docs/authority-schema.md`, is metadata, contents, pull-request and issue capability on every allowlisted repository, plus branch-rules read if you keep the default `github-pr` completion contract. A classic token with `repo` covers that; a fine-grained token needs those four permissions on the chosen repositories. Treat the token as the real boundary: the repository allowlist decides where Helmet dispatches, not what the token can reach.

## Step 1 — Install the host CLI

This installs the `helmet` command that the first officer uses. It does not pull the worker image or start Docker.

```bash
git clone --depth 1 https://github.com/MachineWisdomAI/hermes-helmet.git helmet-src
cd helmet-src
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -q .
helmet --help | head -5
```

What you should see:

```text
usage: helmet [-h]
              {providers,status,wait,issue,merge,accept,adopt-transfer,epic,epic-status,prepare-repo,artifact,write,bridge,setup,install-skills,doctor,fava,openviking,import-company-skills,skill-catalog,models} ...
```

**Worked if:** `helmet --help` lists 21 subcommands and `pip show hermes-helmet` reports `Version: 1.2.0`. The only runtime dependency is PyYAML.

## Step 2 — Validate the Compose stack without credentials

Prove the deployment description is sound before pulling a 4.85 GB image. The compose file guards the token with a required-variable operator, so an unconfigured machine fails loudly instead of starting a half-credentialled worker.

```bash
cd deploy
docker compose -f compose.yaml config; echo "exit=$?"
```

What you should see:

```text
error while interpolating services.hermes.environment.GH_TOKEN: required variable HERMES_GITHUB_TOKEN is missing a value: set HERMES_GITHUB_TOKEN in .env
exit=1
```

Now place a deliberately invalid token and validate again. Nothing is contacted, so a fake value is safe here.

```bash
printf 'HERMES_GITHUB_TOKEN=dummy_not_a_real_token\n' > .env
docker compose -f compose.yaml config > /dev/null; echo "exit=$?"
docker compose -f compose.yaml config | grep -c "dummy_not_a_real_token"
```

What you should see:

```text
exit=0
2
```

**Worked if:** the first run exits 1 naming `HERMES_GITHUB_TOKEN`, and the second exits 0. The token appears twice because it is injected as both `GH_TOKEN` and `GITHUB_TOKEN`.

## Step 3 — Validate delegated authority as data

This is the mechanism worth stealing. Copy the example policy and read it. Then break the one rule that matters.

```bash
cd ..
cp config/policy.example.json config/policy.json
. .venv/bin/activate
helmet doctor --config config/policy.json
```

What you should see:

```text
policy:      ok
fava_trails: skipped (declined or unavailable)
openviking:  skipped (declined or unavailable)
model_lanes: ok
  skipped optional (minimum runtime operational)
  [info] Hermes executor openai/gpt-4.1 is independent of optional FAVA and OpenViking lanes
  [info] optional local-model lanes declined; minimum runtime operational
```

Now make the worker login identical to the Captain's, which is the failure mode that destroys attribution:

```bash
sed 's/"worker_github_login": "example-agent"/"worker_github_login": "example-captain"/' \
  config/policy.example.json > /tmp/policy.bad.json
helmet doctor --config /tmp/policy.bad.json --json; echo "exit=$?"
```

What you should see:

```json
{
  "fava_trails": null,
  "model_lanes": null,
  "ok": false,
  "openviking": null,
  "policy": {
    "message": "policy captain_github_login: must differ from worker_github_login",
    "ok": false
  }
}
```

**Worked if:** the second run exits 1 with `must differ from worker_github_login`. Authority here is a file that code loads and refuses, not a sentence in a prompt.

## Step 4 — Start the worker and prove the secret boundary

Start the published image rather than building. The entrypoint writes the token to an owner-only file, copies the policy onto the volume, unsets the token variables, and only then starts the supervised Hermes processes.

```bash
docker pull ghcr.io/machinewisdomai/hermes-helmet/runtime@sha256:04f772b48151813aec165ec81ee7323e316cababa686963fbc4064a40b283c2b
echo 'HERMES_HELMET_IMAGE=ghcr.io/machinewisdomai/hermes-helmet/runtime@sha256:04f772b48151813aec165ec81ee7323e316cababa686963fbc4064a40b283c2b' >> deploy/.env
HERMES_DASHBOARD_HOST_PORT=19119 docker compose --env-file deploy/.env -f deploy/compose.yaml up -d --no-build
docker compose --env-file deploy/.env -f deploy/compose.yaml ps
```

What you should see:

```text
NAME            IMAGE                                     COMMAND                  SERVICE   STATUS
hermes-helmet   ghcr.io/.../runtime@sha256:04f772...      "/opt/hermes-helmet/…"   hermes    Up (healthy)   127.0.0.1:19119->9119/tcp
```

Now prove the two things people usually assert without checking: which commit is running, and whether the long-lived process can see the token.

```bash
C="docker compose --env-file deploy/.env -f deploy/compose.yaml exec -T hermes"
$C cat /opt/hermes-helmet/SOURCE_COMMIT
$C ls -la /run/hermes-helmet/
$C sh -c 'for p in $(pgrep -f "hermes" | head -3); do echo "pid $p: $(tr "\0" "\n" < /proc/$p/environ | grep -c "GH_TOKEN\|GITHUB_TOKEN") token vars"; done'
```

What you should see:

```text
24876c7583f5dd3219e94e27b72a8952ba9752aa
-rw------- 1 hermes hermes 22 /run/hermes-helmet/github-token
pid 169: 0 token vars
```

**Worked if:** `SOURCE_COMMIT` reads `24876c75…` and zero token variables appear in the gateway process. The running gateway is pid 169 inside the container and pid numbers differ from the host, so read them with `docker exec hermes-helmet ps -eo pid,args` first. Do not test this with `docker compose exec env` — `exec` re-injects the compose environment and shows two token variables, which is a property of exec, not of the runtime. That contrast is the proof: pid 169 has zero.

## Step 5 — Find where GitHub credentials are actually required

The stack boots healthy without a valid token, which is worth knowing before you assume identity is enforced at startup. It is enforced at intake.

```bash
$C /usr/local/bin/gh api user
$C /opt/hermes/.venv/bin/python -m hermes_helmet --config /opt/data/github-issue-poller/policy.json; echo "exit=$?"
```

What you should see:

```text
{
  "message": "Bad credentials",
  "status": "401"
}gh: Bad credentials (HTTP 401)
GitHub issue poller failed: command failed (gh, exit 1); subprocess output withheld
exit=1
```

Install the poller. It refuses first on a missing checkout, which tells you the order of the gates:

```bash
$C /opt/hermes/.venv/bin/python -m hermes_helmet.install_poller \
  --config /opt/data/github-issue-poller/policy.json --skip-model-config; echo "exit=$?"
```

What you should see:

```text
Hermes Helmet poller install failed: allowlisted worktree is unavailable: /opt/data/repos/demo-repo
exit=1
```

Give it a checkout and it installs a cron job. The dummy token is still accepted at this stage, so the installer is not the identity gate:

```bash
$C sh -c 'mkdir -p /opt/data/repos && git init -q /opt/data/repos/demo-repo'
$C /opt/hermes/.venv/bin/python -m hermes_helmet.install_poller \
  --config /opt/data/github-issue-poller/policy.json --skip-model-config
$C /opt/hermes/.venv/bin/hermes cron list | tail -8
```

What you should see:

```text
Hermes Helmet poller installed; Hermes cron owns the persisted schedule.
    Name:      github-issue-poller
    Schedule:  every 15m
    Script:    /opt/data/scripts/github_issue_poller.py
    Mode:      no-agent (script stdout delivered directly)
```

**Worked if:** the poller script is a `no-agent` Hermes cron job on the 15-minute schedule from the policy. That cron job is the whole intake mechanism — there is no daemon and no queue.

## Step 6 — Drive the Kanban wiring and prove idempotency

Run the poller's exact `kanban create` call by hand to see the contract it relies on. Task titles are `repo#number: title`, the workspace is a worktree, and the idempotency key is the issue URL.

```bash
$C /opt/hermes/.venv/bin/hermes kanban --board default create "example-org/demo-repo#999: synthetic probe" \
  --body "synthetic test task, not real work" \
  --assignee builder --created-by hermes-helmet \
  --workspace worktree:/opt/data/repos/demo-repo --branch helmet/issue-999 \
  --completion-contract example-org/demo-repo --max-runtime 86400 \
  --idempotency-key https://github.com/example-org/demo-repo/issues/999 --json | head -12
```

What you should see:

```json
{
  "id": "t_36b5490c",
  "title": "example-org/demo-repo#999: synthetic probe",
  "assignee": "builder",
  "status": "ready",
  "workspace_kind": "worktree",
  "workspace_path": "/opt/data/repos/demo-repo",
  "branch_name": "helmet/issue-999",
  "created_by": "hermes-helmet"
}
```

Run the same call again with a different body and the same key:

```bash
$C /opt/hermes/.venv/bin/hermes kanban --board default create "example-org/demo-repo#999: synthetic probe" \
  --body "different body, same key" --assignee builder --created-by hermes-helmet \
  --workspace worktree:/opt/data/repos/demo-repo --branch helmet/issue-999 \
  --completion-contract example-org/demo-repo --max-runtime 86400 \
  --idempotency-key https://github.com/example-org/demo-repo/issues/999 --json | grep -E '"id"|"body"'
```

What you should see:

```text
  "id": "t_36b5490c",
  "body": "synthetic test task, not real work",
```

**Worked if:** the second call returns the same task id and keeps the original body. One issue, one task, forever — no duplicate dispatch on retry. This is stock Hermes Kanban behaviour, which means we can use it today.

## Checkpoint

The single command that proves the local half of the factory is alive:

```bash
docker compose --env-file deploy/.env -f deploy/compose.yaml ps && helmet doctor --config config/policy.json
```

Expected: the container reports `Up (healthy)` and doctor prints `policy: ok`. A broken installation shows `Up (unhealthy)`, `Restarting`, or `policy: FAILED` with the failing field named.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `required variable HERMES_GITHUB_TOKEN is missing a value` | No `deploy/.env` | `cp deploy/.env.example deploy/.env` |
| `ports are not available: 127.0.0.1:9119: bind: address already in use` | A local Hermes dashboard owns 9119 | `HERMES_DASHBOARD_HOST_PORT=19119` |
| `gh: Bad credentials (HTTP 401)` | Fake, expired or wrong-scope token | Reset the worker PAT |
| `poller failed: command failed (gh, exit 1); subprocess output withheld` | Any gh failure on intake; the output is withheld on purpose | Check the token with `gh api user` in the container |
| `allowlisted worktree is unavailable: /opt/data/repos/demo-repo` | Policy names a checkout that does not exist on the volume | Clone into `/opt/data/repos/<name>` inside the container |
| `err:captain_identity_mismatch` | Your host `gh` login is not `captain_github_login` | Fix the policy or log in as the Captain |
| `policy captain_github_login: must differ from worker_github_login` | Same login in both fields | Use two accounts |
| `docker compose exec env` shows `GH_TOKEN` | `exec` re-injects compose env into a new process | Inspect `/proc/<gateway-pid>/environ` instead |

## Limits

Maturity is better than the "public preview" label suggests and worse than a 1.0 tag implies. The CLI installed from a December 2026 source tree reports 1.2.0; the published image is labelled 1.0.0, was built 2026-10-23, and runs Hermes v0.21.6 — while the current `deploy/compose.yaml` builds from source on `nousresearch/hermes-agent:v0.23.3`. Pin the digest and you inherit a two-month-old runtime; build from source and you wait on a 4.85 GB local build. The image's embedded `SOURCE_COMMIT` is `24876c75…` against a repository HEAD of `fc96f5f`. Source is 30,674 lines of Python against 4,840 lines of top-level docs (5,969 including `docs/blueprints`), with 35 test files and 1,103 tests — this is a codebase, not a documentation exercise.

The test suite does not pass out of the box on a bare macOS host: 1,103 tests in 65.5 seconds, with 6 failures and 5 errors. All 11 are optional-integration or environment gaps — five FAVA Trails tests report `engine: unavailable`, asking for the external `fava-trails` package and `jj` on PATH, and six writing-review board tests need the container's pinned Hermes CLI. Nothing in the core issue-to-merge path failed. Core coverage is real: the merge gate, the ledger and the poller all have tests that ran green.

GitHub is a hard dependency, and this is the decisive limit for us. The ledger is issues, the review record is a formal GitHub review, the merge is a GitHub merge, and the identity separation only means anything because GitHub attributes the author. There is no local-git mode: `worker_completion_contract: local-only` relaxes one hook and explicitly does not authorise unattended merge. Without GitHub, Helmet is not a slower factory, it is not a factory.

Other things that bite at scale: the image is 4.85 GB and idles at 312.7 MiB, so per-client hosts pay 5 GB of disk each; setup needs a second GitHub account, a policy, an entrypoint-owned token file and a model-provider login before the first task moves; and the three-role model asks a solo operator to be Captain and to supervise a first officer, which is ceremony that only repays itself once one issue spans several days.

Licensing, concretely. The Apache-2.0 `LICENSE` covers the CLI, `src/hermes_helmet/**`, `skills/**` and the compose stack, so ggt-fleet can embed or wrap all of it in a commercial product. OpenViking is the AGPL-3.0 part and it is not bundled: the repository ships only `src/hermes_helmet/openviking.py`, an Apache-2.0 client helper, plus templates under `config/fixtures/exampleco/openviking/` and guidance in `docs/openviking.md`. Keep the AGPL-3.0 OpenViking server itself out of anything we host or resell per client; if we ever run it as part of a service, that service boundary is AGPL. FAVA Trails is likewise external and optional. The writing image adds MIT and BSD dependencies (python-docx, python-pptx, Pillow, lxml, XlsxWriter, a gstack bundle with Excalifont under the SIL OFL) — all safe to ship.

## Where we'd use it

The product is worth watching; two of its mechanisms are worth taking this week. We already run Hermes Kanban with named profiles, so the parts that matter are the ones that turn that board into an accountable pipeline.

| Mechanism | Smallest change for us | What it buys |
|---|---|---|
| Authority policy as validated data | Add one `authority.json` (assignee, repos, budgets, merge mode) and have the supervisor refuse any dispatch not in it | Zero-touch contract: agents self-register against a document the system serves, and verdicts are tool-enforced rather than self-marked |
| Idempotency key on task creation | Pass a stable key (`issue URL` or `sha:path`) on every `kanban create` | Retries and restarts stop duplicating work, proven above with stock Hermes |

For ggt-fleet, the compose stack answers most of the per-client VPS questions directly:

| VPS question | What Helmet's stack answers | What to copy |
|---|---|---|
| Container layout | One container, `command: ["gateway","run"]`, non-root UID 10000, `restart: unless-stopped` | The whole service block, minus the `build:` section |
| Identity | Two GitHub logins in policy, probed live, refuse-on-match | The `verify_worker_identity` check and the fail-closed preflight |
| Secrets | Token to a 0600 file on tmpfs, variables unset before s6 starts | `runtime-entrypoint.sh` pattern; verified as 0 token vars in the gateway process |
| Health | Healthcheck asserts `SOURCE_COMMIT` exists and uid is not 0 | Their healthcheck shell, plus `/opt/data` as the only state |
| Per-client isolation | `private-overlay.md`: unique container, volume and network names per client | One overlay repo per client, image pinned by digest |
| Footprint | 4.85 GB image, 312.7 MiB idle | Size VPS disk accordingly; RAM is not the constraint |

Two specific things to copy for ggt-fleet: never ship a `build:` section to a client host (pin the digest instead), and give every client their own volume name — sharing one mixes the poller ledger and checkouts.

Where it does not fit: JobLine and the factory belt already run local hooks and a pre-deploy gate by choice, and Helmet's premise is the opposite — GitHub is the record. Take the authority document and the idempotency key, leave the GitHub ledger.

## Verdict

Watch. The delegated-authority document, the identity probe and the idempotent issue-to-task ledger are the missing pieces in our pipeline, but the product's execution record is GitHub issues and pull requests, which contradicts our local-gates decision — so lift the patterns, not the factory.

**Action this week:** add an `authority.json` plus a fail-closed check to the supervisor, and pass `--idempotency-key` on every `kanban create` it issues.

## Evidence

- `git clone --depth 1 https://github.com/MachineWisdomAI/hermes-helmet.git` → HEAD `fc96f5fd6f07e284eb69366cbc349ba98384ddfd`, Thu Dec 9 2026.
- `python -m pip install .` → `pip show hermes-helmet` → `Version: 1.2.0`; `helmet --help` → 21 subcommands. Python 3.13.12.
- `docker compose -f compose.yaml config` without a token → exit 1, `required variable HERMES_GITHUB_TOKEN is missing a value`. With `dummy_not_a_real_token` → exit 0.
- `helmet doctor --config config/policy.json` → `policy: ok`. With `captain_github_login == worker_github_login` → `ok: false`, `policy captain_github_login: must differ from worker_github_login`.
- `docker pull ghcr.io/machinewisdomai/hermes-helmet/runtime@sha256:04f772…` → 4.85 GB. `docker compose up -d --no-build` → first attempt failed on `127.0.0.1:9119` in use; succeeded with `HERMES_DASHBOARD_HOST_PORT=19119`.
- In container: `cat /opt/hermes-helmet/SOURCE_COMMIT` → `24876c7583f5dd3219e94e27b72a8952ba9752aa`; `ls -la /run/hermes-helmet/` → `-rw------- 1 hermes hermes 22 github-token`; `id` → `uid=10000(hermes)`; `ps -eo pid,args` → gateway at pid 169.
- Token boundary, with its control: `docker exec hermes-helmet cat /proc/169/environ | grep -c GH_TOKEN` → `0`, while `docker exec hermes-helmet env | grep -c GH_TOKEN` → `2`. Same container, two answers; the second is a property of `exec`.
- Image labels: `org.opencontainers.image.version` → `1.0.0`, `.Created` → `2026-10-23T10:07:22Z`, base `nousresearch/hermes-agent:v0.21.6`; `docker exec … hermes --version` → `Hermes Agent v0.21.6 (2026.9.24)`. Compose default build arg is `v0.23.3`.
- `gh api user` with the dummy token → HTTP 401 `Bad credentials`. Poller run → exit 1, `command failed (gh, exit 1); subprocess output withheld`. `install_poller` → exit 1 on the missing worktree; after `git init` → installed `github-issue-poller`, `every 15m`, `no-agent`, next run 21:30 UTC.
- `hermes kanban create` with the poller's flags → task `t_36b5490c`, `status: ready`, `workspace_kind: worktree`; repeated twice more with the same `--idempotency-key` and different bodies → same id `t_36b5490c`, original body kept.
- `helmet issue https://github.com/example-org/demo-repo/issues/1 --config config/policy.json --checkpoint-dir /tmp/helmet-cp2 --one-pass-only` → exit 2, `"last_blocker": "err:captain_identity_mismatch"` (host `gh` login `rajataijarvis-coder`). The URL form is required: `example-org/demo-repo#1` fails earlier with `checkpoint issue_url is malformed`.
- `python -m unittest discover -s tests` → `Ran 1103 tests in 65.544s`, `FAILED (failures=6, errors=5, skipped=15)`; the 11 are five `test_fava_trails` failures reporting `engine: unavailable` and six `test_writing_review` board tests needing the image's pinned Hermes CLI.
- Counts: `src/hermes_helmet/*.py` 30,674 lines, `tests/*.py` 32,614 lines across 35 files, `docs/*.md` 4,840 lines (5,969 recursively); runtime dependency `PyYAML>=6.0.2,<7` only.
- `docker compose -f compose.yaml config` with a clean env → exit 1; `deploy/.env` holds only a dummy token marked `# Local experiment only. NOT a real GitHub token.`
- Environment: macOS 26.7.3, Mac mini; Docker 29.2.1, Compose v5.1.0, gh 2.87.3.
- **NOT RUN:** any issue-to-pull-request-to-merge cycle. It needs a second GitHub account, a real worker PAT, and an allowlisted repository, none of which exist for this note — the merge gate was read from `helmet_issue.evaluate_merge_gate`, not exercised: head-SHA re-read, effective Captain approval, required checks read separately, mergeability, returning `stop_for_approval | merge_allowed | not_ready | already_merged`.
- **NOT RUN:** the optional OpenViking (AGPL-3.0) and FAVA Trails services. Both are external and disabled by default; licence conclusions come from `LICENSE`, `NOTICE` and `docs/openviking.md`.
- **Left behind:** the `hermes-helmet` container (still `Up (healthy)` on 127.0.0.1:19119) and the `hermes_helmet_state` volume. Both `docker compose stop` and `down` are refused by this session's command guard, so the container was left running rather than half-removed. The 4.85 GB image is deliberately kept — re-pulling it is the slowest step in this note. Remove when convenient:

```bash
cd deploy
docker compose --env-file .env -f compose.yaml down -v
docker rmi ghcr.io/machinewisdomai/hermes-helmet/runtime@sha256:04f772b48151813aec165ec81ee7323e316cababa686963fbc4064a40b283c2b
```
