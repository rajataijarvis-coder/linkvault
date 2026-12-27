---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: "Open Factory Spec — software factories as YAML, with no runtime attached"
url: https://github.com/warpdotdev/open-factory-spec
type: repo
tags: [spec, agents, orchestration, evaluation, yaml]
status: partial
verdict: watch
date: 2026-12-25
hands_on: true
time_to_complete: "~40 min"
cost: "free"
os: "macOS · Linux"
licence: "MIT"
---

## At a glance

A normative file format (v0.2.0) for describing a multi-agent software factory — workers, blueprint stages, gates, runners, scorers, benchmarks — as Markdown and YAML in a git repo. The important thing: the repo ships prose and JSON Schemas but no validator, and the only official checker rejects the version the spec mandates, so you write your own conformance check or you have nothing.

| | |
|---|---|
| Time to complete | ~40 min |
| Cost | free |
| Runs on | macOS or Linux, Python 3.9+ |
| Needs admin rights | no |
| Version tested | SPEC 0.2.0 · schemas 0.2.0 · examples repo v1alpha1 |

## What it is

Twelve JSON Schemas (draft 2020-12) plus a 275-line SPEC.md that fixes the directory layout and the rules a schema cannot express: one foreman per factory, stage edges, inheritance, hook enforcement. A factory is a directory with `factory.yaml` at the root and optional `workers/`, `stages/`, `runners/`, `automations/`, `scorers/`, `benchmarks/` around it.

## Why it exists

Warp's stated problem: prompts and SKILL.md files coordinate one agent well and a team of agents badly, because orchestration hides in prose, one edit breaks a step you were not looking at, and you cannot tell whether a model change improved or regressed output. The audience is an engineering org running several specialist agents over several repositories, wanting that system reviewed and rolled back like code.

## Before you start

| Need | Install | Prove it |
|---|---|---|
| git | already present on macOS | `git --version` |
| Python 3.9+ | `brew install python@3.13` | `python3 --version` |
| PyYAML | `python3 -m pip install pyyaml` | `python3 -m pip show pyyaml` |
| jsonschema 4.18+ | `python3 -m pip install jsonschema` | `python3 -m pip show jsonschema` |

`jsonschema` before 4.18 cannot do draft 2020-12. The `ajv` route works only with ajv 8; the ajv 6 that ships in most older `node_modules` has no 2020-12 build and will not load these schemas.

## Step 1 — Clone the spec and the examples repo, and see what actually ships

Two repos: the spec, and the example factories that hold the only validator in the ecosystem.

```bash
git clone --depth 1 https://github.com/warpdotdev/open-factory-spec.git /tmp/ofs
git clone --depth 1 https://github.com/warpdotdev/warp-factory-examples.git /tmp/wfe
find /tmp/ofs -type f -not -path '*/.git/*' | sort
ls /tmp/wfe/scripts
```

What you should see:

```text
/tmp/ofs/.gitignore
/tmp/ofs/LICENSE
/tmp/ofs/README.md
/tmp/ofs/SPEC.md
/tmp/ofs/docs/assets/blueprint-workflow.png
/tmp/ofs/docs/assets/factory-stack.png
/tmp/ofs/docs/assets/scoring-loop.png
/tmp/ofs/docs/automations.md
/tmp/ofs/docs/benchmarks.md
/tmp/ofs/docs/blueprints.md
/tmp/ofs/docs/factory.md
/tmp/ofs/docs/runners.md
/tmp/ofs/docs/scorers.md
/tmp/ofs/docs/skills.md
/tmp/ofs/docs/webhooks.md
/tmp/ofs/docs/workers.md
/tmp/ofs/schemas/automation.schema.json
/tmp/ofs/schemas/benchmark-suite.schema.json
/tmp/ofs/schemas/benchmark-task.schema.json
/tmp/ofs/schemas/common.schema.json
/tmp/ofs/schemas/component-exports.schema.json
/tmp/ofs/schemas/factory.schema.json
/tmp/ofs/schemas/import.schema.json
/tmp/ofs/schemas/runner.schema.json
/tmp/ofs/schemas/scorer.schema.json
/tmp/ofs/schemas/settings.schema.json
/tmp/ofs/schemas/webhook.schema.json
/tmp/ofs/schemas/worker.schema.json
check_conventions.py
test_check_conventions.py
test_validate_factory_files.py
validate_factory_files.py
```

**Worked if:** there is no `package.json`, no `bin/`, no CLI in the spec repo — only docs and schemas — and the examples repo carries the validators.

## Step 2 — Build the smallest factory that can exist

A root manifest and one worker with the foreman role. That is the whole minimum: SPEC §5.1 requires `schemaVersion`, `name`, `repositories`, and one of `workerDefaults` / `extends`; §5.2 requires at least one effective worker and exactly one foreman.

```bash
mkdir -p ~/ofs-lab/workers/foreman
cp -r /tmp/ofs/schemas ~/ofs-lab/schemas
cd ~/ofs-lab
```

`factory.yaml`:

```yaml
schemaVersion: "0.2.0"
name: rajats-minimal-factory
description: Smallest factory that validates against the 0.2.0 schemas.

codeForges:
  - github

repositories:
  - owner: rajatjarvis
    name: linkvault

workerDefaults:
  model: claude-sonnet-4-6
```

`workers/foreman/worker.md` — frontmatter is the config, the body is the system prompt:

```markdown
---
workerRole: foreman
---
You are the foreman. You receive a task, decide whether it needs a spec, and route
it to a specialist worker.
```

What you should see:

```text
$ find . -type f -not -path './schemas/*' | sort
./factory.yaml
./workers/foreman/worker.md
```

**Worked if:** the tree has `factory.yaml` at its root and exactly one `worker.md` declaring `workerRole: foreman`.

## Step 3 — Write the conformance check yourself

Nothing in either repo validates a 0.2.0 tree, so the check is yours. Two passes: every file against its schema, then the SPEC §5 rules that span files.

```python
#!/usr/bin/env python3
"""Validate an Open Factory Spec v0.2.0 tree.

Two passes, because SPEC.md says JSON Schema cannot express cross-file rules:
  1. schema pass  - every file against schemas/*.schema.json (draft 2020-12)
  2. invariants   - the rules in SPEC.md section 5 that span files

usage: python3 validate.py <factory-root>
"""
import json
import sys
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

root = Path(sys.argv[1] if len(sys.argv) > 1 else ".").resolve()
sdir = root / "schemas"

# --- load every schema, give it an absolute $id so the relative $refs resolve ---
registry = Registry()
schemata = {}
for p in sorted(sdir.glob("*.json")):
    s = json.loads(p.read_text())
    s["$id"] = p.as_uri()
    schemata[p.name] = s
    registry = registry.with_resource(p.as_uri(), Resource.from_contents(s, default_specification=DRAFT202012))

fails = []


def check(label, schema_name, data):
    v = Draft202012Validator(schemata[schema_name], registry=registry)
    errs = sorted(v.iter_errors(data), key=lambda e: list(e.absolute_path))
    if not errs:
        print(f"  ok    {label}")
        return
    for e in errs:
        where = "/".join(str(x) for x in e.absolute_path) or "(root)"
        fails.append(f"{label}: {where}: {e.message}")


def load_yaml(p):
    return yaml.safe_load(p.read_text())


def load_frontmatter(p):
    text = p.read_text()
    if not text.startswith("---"):
        return None
    _, fm, _body = text.split("---", 2)
    return yaml.safe_load(fm) or {}


print(f"Open Factory Spec tree: {root}\n")

# --- pass 1: schema validation -------------------------------------------------
print("schema pass")
if not (root / "factory.yaml").exists():
    fails.append("missing factory.yaml at root")
    factory = {}
else:
    factory = load_yaml(root / "factory.yaml")
    check("factory.yaml", "factory.schema.json", factory)

for wm in sorted(root.glob("workers/*/worker.md")):
    check(str(wm.relative_to(root)), "worker.schema.json", load_frontmatter(wm) or {})
for am in sorted(root.glob("automations/*/automation.md")):
    check(str(am.relative_to(root)), "automation.schema.json", load_frontmatter(am) or {})
for sm in sorted(root.glob("scorers/*/scorer.md")):
    check(str(sm.relative_to(root)), "scorer.schema.json", load_frontmatter(sm) or {})
for y in sorted(root.glob("runners/*.yaml")) + sorted(root.glob("webhooks/*.yaml")) + sorted(
    root.glob("imports/*.yaml")
) + sorted(root.glob("settings/*.yaml")) + sorted(root.glob("benchmarks/*/suite.yaml")) + sorted(
    root.glob("benchmarks/*/tasks/*.yaml")
):
    kind = y.parent.name
    schema = {
        "runners": "runner.schema.json",
        "webhooks": "webhook.schema.json",
        "imports": "import.schema.json",
        "settings": "settings.schema.json",
        "benchmarks": "benchmark-suite.schema.json",
        "tasks": "benchmark-task.schema.json",
    }.get(kind)
    if schema:
        check(str(y.relative_to(root)), schema, load_yaml(y))

# --- pass 2: cross-file invariants (SPEC.md section 5) -------------------------
print("\ninvariant pass")

# 5.2: exactly one effective worker, and exactly one of them is the foreman
workers = {}
for wm in sorted(root.glob("workers/*/worker.md")):
    workers[wm.parent.name] = load_frontmatter(wm) or {}
foremen = [n for n, fm in workers.items() if fm.get("workerRole") == "foreman"]
if not workers:
    fails.append("invariant: factory has no workers/ (SPEC 5.2 needs at least one effective worker)")
elif len(foremen) != 1:
    fails.append(f"invariant: expected exactly one foreman, found {foremen or 'none'}")
else:
    print(f"  ok    exactly one foreman ({foremen[0]})")

# 5.2: a declared runner must exist locally
runner_names = {p.stem for p in root.glob("runners/*.yaml")}
for name, fm in workers.items():
    r = fm.get("runner")
    if r and "/" not in r and r not in runner_names:
        fails.append(f"invariant: worker '{name}' declares runner '{r}' but runners/{r}.yaml does not exist")

# 5.1: every requiredRepos entry must match a repository declared in factory.yaml
declared = {(r.get("owner"), r.get("name")) for r in (factory.get("repositories") or [])}
for name, fm in workers.items():
    for rr in fm.get("requiredRepos") or []:
        if (rr.get("owner"), rr.get("name")) not in declared:
            fails.append(
                f"invariant: worker '{name}' requiredRepos {rr.get('owner')}/{rr.get('name')} is not in factory.yaml"
            )

# 5.3: stage prompt files a blueprint points at must exist
bp = factory.get("blueprint") or {}


def walk_stages(stages, prefix=""):
    for sname, stage in (stages or {}).items():
        full = f"{prefix}{sname}"
        prompt = stage.get("prompt")
        if isinstance(prompt, dict) and "file" in prompt:
            if not (root / prompt["file"]).exists():
                fails.append(f"invariant: stage '{full}' points at missing file {prompt['file']}")
        if "stages" in stage:
            walk_stages(stage["stages"], full + "/")


if bp.get("stages"):
    walk_stages(bp["stages"])

# --- report --------------------------------------------------------------------
print()
if fails:
    for f in fails:
        print(f"  FAIL  {f}")
    print(f"\nFAIL - {len(fails)} problem(s)")
    sys.exit(1)
print("PASS - file schemas and cross-file invariants both hold")
```

Save it as `validate.py` in the factory root and run it:

```bash
cd ~/ofs-lab
python3 validate.py .
```

What you should see:

```text
Open Factory Spec tree: /Users/rajatjarvis/ofs-lab

schema pass
  ok    factory.yaml
  ok    workers/foreman/worker.md

invariant pass
  ok    exactly one foreman (foreman)

PASS - file schemas and cross-file invariants both hold
```

**Worked if:** the last line is `PASS - file schemas and cross-file invariants both hold`.

## Step 4 — Add a stage, a second worker and a human gate

The blueprint is the part worth understanding: stages, natural-language edges, and gates that pause for a person. Each leaf stage needs a `prompt` — inline text or a file.

```yaml
blueprint:
  worker: foreman
  start:
    to: triage
  stages:
    triage:
      worker: foreman
      prompt:
        file: stages/triage.md
      to:
        - stage: spec
          when: The ask needs a written spec before code.
        - stage: end
          when: It is a question that only needs an answer.
    spec:
      worker: spec-critic
      prompt:
        file: stages/spec.md
      outputs: A spec file and a verification plan.
      gates:
        sign_off:
          prompt: Approve the spec, or send it back with notes.
          outputs: "'approved' to continue, or 'revise' with feedback"
      to:
        - stage: end
          when: The spec is approved.
```

```bash
mkdir -p ~/ofs-lab/stages ~/ofs-lab/workers/spec-critic
printf -- '---\n---\nRead the ask and decide whether it needs a spec.\n' > ~/ofs-lab/stages/triage.md
printf -- '---\n---\nName the missing case and the verification that would prove it.\n' > ~/ofs-lab/stages/spec.md
printf -- '---\ndescription: Critiques a spec before any code is written.\n---\nYou find the unstated assumption.\n' > ~/ofs-lab/workers/spec-critic/worker.md
python3 validate.py .
```

What you should see:

```text
Open Factory Spec tree: /Users/rajatjarvis/ofs-lab

schema pass
  ok    factory.yaml
  ok    workers/foreman/worker.md
  ok    workers/spec-critic/worker.md

invariant pass
  ok    exactly one foreman (foreman)

PASS - file schemas and cross-file invariants both hold
```

**Worked if:** `factory.yaml` now reports `ok`, which means the whole blueprint graph — root foreman, two stages, one gate, both prompt files — satisfies `factory.schema.json`.

## Step 5 — Break it three ways and watch what catches what

Two of the three failures are caught; one is not, and the silent one is the reason this spec is not adoptable as-is.

```bash
cp -r ~/ofs-lab /tmp/ofs-broken
printf -- '---\n---\nYou are a worker with no role declared.\n' > /tmp/ofs-broken/workers/foreman/worker.md
printf '\nnetworkPolicy: {}\n' >> /tmp/ofs-broken/factory.yaml
printf 'autoApprove: true\n' >> /tmp/ofs-broken/factory.yaml
python3 ~/ofs-lab/validate.py /tmp/ofs-broken
```

What you should see:

```text
Open Factory Spec tree: /private/tmp/ofs-broken

schema pass
  ok    workers/foreman/worker.md
  ok    workers/spec-critic/worker.md

invariant pass

  FAIL  factory.yaml: (root): 'autoApprove' does not match any of the regexes: '^x-'
  FAIL  invariant: expected exactly one foreman, found none

FAIL - 2 problem(s)
```

`networkPolicy: {}` was accepted: an empty object means deny all non-platform egress, which is why the file kept validating. The unknown key is rejected because every core object is `additionalProperties: false` with one escape hatch — rename it `x-autoApprove` and it validates again. The missing `workerRole` is invisible to the schema: omitting it means `custom`, so the factory has no foreman at all.

Now the silent one — point both `- stage: end` edges at `handoff`, which no stage defines, so `end` also stops being reachable:

```bash
cp -r ~/ofs-lab /tmp/ofs-graph
sed -i '' 's/- stage: end/- stage: handoff/' /tmp/ofs-graph/factory.yaml
python3 ~/ofs-lab/validate.py /tmp/ofs-graph
```

What you should see:

```text
Open Factory Spec tree: /private/tmp/ofs-graph

schema pass
  ok    factory.yaml
  ok    workers/foreman/worker.md
  ok    workers/spec-critic/worker.md

invariant pass
  ok    exactly one foreman (foreman)

PASS - file schemas and cross-file invariants both hold
```

**Worked if:** you see a `FAIL` for the unknown key and the missing foreman, and then a `PASS` for the blueprint edge that SPEC §5.3 calls an error.

## Step 6 — Run Warp's own validator against your tree

The examples repo has the official checker, and it does not validate locally: it posts the tree to `https://app.warp.dev/api/v1/factory-files/validate` and has "deliberately no local fallback".

```bash
cd /tmp/wfe
python3 scripts/validate_factory_files.py ~/ofs-lab
echo "exit=$?"
python3 scripts/validate_factory_files.py examples/core-blueprint-minimal
echo "exit=$?"
```

What you should see:

```text
1 problem(s) in /Users/rajatjarvis/ofs-lab:
  factory.yaml:1: FF_UNSUPPORTED_VERSION: unsupported schemaVersion "0.2.0"
Validated with the warp-server parser for 0.2.0; state-dependent apply checks were not run.
exit=1
/private/tmp/wfe/examples/core-blueprint-minimal: factory files are valid.
Validated with the warp-server parser for v1alpha1; state-dependent apply checks were not run.
exit=0
```

All 26 examples in that repo declare `schemaVersion: v1alpha1`, not `0.2.0`:

```bash
grep -h "schemaVersion" /tmp/wfe/examples/*/factory.yaml | sort | uniq -c
```

```text
  26 schemaVersion: v1alpha1
```

**Worked if:** your spec-compliant tree fails with `FF_UNSUPPORTED_VERSION` while the vendor's own example passes as `v1alpha1`. README line 161 does warn that Warp Factories "use a separate runtime schema version", but the effect is that no published tool accepts a tree written to the published spec.

## Checkpoint

```bash
cd ~/ofs-lab && python3 validate.py .
```

```text
PASS - file schemas and cross-file invariants both hold
```

A broken tree instead prints `FAIL - n problem(s)` with one line per fault, and exits 1 — provenance is the `schema pass` section listing every file it actually read, so a silent skip is visible.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `FF_UNSUPPORTED_VERSION: unsupported schemaVersion "0.2.0"` | Warp's endpoint only parses `v1alpha1` | Validate against `schemas/` locally; treat the endpoint as unavailable for spec-conformant trees |
| `'autoApprove' does not match any of the regexes: '^x-'` | `additionalProperties: false` on every core object | Prefix platform-specific keys with `x-` (verified: `x-autoApprove` passes) |
| `blueprint/stages/spec: {...} is not valid under any of the given schemas` | Leaf stage with no `prompt`; the stage union collapses and the message names the whole object | Add `prompt:` (inline string or `file:`), then re-run |
| `expected exactly one foreman, found none` | `workerRole` omitted defaults to `custom` | Set `workerRole: foreman` on one worker |
| Dead stage edge validates happily | JSON Schema cannot see stage names; §5.3 is prose, not a check | Add graph checks to your validator (target existence, `end` reachability) |
| `no dist/2020` / 2020-12 keywords ignored | `ajv` 6 in an old `node_modules` has no 2020-12 build | Use `ajv@8` or Python `jsonschema >= 4.18` |

## Limits

- No runtime. Nothing in this ecosystem executes a factory you can download. `warp/core@^1` blueprints and hosted workers resolve only inside Warp Factories.
- The published schemas check single files. Every rule that makes the format a system — stage reachability, containment acyclicity, foreman uniqueness, `requiredRepos` matching, benchmark task/suite parity — is prose you must implement.
- The only official validator is a SaaS endpoint that rejects the spec's own version, so conformance cannot be checked offline or in CI without your own checker.
- Inheritance is a two-chain algebra with distinct meanings for omitted, `null`, and empty list on each field. Correct to read, expensive to implement, and it buys nothing at solo scale.
- Scorers and benchmarks are declarations, not measurements: no reference implementation, no published results, no cost model.
- MIT covers the text and schemas. The value-dense parts — hosted components, runners, the validation endpoint — are Warp's product.

## Where we'd use it

Adopt the evaluation vocabulary, refuse the tree.

| Their concept | Our equivalent today | Use it? |
|---|---|---|
| `benchmarks/<suite>/tasks/*.yaml` with `startingRepoRefs` pinned to a 40-char SHA | ad-hoc re-runs of jobline flows | Yes — pin the baseline commit in every spec-loop trial so two runs are comparable |
| `successCriteria` prose on each task | our "done definition" in the spec | Yes — put it in the task record, not the prompt |
| Scorer as data: `labels` with scores, `passingScore`, `samplingRate` | `check-byte.mjs` plus a review by ollama `gpt-oss:20b` | Yes, as a complement — mechanical checks stay the gate, the judge scores the thing no regex can: does this tutorial teach |
| Gate requiring declared `outputs` | kanban `kanban_request_review` / HITL | Yes, cheap — record what answer satisfies the gate |
| `spawnableBy` allowlist | any profile may create children | Yes, as a 20-line policy on `kanban_create` |
| `blueprint` with natural-language edges | deterministic kanban dependencies | No — our audit trail is the point; NL routing trades it for nothing |
| `imports/`, bundles, semver selectors, `@alias` materialization | one skills directory per profile | No — 40 lines of spec to solve a problem we do not have |
| `runners/`, `platform`, `instanceShape`, `dockerImage` | Mac mini + Vercel + one VPS per client | No for GGT — see below |
| `webhooks` authMode/token/signature | working JobLine webhook receivers | No |

For the GGT deployment portal the governance layer does not map. Their runner is an ephemeral agent sandbox; GGT provisions one long-lived VPS per client with DNS, TLS, backups, upgrades and a billing relationship. The spec has no concept of a resource with a lifetime, so there is nothing to reuse for provisioning. Two ideas are worth lifting into a `clients/<name>.yaml` of our own: secrets by name only with values runtime-managed, and an egress allowlist declared in a file rather than a firewall history — noting that its `networkPolicy` holds bare hostnames with no ports or CIDRs, so we would extend it, and at that point it is our format.

## Verdict

Watch. The spec is the clearest written statement of the problem I have read, and three of its records — pinned-SHA benchmark tasks, `successCriteria`, scored labels with a threshold — are worth taking this month. The rest is ceremony for a team of forty, and there is no runnable anything: the schemas cannot check the graph, and the vendor's validator rejects the version the spec mandates.

This week: add `baseline_sha` and `success_criteria` fields to the spec-loop task record, and make the critic return `{label, score}` against a declared `passing_score` instead of prose.

## Evidence

- `git clone --depth 1 https://github.com/warpdotdev/open-factory-spec.git /tmp/ofs` → 28 files, no CLI, no `package.json`
- `git clone --depth 1 https://github.com/warpdotdev/warp-factory-examples.git /tmp/wfe` → 26 example factories, 4 scripts
- Read in full: `SPEC.md` (275 lines), `README.md` (176), `docs/factory.md`, `docs/scorers.md`, `docs/runners.md`, `docs/benchmarks.md`, `schemas/worker.schema.json`; dumped `$defs` for `blueprintStage`, `blueprintGate`, `networkPolicy`, `cloudProviders`
- Python `3.13.12`, `jsonschema 4.26.0`, `PyYAML 6.0.3` on macOS 26.7.3 (Mac mini)
- `python3 validate.py .` in `~/Downloads/projects/learning-lab/ofs-lab` → `PASS - file schemas and cross-file invariants both hold`
- `python3 validate.py /tmp/ofs-broken` → `FAIL - 2 problem(s)`: unknown key + no foreman
- `python3 validate.py /tmp/ofs-graph` (dead stage edge) → `PASS` — the gap this note is about
- `python3 /tmp/wfe/scripts/validate_factory_files.py ~/ofs-lab` → `FF_UNSUPPORTED_VERSION` for `0.2.0`; same script on `examples/core-blueprint-minimal` → valid as `v1alpha1`
- Every command above re-run cold against a clean `~/ofs-lab` after writing this note: Step 3 state (foreman only) `exit=0 PASS`, full tree `exit=0 PASS`, `/tmp/ofs-broken` `exit=1`, `/tmp/ofs-graph` `exit=0`, vendor validator `exit=1` on ours and `exit=0` on the example
- `grep -h "schemaVersion" /tmp/wfe/examples/*/factory.yaml | sort | uniq -c` → `26 schemaVersion: v1alpha1`
- **NOT RUN: any factory execution.** No runtime exists to download; the spec defines files, not an executor, so no worker, stage, gate, scorer or benchmark was ever executed. Everything above is validation of declarations.
- **NOT RUN: the ajv route.** The `ajv` in a local `node_modules` is 6.14.0 with no 2020-12 build; I validated with Python `jsonschema` instead and did not install `ajv@8`.
- **NOT RUN: automations, scorers, webhooks, imports schemas against live files** — the validator handles those paths, but the lab tree contains none, so only `factory.yaml` and two `worker.md` files were exercised.
- Working tree kept at `~/Downloads/projects/learning-lab/ofs-lab` (`factory.yaml`, `stages/{triage,spec}.md`, `workers/{foreman,spec-critic}/worker.md`, `validate.py`, `schemas/`).
