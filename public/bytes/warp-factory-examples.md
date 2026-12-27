---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: Warp factory examples — 26 copyable factory definitions, and the schema they do not validate against
url: https://github.com/warpdotdev/warp-factory-examples
type: repo
tags: [agents, factories, sdlc, json-schema, warp, kanban, orchestration]
status: tried
verdict: watch
date: 2026-12-25
hands_on: true
time_to_complete: "~20 min to a validated example and a proven schema mismatch"
cost: "free"
os: "macOS · Linux"
licence: "MIT"
---

## At a glance

Twenty-six complete, copyable factory definitions — a `factory.yaml` plus the workers, runners,
triggers, skills, scorers and webhooks it references — published by Warp as starting points for their
Factories product. The most important thing: every example is stamped `schemaVersion: v1alpha1`, a Warp
dialect that the Open Factory Spec's own JSON Schemas reject, so read these as a design vocabulary for
declarative agent pipelines, not as portable configuration.

| | |
|---|---|
| Time to complete | ~20 min to a validated example plus a proven schema mismatch |
| Cost | free, MIT |
| Runs on | macOS or Linux; nothing executes locally — validation is a POST to Warp's server |
| Needs admin rights | no |
| Version tested | `warp-factory-examples` @ `3701a87`, `open-factory-spec` @ `131a6e0` |
| Network needed | yes, for the validator (`app.warp.dev`) and the 0.1 schema download |

## What it is

A repository of 26 directories under `examples/`, each a complete factory root: YAML and Markdown files
whose identity comes from their path (`workers/<name>/worker.md`, `runners/<name>.yaml`,
`automations/<name>/automation.md`). Between them they cover one-worker review bots, multi-stage
issue-to-PR workflows, a 20-stage 9-worker governance factory, and every intake channel Warp supports
(GitHub, Linear, Jira, Slack, webhooks).

## Why it exists

A factory definition is a lot of small files, and an empty repository gives you no clue what "correct"
looks like. Warp shipped a catalogue so a team can copy a working shape and edit three placeholders
instead of designing a stage graph from a spec document.

`CONTRIBUTING.md` states the editorial rules: one concept per example, `acme/*` placeholder repositories,
and prompts kept short and pedagogical ("teach the shape of a good stage prompt ... rather than shipping
a production prompt library"). The audience is a platform team adopting Factories, not a reader learning
YAML.

## Before you start

| Need | Why | Install | Prove it |
|---|---|---|---|
| `git` | clone both repos | `xcode-select --install` (macOS) / `apt install git` | `git --version` |
| Python 3.10+ | runs the repo's validator and mine | preinstalled on macOS; `brew install python@3.13` | `python3 --version` |
| PyYAML | parse `factory.yaml` in my schema check | `python3 -m pip install --user PyYAML` | `python3 -m pip show PyYAML \| grep Version` |
| jsonschema 4.x | validate against the spec schemas | `python3 -m pip install --user "jsonschema>=4.18"` | `python3 -m pip show jsonschema \| grep Version` |

Versions I ran: Python `3.13.12`, PyYAML `6.0.3`, jsonschema `4.26.0`, Node `v22.23.2`, macOS `26.7.3`.
The repo's `scripts/validate_factory_files.py` needs no dependencies — standard library only.

## Step 1 — Clone both repositories

You need two: the examples, and `open-factory-spec` for the JSON Schemas you will validate against.

```bash
mkdir -p ~/warp-factory-lab && cd ~/warp-factory-lab
git clone --depth 1 https://github.com/warpdotdev/warp-factory-examples.git
git clone --depth 1 https://github.com/warpdotdev/open-factory-spec.git
```

What you should see:

```text
Cloning into 'warp-factory-examples'...
Cloning into 'open-factory-spec'...
```

**Worked if:** `ls warp-factory-examples/examples | wc -l` prints `26`.

## Step 2 — Catalogue what you actually got

Each example declares its own reasoning in its README, and the file count tells you the cost of adopting
it. One loop gives you both sides.

```bash
cd warp-factory-examples
for d in examples/*/; do
  n=$(find "$d" -type f | wc -l | tr -d ' ')
  w=$(find "$d/workers" -name 'worker.md' 2>/dev/null | wc -l | tr -d ' ')
  printf "%-38s files=%-3s workers=%s\n" "$(basename $d)" "$n" "$w"
done
```

What you should see (trimmed to the rows that matter):

```text
blueprint-human-gate                   files=3   workers=1
blueprint-linear                       files=3   workers=1
blueprint-revision-loop                files=3   workers=1
core-blueprint-minimal                 files=5   workers=0
core-blueprint-params                  files=7   workers=2
embedded-core-blueprint                files=8   workers=3
sdlc-issue-to-pr                       files=20  workers=6
poteto-factory                         files=45  workers=9
```

**Worked if:** `core-blueprint-minimal` reports `workers=0` — the claim that it ships with no local
`workers/` directory is true.

The full catalogue, read from every `factory.yaml` and README:

| Example | Files | What it does |
|---|---|---|
| `core-blueprint-minimal` | 5 | Extends `warp/core@^1`, zero local workers, one GitHub `issue_labeled` trigger |
| `core-blueprint-params` | 7 | Same, plus stage `params` and foreman/task-worker overlays carrying policy |
| `embedded-core-blueprint` | 8 | Wraps `warp/core@^1` inside a custom `engineering` stage with `staffing`, `params`, `gateOverrides` |
| `custom-blueprint-shared-workers` | 7 | Inline `investigate → deliver` graph reusing hosted `warp/core/*` workers |
| `warp-default-blueprint` | 28 | Warp's default multi-stage workflow across GitHub, Linear and Slack, with scorers |
| `single-repo-quickstart` | 6 | No blueprint: a foreman routes labelled issues to an implementer that opens a PR |
| `sdlc-issue-to-pr` | 20 | Triage → optional spec → implement → review, from Slack/Linear/GitHub, with a macOS build worker |
| `product-change-implementation` | 10 | Issue becomes a human-editable spec in a draft PR, waits for approval, then implements |
| `slack-to-pr` | 6 | Slack channel intake, replies in the same thread |
| `linear-to-pr` | 6 | Linear agent-session intake, PR attached back to the issue |
| `jira-to-pr` | 6 | Jira Cloud agent-session intake |
| `github-assigned-issue` | 5 | GitHub assignment intake instead of a readiness label, zero local workers |
| `blueprint-linear` | 3 | Two-stage graph: `extract` → `handoff`, unconditional |
| `blueprint-revision-loop` | 3 | Conditional entry plus a same-worker self-check loop |
| `blueprint-human-gate` | 3 | Pauses at a human `audience-choice` gate before writing |
| `poteto-factory` | 45 | 9 workers, 3 scopes, 20 stages, 6 scorers, full governance demo |
| `code-review-only` | 5 | One worker reviews new PRs, posts advisory findings |
| `ui-verification` | 6 | Runs your app in a browser, posts screenshots and recordings on the PR |
| `common-automations` | 8 | One worker: CI triage, weekly dependency audit, docs drift, Slack reactions |
| `cve-remediation` | 13 | CVE triage from four intake paths, draft PR, human gate for breaking fixes |
| `pqc-migration` | 13 | Crypto inventory, phased post-quantum migration plan, one gated change |
| `monorepo-product` | 8 | Scoped to one product directory, tests affected dependents, owner review |
| `related-services` | 7 | Additive contract change across provider and consumer, provider-first merge |
| `multi-harness` | 9 | Foreman on Warp Agent, implement on Claude Code, review on Codex, via managed secrets |
| `self-hosted-worker` | 5 | Hosted core workers executing on your own compute (`workerHost`) |
| `github-skill` | 6 | Versions a shared GitHub skill in the factory repo and reviews its updates |

**Worked if:** you can name the smallest useful example. Three files is the floor
(`blueprint-human-gate`, `blueprint-linear`, `blueprint-revision-loop`) but they all run on one foreman
with no repository. For real work, `core-blueprint-minimal` at 5 files is the smallest thing worth
copying, and `blueprint-human-gate` is the smallest thing worth reading to understand the stage syntax.

## Step 3 — Validate an example the way Warp does

The repository ships a validator, and it is unusual: it contains no schema and never parses YAML. It
posts the raw bytes of every resource file to Warp's own parser, because a bundled copy of the format
goes stale and stale validation produces confident wrong diagnostics.

```bash
python3 scripts/validate_factory_files.py examples/core-blueprint-minimal
```

What you should see:

```text
/…/warp-factory-examples/examples/core-blueprint-minimal: factory files are valid.
Validated with the warp-server parser for v1alpha1; state-dependent apply checks were not run.
```

**Worked if:** exit code is `0`. The second line is not decoration — model IDs, secret names, runner
availability and integration availability are resolved on apply, not here.

## Step 4 — Validate the same file against the Open Factory Spec 0.1 schemas

The README says the two formats are "not directly interchangeable". Do not take that on trust; prove it.
The 0.1 schemas only exist at a historical commit, so pin it. The spec itself — now `0.2.0`, and why no
published tool implements it — is covered in `public/bytes/open-factory-spec.md`; this step uses `0.1`
because that is the version the examples README names by name.

```bash
cd ~/warp-factory-lab
mkdir -p ofs-0.1/schemas
for f in factory common worker automation runner scorer webhook; do
  curl -sf -o ofs-0.1/schemas/$f.schema.json \
    "https://raw.githubusercontent.com/warpdotdev/open-factory-spec/a2e08ab586c0c962b19a74cec89781c8bd6f88fa/schemas/$f.schema.json"
done
head -3 ofs-0.1/schemas/factory.schema.json
```

What you should see:

```text
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "factory.yaml (0.1)",
```

**Worked if:** the title says `(0.1)` and seven `*.schema.json` files exist. Note the spec's `main`
branch is now `0.2.0`, so a naive clone of `schemas/` gives you the wrong version.

Save this checker, which resolves the schema's relative `$ref`s to `common.schema.json`:

```python
import json, sys
from pathlib import Path
import yaml
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

schema_dir, schema_file, doc, mode = (Path(sys.argv[1]).resolve(), sys.argv[2],
                                      Path(sys.argv[3]).resolve(), sys.argv[4])
registry = Registry().with_resources(
    (p.name, Resource(contents=json.loads(p.read_text()), specification=DRAFT202012))
    for p in sorted(schema_dir.glob("*.schema.json"))
)
schema = json.loads((schema_dir / schema_file).read_text())
text = doc.read_text()
if mode == "frontmatter":
    text = text[3:text.index("\n---", 3)]   # workers/automations/scorers keep config in frontmatter

errors = sorted(Draft202012Validator(schema, registry=registry).iter_errors(yaml.safe_load(text)),
                key=lambda e: list(e.absolute_path))
print(f"schema : {schema['title']}")
print(f"file   : {sys.argv[3]}")
print(f"result : {'VALID' if not errors else str(len(errors)) + ' ERROR(S)'}")
for err in errors:
    loc = "/".join(str(p) for p in err.absolute_path) or "(root)"
    print(f"  - {loc}: {err.message}")
sys.exit(0 if not errors else 1)
```

Run it against the example you validated in Step 3:

```bash
python3 check_schema.py ofs-0.1/schemas factory.schema.json \
  warp-factory-examples/examples/core-blueprint-minimal/factory.yaml whole
```

What you should see:

```text
schema : factory.yaml (0.1)
file   : warp-factory-examples/examples/core-blueprint-minimal/factory.yaml
result : 6 ERROR(S)
  - (root): 'alias' does not match any of the regexes: '^x-'
  - blueprint: 'worker' is a required property
  - blueprint: 'start' is a required property
  - blueprint: 'stages' is a required property
  - blueprint: 'extends' does not match any of the regexes: '^x-'
  - schemaVersion: '0.1' was expected
```

**Worked if:** `6 ERROR(S)` and exit code `1`. The same tree that Warp's parser called valid is invalid
under the portable spec — with the same bytes, in the same minute.

The errors are not one bug repeated. Run the checker three more ways to see the layers:

```bash
python3 check_schema.py ofs-0.1/schemas factory.schema.json \
  warp-factory-examples/examples/blueprint-human-gate/factory.yaml whole
python3 check_schema.py ofs-0.1/schemas worker.schema.json \
  warp-factory-examples/examples/multi-harness/workers/implementer/worker.md frontmatter
python3 check_schema.py ofs-0.1/schemas runner.schema.json \
  warp-factory-examples/examples/core-blueprint-minimal/runners/linux-standard.yaml whole
```

What you should see:

```text
result : 1 ERROR(S)
  - schemaVersion: '0.1' was expected

result : 2 ERROR(S)
  - (root): 'extends' does not match any of the regexes: '^x-'
  - harness/auth/source: 'managedSecret' is not one of ['secret', 'environment']

result : VALID
```

**Worked if:** the inline-blueprint example fails on the version stamp *alone*, the overlay worker fails
on Warp-only keys, and the runner file validates clean. The stage-graph syntax is portable; the dialect's
naming, overlays and secret vocabulary are not.

| Layer | Example | Rule in `0.1` | What `v1alpha1` does |
|---|---|---|---|
| Version stamp | every `factory.yaml` | `schemaVersion` const `"0.1"` | `v1alpha1` |
| Enum case | `workers/*/worker.md` | `workerRole` ∈ `foreman, triage, spec, implement, review, verify, custom` | `FOREMAN`, `IMPLEMENT`, `REVIEW`, `TRIAGE` |
| Top-level key | most `factory.yaml` | `additionalProperties: false` | adds `alias`, `credentialStrategy`, `github` |
| Blueprint shape | `warp/core@^1` examples | `blueprint` requires `worker`, `start`, `stages` | adds `extends`, `workers`, `staffing`, `params`, `gateOverrides` |
| Worker overlay | `core-blueprint-params` | no such fields | `extends`, `params` |
| Secret source | `multi-harness` | `auth.source` ∈ `secret, environment` | `managedSecret`, `workerEnvironment` |
| Runner / automation | `runners/*.yaml`, `automations/*` | compatible | identical — both validate |

## Step 5 — Watch the reverse direction fail too

Incompatibility that only runs one way would still leave a shortcut: rewrite the stamp. Close it. Take the
valid `v1alpha1` tree and declare `0.1` instead.

```bash
cp -R warp-factory-examples/examples/core-blueprint-minimal broken-probe/declared-01
```

Edit `broken-probe/declared-01/factory.yaml` so the first line reads `schemaVersion: "0.1"`, then:

```bash
cd warp-factory-examples
python3 scripts/validate_factory_files.py ../broken-probe/declared-01
```

What you should see:

```text
1 problem(s) in /…/broken-probe/declared-01:
  factory.yaml:1: FF_UNSUPPORTED_VERSION: unsupported schemaVersion "0.1"
Validated with the warp-server parser for 0.1; state-dependent apply checks were not run.
```

**Worked if:** exit code `1` with `FF_UNSUPPORTED_VERSION`. Warp's server will not read an Open Factory
Spec document, and the Open Factory Spec's schemas will not read a `v1alpha1` document. There is no
shared subset to migrate through.

## Step 6 — Break a copy on purpose and read the diagnostic

The useful part of a validator is the message it gives when you are wrong. Add an unknown key to a copy
and see whether it locates the fault.

```bash
cd ~/warp-factory-lab
cp -R warp-factory-examples/examples/core-blueprint-minimal broken-probe/broken
# add the line "  bogusKey: nope" under blueprint: in broken-probe/broken/factory.yaml
cd warp-factory-examples
python3 scripts/validate_factory_files.py ../broken-probe/broken
```

What you should see:

```text
1 problem(s) in /…/broken-probe/broken:
  factory.yaml:15: FF_UNKNOWN_FIELD: unknown field "bogusKey"
Validated with the warp-server parser for v1alpha1; state-dependent apply checks were not run.
```

**Worked if:** the message carries a file, a line number and a diagnostic code. That is a copyable
standard for any schema check you write yourself.

## Checkpoint

One command proves the catalogue and the repository's own tooling are intact:

```bash
cd ~/warp-factory-lab/warp-factory-examples
ok=0; bad=0
for ex in examples/*/; do
  if python3 scripts/validate_factory_files.py "$ex" >/dev/null 2>&1; then ok=$((ok+1)); else bad=$((bad+1)); echo "FAIL $ex"; fi
done
echo "valid=$ok invalid=$bad"
python3 scripts/check_conventions.py
```

What you should see:

```text
valid=26 invalid=0
Conventions OK: structure, example links, and terminology.
```

A broken run looks different in a specific way: `valid=0 invalid=26` with `This tree was NOT
validated: the server could not be reached` on every line. That is a network failure, not a format
failure — exit code `2` means "not checked", which the repo's CI treats as a failure rather than a pass.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `6 ERROR(S)` including `schemaVersion: '0.1' was expected` | you validated a `v1alpha1` tree against the Open Factory Spec | expected — the two formats are not interchangeable; validate `v1alpha1` with `scripts/validate_factory_files.py` |
| `FF_UNSUPPORTED_VERSION: unsupported schemaVersion "0.1"` | you handed Warp's server a spec-`0.1` document | rewrite the tree in `v1alpha1`; there is no converter |
| `'FOREMAN' is not one of ['foreman', ...]` | enum case differs between dialects | lowercase the role for spec validation; Warp requires the uppercase form |
| `This tree was NOT validated: the server could not be reached` | no network, proxy or DNS block to `app.warp.dev` | rerun with connectivity; exit `2` is never a pass |
| `WARP_API_KEY was rejected with HTTP 403; retrying without it` | stale key forwarded from an environment | harmless — the endpoint needs no credential and retries unauthenticated |
| `the tree has no resource files to submit` | you pointed the validator at a directory without `factory.yaml` | pass the example directory, not its parent |
| `N ERROR(S)` for a tree you edited | you added a key the format does not have | read the diagnostic's line number; unknown keys are rejected, not ignored |
| `curl` to `app.warp.dev` blocked by a local security policy | lookalike-TLD heuristic on `.dev` | skip the drift check; the Python validator reaches the same host |

## Limits

- Nothing here executes without a Warp account. Every example targets hosted runners, hosted
  `warp/core@^1` workers and Warp-managed secrets; the repository is a configuration catalogue, not a
  runtime.
- Validation is a network call to Warp's server. It checks the parser and state-independent rules only —
  a tree that passes can still fail to apply because a model ID, secret name or runner does not exist.
- The format is pinned to `v1alpha1` while the public spec it derives from moves independently
  (`0.2.0` at the time of writing). Two version numbers, two key vocabularies, no converter. The examples
  repo guards this with a CI job that fails when Warp's served schema version drifts from
  `PINNED_SCHEMA_VERSION`.
- The examples demonstrate shapes, not production prompts. `CONTRIBUTING.md` says so directly; the
  prompts are deliberately short.
- `poteto-factory` is a demo artefact dressed as a factory: 20 stages whose outputs include "one poteto".
  Read it for nesting, not for workload design.
- Documentation beyond the repository is Warp's own product documentation and moves with the product.
- Licence is MIT for both repos, so copying the files is unencumbered. Copying them yields a definition
  only Warp's runtime can run.

## Where we'd use it

Honest answer to the question asked: copying any of these examples would not help ship the ggt-fleet
deployment portal. It is a different product. These factories automate *changes to a git repository* —
intake an issue, open a PR, wait for review — while ggt-fleet provisions and deploys live sites, where the
unit of work is a deployment with an approval, not a diff with a reviewer.

Four things transfer as vocabulary, and they are worth stealing this week:

| Their mechanism | What we do today with kanban + profiles | What we would gain |
|---|---|---|
| Stage `params` (`visual_verification`, `verification_instructions`) declared per stage in `factory.yaml` | per-card `body` prose; nothing is a typed knob | a fixed set of per-stage switches we can set without rewriting card bodies |
| `merge_policy: human_only`, `autonomy: relay_decisions`, `pr_approval_policy` | `kanban_block` / `kanban_request_review`, decided per run by the worker | policy declared up front, so an approval gate cannot be skipped by an eager worker |
| `scorers/<name>/scorer.md` with labelled scores, `passingScore`, `samplingRate` | ad-hoc review comments; no sampling, no thresholds | a scored rubric per stage that a deployment gate can refuse on a number |
| Skill scoping: `skills/` factory-wide, `workers/<n>/skills/` worker-only, worker wins on a name clash | skills attached per profile, plus `skills=[...]` per card | an explicit per-worker allowlist so a specialist playbook never leaks into the wrong agent |

For JobLine, the nearest fit is the intake half: `product-change-implementation` is the same shape as a
lead arriving and needing a human-approved spec before anything is built, and its "label never approves
implementation" rule is the behaviour we want on a quote. For the academy build pipeline, `blueprint-human-gate`
is a three-file worked example of a pause that cannot be talked past.

## Verdict

**Watch.** The design vocabulary is the best free documentation of a declarative agent pipeline I have
read, but nothing here runs outside Warp's runtime, and the format it is written in is rejected by the
public spec's own schemas in both directions.

The single action for this week: add two fields to our card template — a stage `params` block and a
`passingScore`-style verdict — and use the ggt-fleet deployment approval as the first card that must
satisfy them.

## Evidence

Commands run in order on 2026-12-25, macOS `26.7.3`, Python `3.13.12`, jsonschema `4.26.0`,
PyYAML `6.0.3`, bash on zsh-free POSIX:

- `git clone --depth 1 https://github.com/warpdotdev/warp-factory-examples.git` → commit `3701a87269baa29a93b39f7e185ef1d8c59cc0ea` (2026-12-22, "Adopt Warp-hosted Factory Components (warp/core@^1) across examples (#49)")
- `git clone --depth 1 https://github.com/warpdotdev/open-factory-spec.git` → commit `131a6e04ef01c287967a0470a55a9cf48b05b907`; `SPEC.md` reads "Open Factory Spec (v0.2.0)"
- `python3 scripts/validate_factory_files.py examples/core-blueprint-minimal` → `factory files are valid. / Validated with the warp-server parser for v1alpha1` (exit 0)
- Same command over all 26 examples → `valid=26 invalid=0`
- `python3 scripts/check_conventions.py` → `Conventions OK: structure, example links, and terminology.` (exit 0)
- `python3 scripts/test_check_conventions.py` → `Ran 23 tests ... OK`; `python3 scripts/test_validate_factory_files.py` → `Ran 9 tests ... OK`
- `curl` of the seven `0.1` schemas from commit `a2e08ab586c0c962b19a74cec89781c8bd6f88fa` → factory, common, worker, automation, runner, scorer, webhook downloaded; `skill` and `settings` are 404 at that commit
- `python3 check_schema.py ofs-0.1/schemas factory.schema.json …/core-blueprint-minimal/factory.yaml whole` → `6 ERROR(S)` (exit 1)
- `python3 check_schema.py ofs-0.1/schemas factory.schema.json …/blueprint-human-gate/factory.yaml whole` → `1 ERROR(S)` (schemaVersion only)
- `python3 check_schema.py ofs-0.1/schemas worker.schema.json …/multi-harness/workers/implementer/worker.md frontmatter` → `2 ERROR(S)` incl. `'managedSecret' is not one of ['secret', 'environment']`
- `python3 check_schema.py ofs-0.1/schemas runner.schema.json …/core-blueprint-minimal/runners/linux-standard.yaml whole` → `VALID` (exit 0)
- Same factory against the current `0.2.0` schemas → `2 ERROR(S)` (`alias` unknown, `schemaVersion: '0.2.0' was expected`)
- `python3 scripts/validate_factory_files.py ../broken-probe/declared-01` → `factory.yaml:1: FF_UNSUPPORTED_VERSION: unsupported schemaVersion "0.1"` (exit 1)
- `python3 scripts/validate_factory_files.py ../broken-probe/broken` → `factory.yaml:15: FF_UNKNOWN_FIELD: unknown field "bogusKey"` (exit 1)
- Files read in full: `README.md`, `CONTRIBUTING.md`, `scripts/validate_factory_files.py`, `scripts/check_conventions.py`, `.github/workflows/validate.yml`, and the `factory.yaml` plus every referenced file for `core-blueprint-minimal`, `core-blueprint-params`, `embedded-core-blueprint`, `multi-harness`, `self-hosted-worker`, `blueprint-human-gate`, `blueprint-linear`, `github-skill`, `code-review-only`, `slack-to-pr`, `product-change-implementation` (trigger), `sdlc-issue-to-pr` (workers, scorers, runners triage), `poteto-factory` (first 80 of 226 lines of `factory.yaml`)

Not run, and why:

- **`https://app.warp.dev/api/v1/factory-files/schemas`** (the CI drift check's endpoint): the shell call was blocked by a local security policy that flags the `.dev` TLD, and this session has no human to approve it. I did not route around the block. Reachability of the same host is nevertheless proven — `validate_factory_files.py` posted to `/api/v1/factory-files/validate` and got real diagnostics back.
- **Applying a factory in Warp** (`warp/cli` or the dashboard): needs a Warp account, a GitHub installation and hosted runners. Every claim about apply-time resolution is quoted from the validator's own docstrings and output, not observed.
- **`npm install ajv`** for a JavaScript validator path: blocked by the same policy (OSV advisory on the package), so the schema checks use Python `jsonschema` instead.
- **The sibling `open-factory-spec` byte**: it did not exist when I started, so the spec's version and
  normative rules above are read from `SPEC.md` at commit `131a6e0`. It landed at 18:51 the same day;
  `head -20 public/bytes/open-factory-spec.md` shows it reports spec `0.2.0`, `verdict: watch`, and the
  reverse-direction result `FF_UNSUPPORTED_VERSION: unsupported schemaVersion "0.2.0"` — consistent with
  my `0.1` run in Step 5, and I have cited it rather than re-deriving its theory.
