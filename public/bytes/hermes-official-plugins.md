---
published: true
published_at: 2026-12-27
published_url: https://linkvault-five-alpha.vercel.app
title: Hermes official plugins repo — what it gives us, and what its own CLI refuses
url: https://github.com/NousResearch/hermes-official-plugins
type: repo
tags: [hermes, plugins, catalog, supply-chain, pinned-refs]
status: tried
verdict: watch
date: 2026-12-26
hands_on: true
time_to_complete: "~45 min"
cost: "free"
os: "any (needs git)"
licence: "MIT"
---

## At a glance

One MIT repo holding every first-party Hermes plugin (28 plugin directories: Home Assistant, Spotify,
Langfuse, Memory Wiki, Advanced Delegation, Security, snyk, blender, and the platform ports), each
installed by a pinned commit. The important thing: the pin model is sound, but on the Hermes build
in front of me (v0.20.4) the advertised catalog workflow does not resolve names, and the built-in
scanner blocks at least one official plugin at its own reviewed pin.

| | |
|---|---|
| Time to complete | ~45 min (install itself is 4 s) |
| Cost | free, MIT |
| Runs on | any OS with git; two plugins are Linux-only |
| Needs admin rights | no |
| Version tested | Hermes v0.20.4, repo at `29d4315d151fed9cd4c8c4e196f3dc5007ad4167` |
| Plugins in the repo | 28 plugin directories, plus `assets/` |

## What it is

A monorepo of Hermes plugins, one self-contained directory each, with a `plugin.yaml` manifest,
`__init__.py` exposing `register(ctx)`, its own test suite, and optional dashboard or Desktop assets.
The catalog entry that points at it is a separate YAML file in `hermes-agent/plugin-catalog/`, and
that YAML file is the pin.

The pin model, read from the real catalog file and the installer source:

| Field in `plugin-catalog/<name>.yaml` | What it does |
|---|---|
| `repo` + `subdir` | Which repo and which directory inside it |
| `sha` | 40-char commit. This is the reviewed artefact; there is no tag or branch option |
| `tier` | `official` (Nous, this repo) or `community` (vendor or author repo) |
| `requires_hermes` | Minimum core version, e.g. `>=0.21.5` |
| `capabilities` | Declared tools, hooks, env vars — this feeds the consent screen |

An update does not move on its own. Releasing means merging to `main`, then a PR that bumps `sha:`
in the catalog YAML; a machine only moves when someone runs an install or update against that new
pin. A pinned install refuses `hermes plugins update` outright and prints the `--force --ref <sha>`
command you must run instead.

## Why it exists

The Hermes core keeps the agent loop, memory, skills, gateway and tool runtime. Anything tied to one
vendor or one hobby ships as a plugin, so the core install stays small and a vendor fix does not wait
for a Hermes release. The audience is anyone wiring Hermes to a third-party service: Home Assistant,
Spotify, Langfuse, Snyk, Blender, Tencent WeChat, QQ, Feishu.

## Before you start

| Prerequisite | Install | Prove it |
|---|---|---|
| Hermes Agent | `curl -fsSL https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh \| bash` | `hermes version` → `Hermes Agent v0.20.4 (2026.8.18)` |
| git | ships with the macOS command line tools | `git --version` → `git version 2.50.1 (Apple Git-155)` |
| python3 (for the plugin test suites) | system python is fine | `python3 -V` → `Python 3.13.12` |
| pytest | `python3 -m pip install --user pytest` | `python3 -m pytest --version` → `pytest 9.0.2` |

Core version matters more than any other prerequisite here. Every plugin in this repo declares
`requires_hermes` between `>=0.21` and `>=0.23.5`, and v0.20.4 does not enforce that field at install
time — it installs anyway and fails later. Check first:

```bash
hermes version
```

What you should see:

```text
Hermes Agent v0.20.4 (2026.8.18) · upstream a482b7af · local 4349cbbb (+1 carried commit)
Install directory: /Users/rajatjarvis/.hermes/hermes-agent
Update available: 72090 commits behind — run 'hermes update'
```

**Worked if:** you know your core version before installing anything, because several of the steps
below behave differently on 0.21+.

## Step 1 — Read the catalog entry, not the README

The catalog YAML is the contract: repo, exact commit, subdir, minimum core, declared capabilities.
Fetch it before any CLI call, because the README table describes intent and the YAML describes what
you will actually get.

```bash
curl -sS https://raw.githubusercontent.com/NousResearch/hermes-agent/main/plugin-catalog/homeassistant.yaml | head -30
```

What you should see:

```text
name: homeassistant
repo: https://github.com/NousResearch/hermes-official-plugins
sha: 29d4315d151fed9cd4c8c4e196f3dc5007ad4167
subdir: homeassistant
description: 'Home Assistant gateway platform (state-change events in, persistent notifications and cron notify
  delivery out) plus the homeassistant toolset (ha_list_entities, ha_get_state, ha_list_services, ha_call_service).
  Formerly built into Hermes core; existing users are migrated automatically.'
maintainer: NousResearch
tier: official
category: platform
requires_hermes: ">=0.21.5"
version: "2.0.6"
capabilities:
  provides_tools:
    - ha_list_entities
    - ha_get_state
    - ha_list_services
    - ha_call_service
  requires_env:
    - HASS_TOKEN
```

**Worked if:** you have a 40-char `sha:` and a `requires_hermes:` value in front of you. If the YAML
404s, the plugin name in the catalog is wrong and no CLI command will save you.

## Step 2 — Prove what the local CLI can actually see

`hermes plugins search` reads a remote JSON index, falls back to a 24-hour cache, then to a bundled
5-entry seed. Ask it for machine-readable output so the source is visible in the answer.

```bash
hermes plugins search telegram --refresh --json
```

What you should see:

```json
{
  "source": "seed",
  "query": "telegram",
  "results": [
    {
      "name": "hermes-telegram-business",
      "description": "Observe-with-approval Telegram Business Mode (secretary bot) plugin — every drafted reply requires owner approval before it reaches the customer.",
      "author": "NousResearch",
      "tags": ["telegram", "gateway", "approvals", "messaging"],
      "repo": "NousResearch/hermes-telegram-business",
      "ref": "e905f3bc5eeaa5a9dab9bc5155601b3ebec75757",
      "homepage": "https://github.com/NousResearch/hermes-telegram-business",
      "capabilities": ["platform"],
      "api_version": 1,
      "added_at": "2026-08-12"
    }
  ],
  "note": "Indexed ≠ audited: inclusion in the index is a metadata review only, not a code audit. Review a plugin before enabling it."
}
```

`--refresh` skips the cache, so `"source": "seed"` means the remote index failed, not that the cache
was stale. Confirm why:

```bash
curl -sS -o /dev/null -w "HTTP %{http_code}\n" https://raw.githubusercontent.com/NousResearch/hermes-plugin-index/main/index.json
```

What you should see:

```text
HTTP 404
```

**Worked if:** you see `HTTP 404`, which explains everything else — the default index URL in
`hermes_cli/plugin_index.py` points at a repo that does not exist, so `search` only ever shows the 5
seeded entries, and a bare name cannot be resolved. The real catalog lives at
`hermes-agent/plugin-catalog/` and holds 3335 YAML files.

## Step 3 — Inspect a plugin without installing it

`hermes plugins doctor` accepts a plain directory, so a fresh clone is enough to test a plugin
against your core. This is the cheapest possible failure.

```bash
git clone --depth=1 https://github.com/NousResearch/hermes-official-plugins /tmp/offplugins-measure
hermes plugins doctor /tmp/offplugins-measure/homeassistant
hermes plugins doctor /tmp/offplugins-measure/memory-wiki
```

What you should see:

```text
Plugin Doctor: /private/tmp/offplugins-measure/homeassistant
  ERROR: Plugin registration failed: No module named 'gateway.platforms._shared'
  registrations: 0 tool(s), 0 hook(s)

Plugin Doctor: /private/tmp/offplugins-measure/memory-wiki
  manifest: memory-wiki 1.1.5 (standalone)
  OK: runtime discovery, manifest parsing, import, and registration passed
  registrations: 0 tool(s), 0 hook(s)
```

**Worked if:** Home Assistant fails and Memory Wiki passes. The failure is the version gate doing its
job: the plugin imports `gateway.platforms._shared`, which does not exist in v0.20.4. Running doctor
on the clone costs one clone and tells you not to install it.

Measure the clone while you are there, because the README claims installs fetch only one directory:

```bash
du -sh /tmp/offplugins-measure /tmp/offplugins-measure/.git
```

What you should see:

```text
 36M	/tmp/offplugins-measure
 13M	/tmp/offplugins-measure/.git
```

**Worked if:** you see ~36 MB for a 29-plugin repo. The installer runs `git clone --depth 1` with no
`--filter=blob:none` and no sparse-checkout on this build, so each install downloads the whole tree
and then copies out the one subdirectory.

## Step 4 — Install one plugin at the reviewed pin

Install by explicit `owner/repo/subdir` plus `--ref` at the catalog `sha`. This is the only path that
works when name resolution is broken, and it is the path that gives you a reproducible install.

```bash
hermes plugins install NousResearch/hermes-official-plugins/memory-wiki \
  --ref 29d4315d151fed9cd4c8c4e196f3dc5007ad4167 --no-enable
```

What you should see:

```text
Cloning https://github.com/NousResearch/hermes-official-plugins.git (subdir: memory-wiki)...

 Installed
 Plugin installed: NousResearch/hermes-official-plugins/memory-wiki
 Location: /Users/rajatjarvis/.hermes/profiles/research-scout/plugins/memory-wiki

Plugin installed but not enabled. Run `hermes plugins enable memory-wiki` to activate.
```

**Worked if:** the plugin lands in `<HERMES_HOME>/plugins/memory-wiki` and a record appears in
`plugins/.install-metadata.json` with `"pinned": true` and the exact revision.

```bash
cat ~/.hermes/profiles/research-scout/plugins/.install-metadata.json
```

What you should see:

```json
{
  "memory-wiki": {
    "pinned": true,
    "revision": "29d4315d151fed9cd4c8c4e196f3dc5007ad4167",
    "source": "https://github.com/NousResearch/hermes-official-plugins.git#memory-wiki"
  }
}
```

**Worked if:** the revision matches the catalog `sha:` character for character. That file is the pin.

## Step 5 — Confirm it registers, then test it against your core

Three separate probes: the manifest view, the declared-vs-granted capability view, and the plugin's
own test suite against your installed core.

```bash
hermes plugins info memory-wiki
hermes plugins capabilities memory-wiki
cd ~/.hermes/profiles/research-scout/plugins/memory-wiki && \
  HERMES_AGENT_REPO=$HOME/.hermes/hermes-agent python3 -m pytest -q
```

What you should see:

```text
memory-wiki v1.1.5
Memory Wiki dashboard tab and opt-in native Desktop page: browsable subject
pages and daily logs derived from local session history, plus a read-only
Persistent Memory audit panel (MEMORY.md / USER.md).
Status: not enabled
Source: user
Emits: (none)
Listens: (none)

memory-wiki (user)
  declared: (none)

2 failed, 121 passed, 1 skipped in 2.52s
```

**Worked if:** `info` resolves and the suite runs. The two failures are the core-drift signal, not a
broken install — `test_fingerprint_tracks_every_field_the_extractors_read` dies with
`KeyError: 'transcript_revision'` because v0.20.4's session rows do not carry that field, and
`test_both_frontends_cover_host_platform_sources` fails because the plugin's platform dictionary is
newer than core's `Platform` enum. 121 passing tests on a mismatched core is evidence the plugin is
real and that `requires_hermes` is not decoration.

## Step 6 — Enable with no extra powers, then take it back out

Enabling a user plugin grants it a place in the process. The enable command has a tool-override
switch; refuse it unless the plugin needs to shadow a built-in tool.

```bash
hermes plugins enable memory-wiki --no-allow-tool-override
hermes plugins list | grep memory-wiki
hermes plugins disable memory-wiki
```

What you should see:

```text
Plugin memory-wiki enabled. Takes effect on next session.
memory-wiki may not override built-in tools. Re-run `hermes plugins enable
memory-wiki --allow-tool-override` to grant this later.

memory-wiki          enabled    1.1.5   Memory Wiki ... user

Plugin memory-wiki disabled. Takes effect on next session.
```

**Worked if:** the status flips to `enabled` and back to `disabled`. The dashboard API route
`/api/plugins/memory-wiki/*` answers `401 Unauthorized` on a local dashboard, same as a route for a
plugin that is not installed, so HTTP status is not a registration test — `doctor` and `info` are.

## Step 7 — Watch the supply-chain gate refuse an official plugin

Install the same official repo, a different subdirectory, at the same reviewed commit. The scanner
runs on every install and treats a URL install as a community source.

```bash
hermes plugins install NousResearch/hermes-official-plugins/homeassistant \
  --ref 29d4315d151fed9cd4c8c4e196f3dc5007ad4167 --no-enable
```

What you should see:

```text
Cloning https://github.com/NousResearch/hermes-official-plugins.git (subdir: homeassistant)...
Blocked: Security scan blocked plugin install: Blocked (dangerous verdict, 33 findings).
--force does not override a dangerous verdict.

Scan: homeassistant
(NousResearch/hermes-official-plugins/homeassistant/community)  Verdict: DANGEROUS
  CRITICAL persistence    README.md:129                  "go under the platform's `extra` section in `~/.hermes/config"
  CRITICAL traversal      tests/test_homeassistant_tools.py:423 "assert _ENTITY_ID_RE.match("light/../../../etc/passwd") is N"
  HIGH     traversal      tests/test_homeassistant_tools.py:473 "assert _SERVICE_NAME_RE.match("light/../../../etc") is None"
  MEDIUM   exfiltration   README.md:46                   "# ~/.hermes/.env"
  MEDIUM   network        README.md:52                   "HASS_URL=http://192.168.1.100:8123"
  MEDIUM   supply_chain   __init__.py:73                 "install_hint="pip install aiohttp","
```

**Worked if:** the install is refused and the report names the path-traversal strings in the plugin's
own regression tests. The gate is blunt: test fixtures that assert `../../etc/passwd` is rejected are
scanned as if they were attacks, and the verdict is pinned on the source class, not on the code.
`--force` does not clear a DANGEROUS verdict; only `plugins.scan_on_install: false` in config.yaml
skips scanning, and the installer treats a scanned-as-community URL install as untrusted no matter
who publishes the repo.

## Step 8 — Check whether a plugin smuggles skills into your profile

Ten of the 28 plugin directories ship a `skills/` folder, so every plugin install is also a skill
decision. Two things to prove: the install scanner reads that skill text, and the installed skill
never reaches the skill index the model reads every turn.

```bash
ls -d /tmp/offplugins-measure/*/skills
hermes plugins install NousResearch/hermes-official-plugins/blender \
  --ref 29d4315d151fed9cd4c8c4e196f3dc5007ad4167 --no-enable
```

What you should see:

```text
/tmp/offplugins-measure/advanced-delegation/skills
/tmp/offplugins-measure/agent-importers/skills
/tmp/offplugins-measure/blender/skills
/tmp/offplugins-measure/hermes-security/skills
... ten paths in total ...

Scan: blender (NousResearch/hermes-official-plugins/blender/community)  Verdict: CAUTION
  HIGH     privilege_escalation skills/blender/SKILL.md:27  "4. See who holds port 9876 (`ss -ltnp ...`)"
  MEDIUM   network        README.md:40
  MEDIUM   network        skills/blender/references/setup.md:9

Decision: BLOCKED — Blocked (community source + caution verdict, 3 findings).
Use --force to override.
```

**Worked if:** the install is refused and a finding points inside `skills/`. The scanner reads the
skill prose, not only the Python, and a URL install is always classed `community` even when the
catalog says `tier: official`.

Then ask where an installed plugin's skills actually land:

```bash
grep -n -A 6 'Register a read-only skill' ~/.hermes/hermes-agent/hermes_cli/plugins.py
ls ~/.hermes/profiles/research-scout/skills | grep -i blender || echo "not in the flat skills tree"
```

What you should see:

```text
3326:        """Register a read-only skill provided by this plugin.
3327-
3328-        The skill becomes resolvable as ``'<plugin_name>:<name>'`` via
3329-        ``skill_view()``.  It does **not** enter the flat
3330-        ``~/.hermes/skills/`` tree and is **not** listed in the system
3331-        prompt's ``<available_skills>`` index — plugin skills are
3332-        opt-in explicit loads only.

not in the flat skills tree
```

**Worked if:** you see both. A plugin skill is reachable only as `blender:blender` through an
explicit `skill_view` call, so it cannot silently join the profile's skill index the way a copied
`SKILL.md` does.

The safe inspect-then-install order, cheapest failure first:

| Order | Command | What it settles |
|---|---|---|
| 1 | `hermes plugins doctor <dir>` on a clone | Does it import and register against *your* core |
| 2 | `hermes plugins install <owner>/<repo>/<subdir> --ref <sha> --no-enable` | Lands it inert; the scanner runs here |
| 3 | `hermes plugins capabilities <name>` + `hermes plugins info <name>` | What it declares, which commit, what it emits |
| 4 | `hermes plugins enable <name> --no-allow-tool-override` | Loads it without letting it shadow a built-in tool |

## Checkpoint

One command that proves the whole chain works on your machine: a pinned install, a registration
check, and the recorded pin.

```bash
hermes plugins info memory-wiki && cat ~/.hermes/profiles/research-scout/plugins/.install-metadata.json
```

What you should see:

```text
memory-wiki v1.1.5
...
Status: disabled
Source: user

{"memory-wiki":{"pinned":true,"revision":"29d4315d151fed9cd4c8c4e196f3dc5007ad4167","source":"https://github.com/NousResearch/hermes-official-plugins.git#memory-wiki"}}
```

A broken version prints `Plugin 'memory-wiki' not found. List installed plugins: hermes plugins list`
— that means the install never landed, not that the plugin is bad.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `Plugin 'homeassistant' not found.` from `info` | `info` only resolves installed plugins on v0.20.4; the catalog index is not consulted | `hermes plugins install <owner>/<repo>/<subdir> --ref <sha>`, then `info` works |
| `was not found in the community index (seed)` | Default index URL 404s, so only 5 seed entries exist | Install by `owner/repo/subdir`; do not trust `search` as a catalog |
| `is pinned to <sha>. To move it, run ... --force --ref` | Pinned installs refuse `update` by design | Reinstall with `--force --ref <new-sha>`; read the new catalog YAML first |
| `Plugin registration failed: No module named 'gateway.platforms._shared'` | Plugin needs core `>=0.21.5`, your core is older and does not enforce `requires_hermes` | Do not enable. Upgrade core, or pick a plugin whose minimum your build meets |
| `Blocked: ... dangerous verdict, 33 findings` | Install-time scanner, default on, URL installs classed as community | Read the findings; they are usually test fixtures. Only `plugins.scan_on_install: false` bypasses, and that is a deliberate decision |
| Two plugin tests fail with `KeyError: 'transcript_revision'` | Plugin written against a newer session-row schema | Expected on an older core; record it, do not "fix" the plugin |

## Limits

- Version skew is the whole story right now. v0.20.4 is 72090 commits behind and every plugin in this
  repo declares a minimum between `>=0.21` and `>=0.23.5`. Install succeeds, import fails.
- There is no tag or branch option anywhere in the pin chain: `--ref` demands a 40-char SHA, packs
  reject tags and branch names outright. That is good for reproducibility and means every dependency
  bump is a manual, per-plugin SHA edit.
- The catalog is metadata review, not code audit. The CLI prints that itself: "Indexed ≠ audited".
  A `tier: official` label and a passing CI matrix are not a security review of a given commit.
- Ten of the 28 plugins carry a `skills/` directory. The install scanner does read that prose (it
  flagged `skills/blender/SKILL.md`), so a plugin is not a shortcut around skill vetting — but a
  `--force` install over a CAUTION verdict is exactly that, and it prints the override it needs.
- The install path downloads the full repo (36 MB measured) per plugin and then copies one directory.
  Ten plugins from this repo means ten clones of the same tree.
- Two plugins here are platform-bound in ways that matter: `bubblewrap` and `singularity` are Linux
  terminal backends, `blender` and `touchdesigner` need local desktop apps.
- Nothing in this repo is a message-queue, a scheduler or a job store. It adds edges to Hermes; it
  does not add a control plane.

## Where we'd use it

| Candidate | Rajat's stack | Verdict |
|---|---|---|
| `memory-wiki` (official, dashboard) | Audit surface for `MEMORY.md`/`USER.md` across the JobLine and factory profiles | Useful, installable now, read-only |
| `advanced-delegation` (official, needs 0.22.5) | Factory belt already pins deepseek-v4.1-flash for coder and ollama for review — model routes express that in config instead of per-task overrides | Watch: needs a core upgrade, and profile routes would let a subagent inherit a profile's credentials |
| `langfuse` (official) | Trace every turn and tool call across the kanban workers; today the factory's evidence is session logs and byte files | Watch: needs a Langfuse instance and 0.21.7 |
| `hermes-security` (official) | Security review before a landing page or partner site ships | Watch: overlaps the `ai-code-review-gate` skill |
| `hermes-telegram-business` (labs, observe-with-approval) | JobLine's Telegram channel takes real customer messages; draft-then-approve is exactly the HITL shape JobLine already uses | Watch: Labs tier, unsupported, and it sends customer messages to the active model |
| `gmail` (community, Desktop) | Gmail for the marketing factory, with confirm-before-send and readback verification | Skip for now: community tier plus a Google Workspace OAuth dependency, and the factory reads mail through `gws` already |
| `digital-marketing-pro` (community, 207 skills) | It is a skills bundle, not a plugin: it would insert 207 unvetted skills into the profile | Skip: collides head-on with the third-party-skill intake rule |
| Spotify, Blender, TouchDesigner, Meshy, ElevenLabs music, X Chat, QQ, Feishu, Weixin, REA, snyk | none of ours | Noise this quarter |

Nothing here replaces the memory tool we own: `memory-wiki` reads session history and renders a
dashboard tab, declares zero tools and zero hooks, and writes nothing. There is no plugin in this repo
that writes to `MEMORY.md`. The cron-delivery pattern is the one real overlap: `homeassistant` and
`weixin` add `deliver=<platform>` targets, so delivery is already pluggable and a bespoke delivery
shim of ours would be the thing to delete, not to build. JobLine and the growth console are web
products and get nothing from this repo.

## Verdict

**Watch.** The pin model is the best I have seen in an agent plugin ecosystem — exact SHA, per-plugin
capability consent, packs that reject tags, per-plugin consent on install — but on the build I tested
the catalog path is broken (index 404, names unresolvable, `info` blind to the catalog) and the
scanner blocks an official plugin at its own reviewed pin, so nothing here is adoptable without a
core upgrade and a decision about scanning.

**This week:** run `hermes update` on a spare profile, then `hermes plugins doctor` against
`advanced-delegation`, `langfuse` and `memory-wiki` at their catalog SHAs and record which of the three
registers clean on the new core. Do not adopt anything on v0.20.4.

## Evidence

- `hermes version` → `Hermes Agent v0.20.4 (2026.8.18) · upstream a482b7af · local 4349cbbb (+1 carried commit)`, `Update available: 72090 commits behind`
- `git -C ~/.hermes/hermes-agent log -1` → `4349cbbb230850c2a7951f140997e7f7b34964ae 2026-08-18`
- `hermes plugins search` → 5 matches, `Index source: seed`
- `hermes plugins search telegram --refresh --json` → `"source": "seed"`
- `curl .../hermes-plugin-index/main/index.json` → `HTTP 404`; `curl https://github.com/NousResearch/hermes-plugin-index` → `HTTP 404`
- `curl .../plugin-catalog/homeassistant.yaml` → `sha: 29d4315d151fed9cd4c8c4e196f3dc5007ad4167`, `requires_hermes: ">=0.21.5"`, `version: "2.0.6"`
- Catalog size via `git/trees/main:plugin-catalog` → 3335 YAML files, not truncated; marketplace page said 3334 plugins
- `git clone --depth 1 https://github.com/NousResearch/hermes-official-plugins /tmp/offplugins-measure` → 28 directories with `plugin.yaml`/`plugin.json` plus `assets/`; `du -sh` = 36M total / 13M `.git`; GitHub API reports repo `size: 36325` KB
- `ls -d /tmp/offplugins-measure/*/skills` → 10 plugins ship skills: advanced-delegation, agent-importers, blender, elevenlabs-music, elevenlabs-sound-effects, hermes-security, meshy, rea, snyk, touchdesigner
- `hermes plugins install .../hermes-official-plugins/blender --ref 29d4315... --no-enable` → `Scan: blender (.../community) Verdict: CAUTION`, HIGH finding in `skills/blender/SKILL.md:27`, `Decision: BLOCKED — Blocked (community source + caution verdict, 3 findings)`, exit code 1
- `grep -n -A 6 'Register a read-only skill' ~/.hermes/hermes-agent/hermes_cli/plugins.py` → docstring at line 3326: plugin skills resolve as `'<plugin_name>:<name>'`, never enter `~/.hermes/skills/`, never appear in `<available_skills>`; `ls ~/.hermes/profiles/research-scout/skills | grep -i blender` → no match
- `hermes plugins info homeassistant` → `Plugin 'homeassistant' not found. List installed plugins: hermes plugins list`
- `hermes plugins doctor ~/.hermes/profiles/research-scout/plugins/memory-wiki` → `OK: runtime discovery, manifest parsing, import, and registration passed`, `registrations: 0 tool(s), 0 hook(s)`
- `hermes plugins doctor /tmp/offplugins-measure/homeassistant` → `ERROR: Plugin registration failed: No module named 'gateway.platforms._shared'`
- `hermes plugins doctor /tmp/offplugins-measure/memory-wiki` → `OK: runtime discovery, manifest parsing, import, and registration passed`
- `hermes plugins install NousResearch/hermes-official-plugins/memory-wiki --ref 29d4315d151fed9cd4c8c4e196f3dc5007ad4167 --no-enable` → installed in 3.5 s to `~/.hermes/profiles/research-scout/plugins/memory-wiki`
- `hermes plugins info memory-wiki` → `memory-wiki v1.1.5`, `Status: not enabled`
- `hermes plugins capabilities memory-wiki` → `declared: (none)`
- `HERMES_AGENT_REPO=$HOME/.hermes/hermes-agent python3 -m pytest -q` in the plugin dir → `2 failed, 121 passed, 1 skipped in 2.52s`
- `hermes plugins enable memory-wiki --no-allow-tool-override` → `Plugin memory-wiki enabled.`; `hermes plugins list` → status `enabled`; `hermes plugins disable memory-wiki` → `disabled`
- `hermes plugins install .../homeassistant --ref 29d4315... --no-enable` → `Blocked: Security scan blocked plugin install: Blocked (dangerous verdict, 33 findings)`, exit code 1
- `hermes plugins update memory-wiki` → `Error: Plugin 'memory-wiki' is pinned to 29d4315...`
- `hermes plugins install homeassistant --no-enable` → `Error: Plugin 'homeassistant' was not found in the community index (seed)`
- `hermes dashboard --port 9137 --no-open --skip-build` then `curl /api/plugins/memory-wiki/pages` → `HTTP 401`; a route for a plugin that is not installed also returned `HTTP 401`, so this is not a registration signal
- Read `hermes_cli/plugin_index.py` (default index URL, TTL, seed fallback), `hermes_cli/plugins_cmd.py` (clone args `--depth 1`, `_scan_plugin_tree`, capability consent, pinned-update refusal), `hermes_cli/plugin_packs.py` (pack pin rules)
- NOT RUN: `hermes update` (would move a working profile off v0.20.4); enabling `homeassistant` (blocked, and doctor proves it cannot import); enabling `blender` (install itself was blocked by the scanner, and Blender 5.1 with its MCP add-on is not on this machine); any 0.21+ behaviour such as catalog name resolution or `requires_hermes` enforcement (cannot be observed on this core)
- Machine: macOS 26.7.3, Mac mini, Hermes home `~/.hermes/profiles/research-scout`, 2026-12-26
