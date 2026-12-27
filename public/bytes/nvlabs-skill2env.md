---
published: true
published_at: 2026-12-26
published_url: https://linkvault-five-alpha.vercel.app
title: Skill2Env — turn Agent Skills into RL-ready terminal tasks (NVIDIA Labs)
url: https://github.com/NVlabs/Skill2Env
type: repo
tags: [agent-evals, rl-training, docker, synthetic-data, skillhub]
status: partial
verdict: watch
date: 2026-12-26
hands_on: true
time_to_complete: "~30 min to install and inspect; hours to generate one task"
cost: "free software · ~$11+ per generated task in Codex API usage"
os: "Linux with Docker (macOS blocked at the Docker gate in our test)"
licence: "Apache-2.0 (SkillHub bundles keep their own terms)"
---

## At a glance

A pipeline that reads a folder of `SKILL.md` files and has Codex agents write complete, Dockerised terminal-task environments out of them, with tests, a rubric and a reference solution. The important part is the acceptance gate: a candidate task is kept only if the reference solution scores full marks and a do-nothing agent scores zero.

| | |
|---|---|
| Time to complete | ~30 min (clone, install, inspect) |
| Cost | free code; >$90k API spend for the 7,971-task corpus in the paper |
| Runs on | Linux host with Docker reachable; macOS attempt failed at the Docker gate |
| Needs admin rights | yes for the AppArmor fix on Ubuntu, no otherwise |
| Version tested | v0.3.0 at commit `8cef4ae` |
| Produced a task? | no — see Step 4 |

## What it is

Skill2Env is three things in one repository: a generator that turns an Agent Skill into a Harbor-format terminal task, a curated corpus of 2,396 skills (1428 folders) to generate from, and a published dataset of 7,496 tasks on Harbor Hub. You do not train anything to use the dataset; you point a harness at it.

## Why it exists

Public Agent Skills encode real human workflows and often state their own success criteria, so they are a cheap source of supervision for agentic RL. The authors' problem is that a `SKILL.md` is prose, and RL needs an executable environment with a reward, so they built the compiler and the verifier that turns one into the other.

From the paper (arXiv 2612.31936): 3.4k source skills became 8k environments, and 150 steps of FlashREINFORCE on the result moved Qwen-3.8 27B by +9.0 points on Terminal-Bench 2.1 and +7.1 on their private S2EBench. It is built for model trainers with a container farm, not for app teams.

## Before you start

| Prerequisite | Install | Prove it |
|---|---|---|
| Docker daemon | Docker Desktop or dockerd | `docker info` prints a Server block |
| Python 3.12+ | `uv` manages it | `uv run python --version` |
| uv | `brew install uv` | `uv --version` |
| Codex CLI signed in | `npm install -g @openai/codex` then `codex login` | `ls ~/.codex/auth.json` |
| Docker Hub login | `docker login` | pull quota is authenticated |
| Disk | 20 GB+ free recommended | `df -h /` |

The Codex login is not optional and cannot be swapped for an API key in the CLI flags: the generator bind-mounts `~/.codex/auth.json` into every agent container.

## Step 1 — Clone and install

The package is a thin Python wrapper that shells Docker and imports `harbor==0.16.0`, so install is one command.

```bash
git clone --depth 1 https://github.com/NVlabs/Skill2Env /tmp/skill2env-w1
cd /tmp/skill2env-w1
git rev-parse HEAD
uv sync
uv run skill2env --help
```

What you should see:

```text
8cef4aeeb1e859a9ea9b8963e13af981672724fe
Resolved 94 packages in 5ms
Checked 92 packages in 11ms
usage: skill2env [-h] {generate,submit} ...
```

**Worked if:** the CLI prints `{generate,submit}` and `uv run python --version` reports 3.13.12 or newer.

## Step 2 — Check the two credentials it will demand

Generation needs a Codex auth file on the host and a Docker daemon that answers within 60 seconds. Both are easy to fake-check and hard to notice until a run dies.

```bash
ls -l ~/.codex/auth.json
docker version --format '{{.Server.Version}}'
```

What you should see:

```text
-rw-------  1 rajatjarvis  staff  1234 Dec 25 11:12 /Users/rajatjarvis/.codex/auth.json
27.5.1
```

**Worked if:** the auth file exists and a server version prints. On this machine the first line passed and the second hung past 120 seconds, which is the failure that ends the story at Step 4.

## Step 3 — See the size of the input corpus

`--input-root` scans recursively for `SKILL.md`, so one skill, one family, or the whole hub are the same command.

```bash
cd /tmp/skill2env-w1
find SkillHub/skills -name SKILL.md | wc -l
ls SkillHub/skills | wc -l
ls SkillHub/test_samples
```

What you should see:

```text
    2396
    1428
game-developer
pdf-extractor
```

**Worked if:** you get 2,396 `SKILL.md` files across 1,428 top-level skill folders, and two small samples for a first run.

## Step 4 — Generate one task (this is where our host stopped)

One skill, one task, one worker. On a 4-CPU Linux host the README quotes 20 to 30 minutes plus the generator image build.

```bash
cd /tmp/skill2env-w1
uv run skill2env generate \
  --input-root SkillHub/test_samples/pdf-extractor \
  --out /tmp/s2e-out2 \
  --max-tasks-per-skill 1 \
  --max-parallel-workers 1
```

What you should see on a working host (README):

```text
output/quickstart/task_query_<8-char-id>/instruction.md
output/quickstart/task_query_<8-char-id>/task.toml
output/quickstart/task_query_<8-char-id>/tests/rubric.md
```

What this host actually produced, in `.skill2env/runs/20261226T164636Z-5ab792/status.json`:

```json
{
  "jobs": {
    "0000-root:creator:000": {
      "message": "generator setup failed [docker_timeout]: Docker command timed out after 60s: ['docker', 'image', 'inspect']",
      "stage": "setup",
      "status": "failed"
    }
  },
  "status": "failed"
}
```

**Worked if:** `summary.json` reports `"retained_tasks": 1` and the run exits zero. Here `summary.json` reported `"retained_tasks": 0` with `"status_counts": {"failed": 1}`, so **generation is NOT RUN on macOS in this test** — the Docker daemon never answered, even after `open -a Docker` and 4 minutes of waiting.

## Step 5 — Consume the published dataset instead

The 7,496-task corpus and its 1,508-task lite subset are on Harbor Hub, and `harbor` is already in the venv, so you can benchmark without generating anything.

```bash
cd /tmp/skill2env-w1
uv run harbor download --help
uv run harbor run -d skill2env/skill2env-lite -a <agent> -m <model>
```

What you should see:

```text
Usage: harbor download [OPTIONS] NAME
 Download a task or dataset.
```

**Worked if:** `harbor download` resolves the dataset name. **NOT RUN**: `harbor run` needs the same Docker daemon that failed in Step 4, and a full `harbor download` of the 1,508-task set needed more space than this disk had (2.1 GB free of 460 GB).

## Checkpoint

The one command that proves the whole chain is alive on a real host:

```bash
cd /tmp/skill2env-w1
uv run skill2env generate --input-root SkillHub/test_samples/game-developer \
  --out /tmp/s2e-check --max-tasks-per-skill 1 --max-parallel-workers 1
```

What you should see:

```json
{"retained_tasks": 1, "acceptance_gate": {"passed": true}}
```

A broken install prints the `docker_timeout` or `creator_contract_failed` block from Step 4 instead, with `"retained_tasks": 0`.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `generator setup failed [docker_timeout]: Docker command timed out after 60s: ['docker','image','inspect']` | daemon up but unresponsive (Docker Desktop half-started on macOS) | get `docker version` to return before running; on Linux start `dockerd` first |
| `docker info` never returns | stale socket at `~/.docker/run/docker.sock` with a dead backend | restart Docker Desktop, or `docker context use default` |
| `bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted`, tasks end `creator_contract_failed` | Ubuntu AppArmor blocks unprivileged user namespaces inside the nested Codex sandbox | `sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0` and persist it in `/etc/sysctl.d/` |
| `No space left on device` while unpacking tasks | task environments vendor real repos and fixtures | raise the volume; a single accepted task is capped at 128 MiB but a batch is not |
| run dies on auth | `~/.codex/auth.json` missing on a headless box | sign in on a browser machine, copy the file, or pass `--auth-json` |

## Limits

- **Cost per task.** The paper states over $90k of API usage for 7,971 tasks, roughly $11 each at `gpt-5.6-sol` with `xhigh` reasoning. This is a data-lab tool, not a CI job.
- **One provider.** Codex is the generator and the only supported backend; the flags expose `--model` and `--reasoning-effort` but the auth path is a Codex login file.
- **Linux assumption.** The README requires a Linux host. Codex runs a nested sandbox inside the container, which is why Ubuntu needs the AppArmor sysctl; on macOS we never got past the Docker gate.
- **No teacher-solve pass.** By design the authors skip "a teacher LLM solves it first", so unsolvable tasks are filtered later by RL advantage, not at generation time.
- **Dataset licence is not in the README.** Project code is Apache-2.0 and `SkillHub/` keeps third-party terms per `skillhub_source_licenses.csv`; the Hub dataset's own terms are not stated in the repository.
- **Not an app test suite.** The output is a reward function for training a terminal agent, not a regression test for your product's routes or API.

## Where we'd use it

Not for generation: FrankMate and JobLine are not trained, and $11 a task for evals we can write in an hour is the wrong trade. The useful half is the lite dataset as an outside yardstick for the local model that reviews code in the factory belt (`ollama gpt-oss:20b`) — 1,508 tasks with programmatic rewards is a far harder test than the prompts we hand-write, and it would replace nothing except our own guesswork about whether that model is good enough to review JobLine's Mastra changes. For the academy it is a source of realistic exercise briefs, but each one is Apache/third-party mixed, so reuse means checking the source Skill's licence per task.

## Verdict

**Watch.** The acceptance gate (reference solution must pass every metric, no-op must fail every metric) is the best idea in the repo and costs nothing to copy into FrankMate's tool evals; the generator itself needs a Linux Docker farm and an OpenAI-heavy bill that we do not have. Action this week: on the Hostinger VPS, `harbor run -d skill2env/skill2env-lite` over 20 data-processing tasks with `gpt-oss:20b` and record the pass rate before trusting it as a reviewer.

## Evidence

Run on macOS 26.7.3 (Mac mini, arm64), 2026-12-26, in `/tmp/skill2env-w1`.

- `git clone --depth 1 https://github.com/NVlabs/Skill2Env` then `git rev-parse HEAD` → `8cef4aeeb1e859a9ea9b8963e13af981672724fe`
- `uv --version` → `uv 0.11.2`; `uv run python --version` → `Python 3.13.12`; `uv sync` → `Resolved 94 packages in 5ms`
- `uv run skill2env --help` → `{generate,submit}`; `uv run skill2env generate --help` → 15 flags listed
- `uv pip list` → `harbor 0.16.0`, `pyyaml 6.0.3`, `rich 15.0.0`
- `find SkillHub/skills -name SKILL.md | wc -l` → `2396`; `ls SkillHub/skills | wc -l` → `1428`
- `uv run skill2env generate --input-root SkillHub/test_samples/pdf-extractor --out /tmp/s2e-out2 --max-tasks-per-skill 1 --max-parallel-workers 1` → run `20261226T164636Z-5ab792`, `status.json` `docker_timeout` on `docker image inspect`, `summary.json` `retained_tasks: 0`
- `docker version --format '{{.Server.Version}}'` and `docker info` → both timed out at 120s after `open -a Docker`; `~/.docker/run/docker.sock` exists and Docker Desktop backend processes were running
- `uv run harbor --version` → `0.16.0`; `uv run harbor check --help` → runs an evaluator agent in a Docker environment, so it was not attempted
- Paper numbers read from the arXiv PDF text (2612.31936) parked at `/tmp/s2e-paper.txt`: 7,971 tasks from ~3.4k skills, >$90k API cost, +9.0pp Terminal-Bench 2.1, +7.1pp S2EBench, the Oracle/NOP acceptance rule, and the worked example task `task_security-ownership-map_1skgw3bk`
- **NOT RUN**: any successful generation, `harbor run`, or dataset download. Reasons: Docker daemon unresponsive on this host, and 2.1 GB free disk against a 1,508-task dataset that had already hit `OSError: [Errno 28] No space left on device` in the earlier attempt on this same machine (log at `/tmp/s2e-dl.log`).
- Machine assumption: the VPS has not been tried, so the Step 5 action is a plan, not a verified result.
