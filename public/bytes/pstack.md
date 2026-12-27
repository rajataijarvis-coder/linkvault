---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: pstack - anti-slop engineering skills for Cursor and Claude Code
url: https://github.com/cursor/plugins/tree/main/pstack
type: repo
tags: [agent-skills, code-quality, claude-code, cursor, review-gates]
status: tried
verdict: watch
date: 2026-12-25
hands_on: true
time_to_complete: "~25 min"
cost: "free"
os: "macOS · Linux"
licence: "MIT"
---

## At a glance

A plugin of 60 agent skills, 22 playbooks and 24 one-rule principles written by Lauren Tan (poteto) at Cursor, for making a coding agent write less and prove more. The important thing is that about a third of it is a real quality gate you can port into any agent while the rest assumes Cursor features that Claude Code does not have and substitutes a document you must read.

| | |
|---|---|
| Time to complete | ~25 min |
| Cost | free |
| Runs on | macOS and Linux, Claude Code 2.1.222 or Cursor |
| Needs admin rights | no |
| Version tested | pstack 0.15.51 (git `3f7f415`) |
| Licence | MIT, (c) 2026 Lauren Tan |
| Installs into | `~/.claude/plugins` via a third-party marketplace, or Cursor with `/add-plugin pstack` |

## What it is

Sixty markdown skill folders plus two subagent definitions that an agent loads on demand. One of them, `poteto-mode`, is a router: it reads your task, picks one of 22 playbooks, copies that playbook's steps into a todo list, and calls the other skills as each step fires.

## Why it exists

The author's claim is that coding agents write too much code and call it progress, and that throughput without quality is not a goal worth having. The pack is for engineers who already know what good work looks like and want the agent held to it, rather than for people who want the agent to decide.

## Before you start

| Need | Install | Prove it |
|---|---|---|
| Claude Code 2.x | `npm i -g @anthropic-ai/claude-code` | `claude --version` gives `2.1.222 (Claude Code)` |
| Node 18+ | `brew install node` | `node --version` gives `v26.15.1` |
| git | `xcode-select --install` | `git --version` gives `2.50.1` |
| Disk | none extra | the shallow clone is about 40 MB |

You do not need a paid model to follow this note. Installation is free and the checking steps are local. Only an agent-driven run of a skill needs a login, and that step is marked NOT RUN below.

## Step 1 — Clone and count what actually ships

The README's tables are longer than they look, so count the folders before trusting them.

```bash
mkdir -p /tmp/pstack-work && cd /tmp/pstack-work
git clone --depth 1 https://github.com/cursor/plugins.git
cd plugins/pstack
ls -d skills/*/ | wc -l
ls -d skills/principle-* | wc -l
ls skills/poteto-mode/playbooks/*.md | wc -l
```

What you should see:

```text
60
24
22
```

**Worked if:** three numbers print, 60 skills of which 24 are single-rule principles, plus 22 playbook files.

## Step 2 — Read the two files that decide behaviour

Everything else is detail. `poteto-mode/SKILL.md` holds the rules the router applies to every task, and its Non-negotiables section is the whole thesis in 15 lines.

```bash
head -30 skills/poteto-mode/SKILL.md | grep -v '^#'
```

What you should see, with the long bullet about subagent kickoffs and four trigger lines omitted and the frontmatter lines dropped:

```text
The Principles section below grounds every trigger. In your reply, name each principle that shaped a decision and the specific choice it changed. Cite only principles whose leaf SKILL.md you read this session.

The remaining triggers live only here:

- First message → restate the user's goal and the smallest change that meets it, then proceed. Open each subagent brief, PR `## Why`, and final report with the goal.
- A fork you could settle by running something → prototype it per `playbooks/prototype.md` instead of asking.
- Code → name the data shape first. Across a function boundary → **architect**. Fan-out → **swarm**. Bakeoff → **arena**. Contested design → **interrogate**.
- Prose, your reply included → **unslop**. Docs, PR descriptions, commit messages → **technical-writing**.
- Before commit → `/deslop` from the `cursor-team-kit` plugin. Before review → **no-comments**.
```

**Worked if:** you see the restate-the-goal rule, the prototype-instead-of-asking rule and the routing lines. Note the last one needs a plugin that is not shipped here.

The second file is the Claude Code adapter, and it is a document rather than a port:

```bash
cat docs/harness/claude-code.md
```

**Worked if:** you see five mapping tables (Tools, Subagent fields, Models, setup-pstack, Paths) plus a "Cursor-only features" table that tells the agent to print `Skipped in Claude Code: <step>` and continue.

## Step 3 — Install into an isolated Claude Code config

`CLAUDE_CONFIG_DIR` moves every path Claude Code writes. Point it at scratch space so `~/.claude` is never touched. The marketplace entry in this repo points at `./harness/pstack/claude-code`, a generated copy, so add the repo root rather than the `pstack` folder.

```bash
export CLAUDE_CONFIG_DIR=/tmp/pstack-cc
mkdir -p "$CLAUDE_CONFIG_DIR"
cd /tmp/pstack-work
claude plugin marketplace add ./plugins
claude plugin install pstack@cursor-plugins
claude plugin list
```

What you should see, with the pointer and checkmark glyphs trimmed so this note stays emoji-free:

```text
Adding marketplace… Successfully added marketplace: cursor-plugins (declared in user settings)
Installing plugin "pstack@cursor-plugins"... Successfully installed plugin: pstack@cursor-plugins (scope: user)

Installed plugins:

  pstack@cursor-plugins
    Version: 0.15.51
    Scope: user
    Status: enabled
```

**Worked if:** `Version: 0.15.51` and `Status: enabled` both appear, and `/tmp/pstack-cc/plugins/cache/cursor-plugins/pstack/0.15.51/skills` holds 60 folders.

## Step 4 — Prove the isolation held

The install is only safe if your real config is unchanged. Check for the two things an install would write.

```bash
grep -l pstack ~/.claude/settings.json ~/.claude/plugins/known_marketplaces.json
echo "no match: $?"
ls ~/.claude/rules
```

What you should see:

```text
no match: 1
ls: /Users/<you>/.claude/rules: No such file or directory
```

**Worked if:** grep prints no filename and exits 1, and the rules directory does not exist. If `~/.claude/rules/pstack-models.md` appears, you installed into the real config by mistake.

## Step 5 — Check whether the Claude Code copy is a port or the same prose

This is the single most useful thing to know before adopting. Diff the shipped Claude Code tree against the Cursor source.

```bash
cd /tmp/pstack-work/plugins
diff pstack/skills/unslop/SKILL.md harness/pstack/claude-code/skills/unslop/SKILL.md && echo IDENTICAL
diff pstack/skills/interrogate/SKILL.md harness/pstack/claude-code/skills/interrogate/SKILL.md
```

What you should see:

```text
IDENTICAL
8a9,10
> In Claude Code, read [the Claude Code adapter](../../docs/harness/claude-code.md) once per session before you follow this skill. It maps the Cursor names in pstack skills to Claude Code.
```

**Worked if:** the two files are otherwise byte-identical. The Claude Code support is one added paragraph pointing at a table, not rewritten skills. Every Cursor name in the prose (`Task`, `AskQuestion`, `subagent_type: poteto-agent`, `environment: "cloud"`) survives into the copy and is resolved by the agent reading that document.

## Step 6 — Run unslop as a quality gate on a spec we own

`unslop` is 40 lines of regex-decidable writing rules plus a rewrite instruction. 28 numbered rules survive from an original 40, and the file says the gaps are deliberate. Save this checker, which implements the six rules a regex can decide, and point it at the GGT fleet spec.

```javascript
// unslop-mini.mjs: the regex-decidable subset of pstack's unslop rules.
// Rule ids match skills/unslop/SKILL.md. Usage: node unslop-mini.mjs <file.md>
import fs from 'node:fs'

const RULES = [
  ['7', /\b(additionally|crucial|delve|enhance|foster|landscape|pivotal|showcase|testament|underscore|vibrant)\b/gi],
  ['13', /[\u2013\u2014]|(?<=\s)-(?=\s)/g],
  ['18', /[\u{1F300}-\u{1FAFF}\u{2700}-\u{27BF}]/gu],
  ['19', /[\u2018\u2019\u201c\u201d]/g],
  ['26', /\b(substrate|wedge|vector|nexus|primitive|harness|surface|scaffolding|paradigm|flywheel)\b/gi],
  ['31', /\b(utilize|leverages?|facilitate)\b/g],
]

const hits = []
const FENCE = String.fromCharCode(96).repeat(3) // a literal fence would close this block
for (const file of process.argv.slice(2)) {
  let inFence = false
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (line.trimStart().startsWith(FENCE)) { inFence = !inFence; return }
    if (inFence) return
    for (const [id, re] of RULES) {
      for (const m of line.matchAll(re)) hits.push(`rule ${id} L${i + 1} "${m[0]}" ${line.trim().slice(0, 60)}`)
    }
    if (/^#{1,6} /.test(line)) {
      const caps = line.replace(/^#+\s*/, '').split(/\s+/).filter((w) => /^[A-Z][a-z]/.test(w))
      if (caps.length > 1) hits.push(`rule 17 L${i + 1} title-case ${line.trim().slice(0, 60)}`)
    }
  })
}
const byRule = {}
for (const h of hits) { const k = h.slice(0, 7); byRule[k] = (byRule[k] || 0) + 1 }
console.log(hits.slice(0, 6).join('\n'))
console.log(`total ${hits.length}`, JSON.stringify(byRule))
```

```bash
cd /tmp/pstack-work
node unslop-mini.mjs ~/Downloads/projects/specboard/public/specs/ggt-fleet.md
```

What you should see, first two rows then the total:

```text
rule 13 L5 "—" title: Agent Console — managed Hermes deployments, one VPS p
rule 13 L19 "—" - **What it is** — a staff-only portal where a GGT engineer 
...
total 43 {"rule 13":38,"rule 17":5}
```

**Worked if:** it reports 43 findings on a 428-line spec, 38 em dashes and 5 title-case headings. The spec's own line 5, `title: Agent Console — managed Hermes deployments`, is the first thing rule 13 kills.

## Step 7 — Fix the findings and re-run

Copy the spec before editing. A blunt dash pass shows the real cost of these rules: the count collapses but the text gets worse.

```bash
cp ~/Downloads/projects/specboard/public/specs/ggt-fleet.md /tmp/pstack-work/ggt-fleet.fixed.md
perl -CSD -i -pe 's/ — /, /g; s/\x{2014}/, /g' /tmp/pstack-work/ggt-fleet.fixed.md
perl -i -pe 's/^### Screen, /### Screen: /' /tmp/pstack-work/ggt-fleet.fixed.md
node unslop-mini.mjs /tmp/pstack-work/ggt-fleet.fixed.md | tail -3
```

What you should see:

```text
rule 13 L91 "-" | R15 | F9 | A timer probes every agent and expires old heal
total 1 {"rule 13":1}
```

**Worked if:** the count drops to 1 and the survivor is a false positive. Line 91 holds `now() - interval '30 days'` inside a Markdown table, and rule 13's hyphen test cannot tell SQL from punctuation. The blunt pass also turns `### Screen — Staff sign-in` into `### Screen, Staff sign-in`, which is why the second pass rewrites those headings to `### Screen: staff sign-in`.

## Step 8 — Test pstack against its own rules

The honest test of a style pack is its own prose. Point the checker at the pack.

```bash
cd /tmp/pstack-work
node unslop-mini.mjs plugins/pstack/README.md | tail -3
grep -roh -E "\b(harness|surface|primitive|scaffolding)\b" plugins/pstack/skills plugins/pstack/docs plugins/pstack/README.md | sort | uniq -c | sort -rn
```

What you should see:

```text
rule 17 L215 title-case ## the `poteto-agent` and Comment Sicko subagents
total 6 {"rule 26":5,"rule 17":1}
     66 harness
     23 surface
      3 primitive
      2 scaffolding
```

**Worked if:** rule 13 reports nothing, because the author does follow her own dash rule, and rule 26 fires on the word "harness" in a repo whose Claude Code copy lives in a folder called `harness/`. Rule 26's blacklist includes words that are precise technical nouns here.

## Checkpoint

One command proves the install is alive and isolated:

```bash
CLAUDE_CONFIG_DIR=/tmp/pstack-cc claude plugin list
```

What you should see:

```text
Installed plugins:

  pstack@cursor-plugins
    Version: 0.15.51
    Scope: user
    Status: enabled
```

A broken version prints `No plugins installed.` or `No marketplaces configured.` If it prints a login prompt instead, `CLAUDE_CONFIG_DIR` is unset.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `No marketplaces configured` | Added `./plugins/pstack` instead of the repo root | `claude plugin marketplace add ./plugins` |
| `marketplace add` succeeds, `install` says plugin not found | Marketplace entry points at `./harness/pstack/claude-code`, which only exists if the repo is present | Clone the full repo, do not add a single folder |
| `Not logged in - Please run /login` on `claude -p` | Credentials live outside `CLAUDE_CONFIG_DIR` | Log in once inside the scratch dir, or run the skill interactively in your real config |
| `plugin list` shows pstack, agent never uses it | Skills have `disable-model-invocation: true` | Type the command, `/pstack:poteto-mode`, rather than describing the task |
| `~/.claude/rules/pstack-models.md` appears | `/pstack:setup-pstack` ran in the real config | Delete the file, rerun with `CLAUDE_CONFIG_DIR` set |
| Agent prints `Skipped in Claude Code: ...` on half the steps | Steps need Bugbot, Cursor Automations, or cloud agents | Expected. The adapter is designed to skip and continue |
| `timeout: command not found` | macOS has no `timeout` | Drop it, or `brew install coreutils` and use `gtimeout` |

## Limits

**The multi-model workflow is the weakest claim in the pack.** The skills hardcode a model roster in 12 files: `claude-opus-5-5-xhigh-fast` for building, fixing and judgment, `claude-opus-5-5-high-fast` for swarm workers and the cross-judge pool, and a three-seat panel of `claude-fable-5-2-high`, `claude-opus-5-5-high-fast` and `gemini-4-neon-xhigh`. Claude Code's `Agent` tool accepts only `opus`, `sonnet`, `haiku` and `fable` as a `model` value, so the adapter's own table says to drop Gemini seats and collapse the rest. What survives in Claude Code is one Claude model doing everything, which is not multi-model.

What actually makes `interrogate` work is not the vendor count. Its brief says a finding survives only when a run proves it, and Phase F reruns each finding's command before keeping it. That rule would hold with one model. The vendor diversity is a tie-breaker for review, and the pack asserts rather than measures its value.

**Prose is not code.** The Claude Code tree is generated by `node scripts/generate-pstack-harness-trees.mjs` from the Cursor tree, and the diff in Step 5 shows the generator adds one paragraph per file. So there is one source of truth and two front doors, which is a good arrangement, but the "adapter" is a document the agent must remember to read. Nothing enforces that it does.

**Cursor assumptions that do not travel:**

| Assumption | Where | What breaks in Claude Code |
|---|---|---|
| Cursor Automations | `automations/benny/` (3 skills, 12 files), 28 mentions of Bugbot | Whole pack is inert. The adapter says skip |
| `cursor-team-kit` | `/deslop`, `control-ui`, `control-cli` | Referenced by `poteto-mode` and not shipped. Install separately or the pre-commit step silently does nothing |
| `environment: "cloud"` | `swarm` Phase B | Becomes `isolation: "worktree"` on one machine, so no VM isolation for parallel runs |
| `~/.cursor/rules/*.mdc` | `setup-pstack` writes `pstack-models.mdc` | Claude Code loads every `.md` in `~/.claude/rules` into every session, so the model rule costs context on every turn |
| Cursor custom mode | `/poteto-mode` stays on across turns via option+enter | Claude Code has no equivalent. The skill loads per message |

**Thirty-six non-principle skills is a context tax.** Every skill carries a description that sits in the system prompt. The pack's own `principle-guard-the-context-window` argues against exactly this.

**One person's taste, encoded as rules.** Rule 17 bans title-case headings, rule 13 bans every em dash, rule 26 bans the nouns "harness", "surface" and "primitive". Some of that is a house style for a specific author's blog voice. Applied to a spec, rule 13 turned an acceptance-criteria table into comma soup in Step 7.

**This byte fails its own gate.** Run the checker from Step 6 on this note and it reports 35 findings: 15 dashes, eight of them the em dashes our own step-heading format requires; eight title-case step headings; and 12 uses of the word "harness", which is the name of the folder under discussion. A rule that cannot be applied to the document describing it is a preference, not a gate.

**What ships, and what each one enforces:**

| Skill | What it enforces | Cursor-only? |
|---|---|---|
| `poteto-mode` | Router. Picks a playbook, owns the todo list and every subagent spawn | partly (`Task`, `AskQuestion`) |
| `poteto-help` | Answers which skill fits, hands you a prompt, runs nothing | no |
| `in-your-own-words` | Plays back your goal and the problem before any work | no |
| `sharpen` | Rewrites your prompt deeper, not bigger, before you send it | no |
| `reframe` | Names what you cannot name, with 8-12 expert terms and checked links | no |
| `how` | Walkthrough of how a subsystem works | no |
| `why` | Answers from commits and PR discussion, not the code, and marks inferences | no |
| `recall` | Rebuilds your recent context on a topic from transcripts | transcript paths are Cursor-shaped |
| `ketchup` | What changed since your last message, with open items decidable from the reply | no |
| `ketchup-video` | The same catch-up as a subtitled slide video | no |
| `blast-radius` | What else a small change could break, with the safety fact proven by running code | no |
| `architect` | Settles caller usage, types and module shape before code | no |
| `arena` | N parallel candidates, cross-judge, pick a base, graft the losers' best parts | model slugs are Cursor |
| `swarm` | N parallel workers over slices or a race, one aggregated report | `environment: cloud` |
| `interrogate` | Adversaries try to break a diff. Only findings a run proves survive | via `arena` |
| `automate-me` | Drafts your own `-mode` skill from your transcripts | transcript paths are Cursor |
| `make-bot-ui` | A page whose buttons wake a Grok Bot over a webhook, with Tailscale | no, but assumes a Grok bot |
| `setup-pstack` | Picks a model per role and writes an always-applied rule | yes (`~/.cursor/rules`) |
| `reflect` | Captures a long task's recipe as a skill edit | no |
| `correct` | Mines history for repeated mistakes and makes each one impossible, architecture first and docs last | no |
| `no-prose` | Replaces agent-facing prose with types, lints, tests, then blinded-ablates the survivors | no |
| `teach` | `how` plus `why`, woven into one explanation built diagram by diagram | no |
| `tdd` | Failing test first, then the fix | no |
| `benchmark-checklist` | Vets a number before you report it: limiter, tuning, repeats, end-to-end relevance | no |
| `no-comments` | Strips comments via Comment Sicko, fixes accepted findings, offers encodings | subagent name |
| `typescript-best-practices` | Grounds the type-system principle in syntax | no |
| `figure-it-out` | Designs an auditable playbook when none fits | no |
| `show-me-your-work` | A TSV decision log with what, why, evidence and result per row | no |
| `create-verification-skill` | Generates a project-local skill that drives the real app | no |
| `maintain-verification-skill` | Keeps that skill's feature map from drifting | no |
| `create-formal-verification-skill` | Verifies one property with TLA+ or Lean when tests cannot reach it | no |
| `maintain-formal-verification-skill` | Reruns formal verification after the covered code changes | no |
| `statechart` | Draws a TLA+ model or Lean proof as Mermaid and marks each unproven gap | no, needs a toolchain |
| `unslop` | Removes AI tells from any writing | no |
| `bro` | Restates the last message in plain language | no |
| `technical-writing` | Layered doc standard: Diataxis, Google style, STE, Global English | no |

The 24 principles are one rule each, grouped as core (10), architecture (6), verification (5), delegation (2) and meta (1). Seven of them are worth reading on their own even if you take nothing else: `laziness-protocol` (bias to deletion), `subtract-before-you-add`, `prove-it-works` (verify the real artefact, not a proxy), `fix-root-causes`, `explain-the-number`, `test-behavior-not-implementation`, and `encode-lessons-in-structure`.

## Where we'd use it

Three skills are worth porting this week. Port the file, do not install the plugin. The prose is MIT and self-contained, so a port is a rewrite of the frontmatter and a deletion of the Cursor names.

| Skill | Into which profile | Why |
|---|---|---|
| `no-prose` | `spec-critic` | Turns spec claims into types, lints and tests, then blinded-ablates what survives. It is the only skill in the pack that treats documentation as something to shrink rather than polish |
| `unslop` | `research-scout` and `idea-spec` | These byte files and the specboard specs are both written by agents. 43 findings on `ggt-fleet.md` is the measured cost of not having it |
| `interrogate` | `spec-critic` | Its rule is that a finding survives only when a rerun proves it. That is the mechanism behind the "verdicts tool-enforced, no self-marked done" standard, and it is stronger than a reviewer asked to have an opinion |

`correct` is a near miss. It fixes repeated agent mistakes at the highest level that works, architecture first and docs last, and keeps a table pairing each rule with what enforces it. That is the same shape as the linkvault context files, so read it before writing another rule by hand.

For the academy, this is a teachable artefact and the best lesson in it is the smallest one. Lesson on review gates, exercise: give the class a 400-line spec, the `unslop` rule list, and 15 minutes. They run a checker, get 43 findings, fix them, and discover that 5 of them were headings whose fix made the text worse and 1 was SQL. That teaches the difference between a lint and a judgement in one sitting, which no amount of prose about code review achieves. `interrogate` is the second-best lesson, because the exercise is to find a bug, write the command that proves it, and then watch half the findings get dropped when the command is rerun.

Do not teach `poteto-mode`. A student cannot evaluate a router they did not write.

## Verdict

**Watch** the pack, port three files. The install works, the licence is clean, and the review half is the strongest statement of Rajat's own standards that exists in skill form. The router half is one author's taste hardcoded to a model roster that Claude Code rejects, and 36 skills is a standing context cost for a team of one.

This week: copy `no-prose/SKILL.md`, `unslop/SKILL.md` and `interrogate/SKILL.md` out of the clone, replace `Task`/`AskQuestion`/`cursor` names with Hermes tools, and put them in `spec-critic` and `research-scout`.

## Evidence

- `git clone --depth 1 https://github.com/cursor/plugins.git` at rev `3f7f415`, pstack `0.15.51`.
- Counted: 60 skill folders, 24 `principle-*`, 22 playbooks, 36 non-principle skills.
- Read in full: `README.md` (293 lines), `skills/poteto-mode/SKILL.md` (110), `docs/harness/claude-code.md` (68), `skills/unslop/SKILL.md` (40), `skills/interrogate/SKILL.md` (31), `skills/arena/SKILL.md` (48), `skills/no-prose/SKILL.md` (46), `skills/no-comments/SKILL.md` (24), `skills/setup-pstack/SKILL.md` (80), `docs/guide/02-poteto-mode.md` (147), `docs/guide/README.md`, `agents/poteto-agent.md`, plus the heads of `swarm`, `correct`, `show-me-your-work`, `docs/guide/07-overnight.md` and `automations/benny/README.md`.
- `claude --version` gives `2.1.222 (Claude Code)`. `node --version` gives `v26.15.1`. `git --version` gives `2.50.1`.
- Installed for real into an isolated config: `CLAUDE_CONFIG_DIR=/tmp/pstack-cc claude plugin marketplace add ./plugins` then `claude plugin install pstack@cursor-plugins`, both reported success; `claude plugin list` reported `0.15.51`, `Scope: user`, `Status: enabled`.
- Isolation verified: `grep -l pstack ~/.claude/settings.json ~/.claude/plugins/known_marketplaces.json` exited 1 with no output, and `~/.claude/rules` does not exist. Real `~/.claude/plugins` mtime unchanged at Aug 5.
- `diff` proved the Claude Code skills are byte-identical to the Cursor skills apart from a two-line adapter pointer (`unslop` identical, `interrogate` adds lines 9-10).
- Ran `unslop-mini.mjs` on `~/Downloads/projects/specboard/public/specs/ggt-fleet.md`: `total 43 {"rule 13":38,"rule 17":5}`. On the fixed copy: `total 1 {"rule 13":1}`, the survivor being `now() - interval '30 days'` in a table cell at line 91. On `plugins/pstack/README.md`: `total 6 {"rule 26":5,"rule 17":1}`. `grep` counted 66 uses of `harness` and 23 of `surface` inside the pack.
- Independent re-run on the same day from a second fresh clone at `3f7f415` and a second scratch config: `claude plugin marketplace add ./` printed `Successfully added marketplace: cursor-plugins (declared in user settings)`, `claude plugin install pstack@cursor-plugins` printed `Successfully installed plugin: pstack@cursor-plugins (scope: user)`, `claude plugin list` printed `0.15.51`, and `/tmp/pstack-cc2/plugins/cache/cursor-plugins/pstack/0.15.51/skills` held 60 folders. Counts, diffs and unslop totals reproduced exactly.
- NOT RUN: an agent-driven run of any pstack skill. `claude -p "..."` with `CLAUDE_CONFIG_DIR=/tmp/pstack-cc` returned `Not logged in - Please run /login`, because credentials live outside the isolated config and logging in would have written to Rajat's real account. Every claim about how a skill behaves is therefore read from the skill files, not observed from a run.
- NOT RUN: Cursor itself. No Cursor install on this machine, so `/add-plugin pstack`, custom modes, Bugbot and the benny automations are read-only claims from the repo.
- Date 2026-12-25, Mac mini (macOS 26.7.3), zsh. Assumes Claude Code 2.1.222 behaviour for `CLAUDE_CONFIG_DIR` and third-party marketplaces.
- Cross-reference: the `rstack` byte vendors this pack's `unslop` skill verbatim under MIT and recorded 80 lines for its copy. The copy in pstack `0.15.51` is 40 lines with 28 numbered rules, so the counts in that byte and this one are not comparable.
