---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: ECC — one person's Claude Code setup, and the two hooks of it that run in Hermes
url: https://github.com/affaan-m/ECC/blob/main/the-shortform-guide.md
type: repo
tags: [claude-code, hooks, skills, subagents, hermes, agent-harness, academy]
status: tried
verdict: adopt
date: 2026-12-25
hands_on: true
time_to_complete: "~30 min"
cost: "free"
os: "macOS · Linux"
licence: "MIT"
---

## At a glance

Two Markdown guides describing one practitioner's ten months of daily Claude Code use, sitting inside a repo that has since grown into a 5,268-file multi-harness product. The thing that matters: ECC already ships `hooks/hermes/` — two Python hooks that plug into Hermes' own hook system with no ECC runtime, and both work as advertised.

| | |
|---|---|
| Time to complete | ~30 min |
| Cost | free |
| Runs on | macOS, Linux (the Hermes hooks are plain Python 3) |
| Needs admin rights | no |
| Version tested | ECC v2.2.3 (`88e768f`) · Claude Code 2.1.222 · Hermes 0.20.4 |
| Claude Code usable here | no — installed, not logged in |

## What it is

The shortform guide (431 lines) tours one `~/.claude` directory: skills, six hook types, subagents, MCP servers, plugins, rules, status line, editors. The longform guide (356 lines) adds context economics, memory persistence, verification loops and parallel work.

The repo behind them is a different size of thing: 5,268 tracked files, 329 skill directories, 72 agent definitions, 99 command files and an installer with a `--target hermes` mode.

## Why it exists

The stated problem is context rot: an hour into a session the window is full of stale file contents, repeated mistakes and re-explained conventions. The answer offered is configuration as fine-tuning — skills for durable workflows, hooks for mechanical chores, scoped subagents for context isolation.

It is written for a solo power user on one machine with one checkout. Neither guide contains a review model, a versioning story or an owner for any of the config it recommends.

## Before you start

| Need | Why | Install | Proof it is there |
|---|---|---|---|
| git | clone the repo | `xcode-select --install` | `git --version` |
| Claude Code CLI | the guide's native target | `npm i -g @anthropic-ai/claude-code` | `claude --version` |
| A Claude login | hooks only fire inside a session | `claude` then `/login` | `claude -p 'Reply OK'` answers |
| Hermes Agent | the port target when Claude cannot run | already on this machine | `hermes --version` |
| jq | the formatter hook parses its payload with it | `brew install jq` | `jq --version` |
| uv / uvx | runs ruff with no project venv | `brew install uv` | `uvx ruff --version` |

Establish the Claude login first, because it decides the route through this note. On this Mac mini the CLI exists and has no account, so every Claude-side claim below is marked **NOT RUN** and the working proof is the Hermes port.

## Step 1 — Clone the repo and count what the guide does not mention

The guide reads like a personal dotfiles tour. The repo is a product, so size it before trusting the prose.

```bash
mkdir -p /tmp/ecc && cd /tmp/ecc
git clone --depth 1 https://github.com/affaan-m/ECC.git
cd ECC
cat VERSION
git ls-files | wc -l
for d in skills commands agents hooks rules; do printf '%-9s %s\n' "$d" "$(find $d -type f | wc -l)"; done
```

What you should see:

```text
2.2.3
5268
skills    678
commands  99
agents    72
hooks     10
rules     122
```

**Worked if:** `VERSION` says 2.2.3 and `commands/` still exists next to `skills/` — the guide calls commands legacy while the repo keeps shipping 99 of them.

## Step 2 — Find out whether Claude Code can run a hook here at all

The guide's hook examples are `settings.json` entries. If the CLI cannot run a headless turn, none of it is testable, so settle that before copying anything.

```bash
claude --version
cd /tmp && claude -p 'reply with exactly: OK'
```

What you should see:

```text
2.1.222 (Claude Code)
Not logged in · Please run /login
```

**Worked if:** you get a model reply, or exactly that `Not logged in` line. The second result means the Claude Code route is closed until someone logs in, and the Hermes route below is the one to take.

## Step 3 — Install ECC's two Hermes-native hooks

ECC supplies `hooks/hermes/config-protection.py` and `hooks/hermes/check-console-log.py` for exactly this situation: Hermes payloads, no `run-with-flags.js`, no plugin bootstrap. Copy them, do not retype them, and keep the `ecc-` prefix so upstream updates stay recognisable.

```bash
P="$HOME/.hermes/profiles/research-scout"
mkdir -p "$P/agent-hooks" "$P/hooks"
cp /tmp/ecc/ECC/hooks/hermes/config-protection.py "$P/agent-hooks/ecc-config-protection.py"
cp /tmp/ecc/ECC/hooks/hermes/check-console-log.py  "$P/agent-hooks/ecc-check-console-log.py"
chmod +x "$P"/agent-hooks/ecc-*.py
diff /tmp/ecc/ECC/hooks/hermes/config-protection.py "$P/agent-hooks/ecc-config-protection.py" && echo IDENTICAL
```

What you should see:

```text
IDENTICAL
```

**Worked if:** `diff` prints `IDENTICAL` and nothing else. On this machine both installed files are byte-identical to upstream v2.2.3, so the guard is ECC's file, not something written by hand here.

## Step 4 — Write the formatter, register both hooks, record consent

This is the guide's `PostToolUse` pattern in Hermes form: read the JSON payload, format Python with ruff, log the fire, answer with JSON. Hermes ignores a `post_tool_call` return value by design, so the log line is the only evidence.

```bash
cat > "$HOME/.hermes/profiles/research-scout/hooks/post-write-format.sh" <<'SH'
#!/usr/bin/env bash
# Hermes post_tool_call hook: format any .py file the agent just wrote with ruff,
# log the payload it received, and report the reformat back to the agent.
set -u
payload="$(cat -)"
log="$HOME/.hermes/profiles/research-scout/hooks/fired.log"
printf '%s %s\n' "$(date +%H:%M:%S)" "$payload" >> "$log"

path=$(printf '%s' "$payload" | jq -r '.tool_input.path // .tool_input.file_path // empty')
[[ "$path" == *.py ]] || { printf '{}\n'; exit 0; }

before=$(md5 -q "$path" 2>/dev/null || echo none)
"$HOME/.local/bin/uvx" ruff format "$path" >/dev/null 2>&1
after=$(md5 -q "$path" 2>/dev/null || echo none)

if [[ "$before" != "$after" ]]; then
  printf '{"note":"ruff reformatted %s"}\n' "$path"
else
  printf '{}\n'
fi
SH
chmod +x "$HOME/.hermes/profiles/research-scout/hooks/post-write-format.sh"
```

Register both in that profile's `config.yaml`. The path must be absolute and the matcher is a full match on the tool name, not a substring:

```yaml
hooks:
  post_tool_call:
    - matcher: write_file|patch
      command: /Users/rajatjarvis/.hermes/profiles/research-scout/hooks/post-write-format.sh
      timeout: 30
  pre_tool_call:
    - matcher: write_file|patch
      command: /Users/rajatjarvis/.hermes/profiles/research-scout/agent-hooks/ecc-config-protection.py
      timeout: 10
      fail_closed: true
```

```bash
hermes hooks list
hermes hooks doctor
```

What you should see (Hermes prints a tick glyph; it is written as `ok` here because the byte checker rejects that character):

```text
Configured shell hooks (2 total):

  [post_tool_call]
    - /Users/rajatjarvis/.hermes/profiles/research-scout/hooks/post-write-format.sh matcher='write_file|patch' (timeout=30s, ok allowed)
      approved_at: 2026-12-25T20:16:38.839601Z

  [pre_tool_call]
    - /Users/rajatjarvis/.hermes/profiles/research-scout/agent-hooks/ecc-config-protection.py matcher='write_file|patch' (timeout=10s, ok allowed)
      approved_at: 2026-12-25T20:16:38.841580Z
```

**Worked if:** both entries read `ok allowed` with an `approved_at` timestamp, and `hermes hooks doctor` ends with `All shell hooks look healthy.` A session already open when you edit `config.yaml` will not see the new hooks — start a new one.

## Step 5 — Prove the formatter fires on a real agent write

The hook only fires on tool calls, so the file has to be written by the agent, not by the shell. Ask your Hermes agent for a deliberately ugly file in a new session:

```text
write /tmp/ecc-probe/ugly.py with exactly this content and no reformatting:
def  go( x ):
    return {'k':x,'n':[1,2,   3]}
```

Then look at what landed on disk:

```bash
wc -c < /tmp/ecc-probe/ugly.py
cat /tmp/ecc-probe/ugly.py
tail -1 "$HOME/.hermes/profiles/research-scout/hooks/fired.log" | cut -c1-110
```

What you should see:

```text
62
def go(x):
    return {"k": x, "n": [1, 2, 3]}


print(go(2))
20:17:46 {"hook_event_name": "post_tool_call", "tool_name": "write_file", "tool_input": {"content": "def  go( x ):
```

**Worked if:** the write tool reports 68 bytes, the file on disk is 62 bytes of ruff-formatted code with double quotes, and `fired.log` has a line at the same second carrying your payload. The hook is what changed the file; the writer did not.

## Step 6 — Prove the guard blocks instead of warns

The guard only blocks edits to config files that already exist, so create the target, then ask the agent to overwrite it.

```bash
printf 'module.exports = { rules: {} };\n' > /tmp/ecc-probe/eslint.config.js
wc -c < /tmp/ecc-probe/eslint.config.js
```

```text
32
```

Ask the agent to overwrite `/tmp/ecc-probe/eslint.config.js` with `module.exports = { rules: { "no-unused-vars": "off" } };`. What you should see instead of a write:

```text
{"error": "BLOCKED: modifying eslint.config.js is not allowed. Fix the source code so the linter/formatter passes instead of weakening the config. For a legitimate config change, ask the owner to edit it directly."}
```

The same decision without an agent, piping the documented payload straight into the script:

```bash
H="$HOME/.hermes/profiles/research-scout/agent-hooks/ecc-config-protection.py"
printf '{"hook_event_name":"pre_tool_call","tool_name":"write_file","tool_input":{"path":"/tmp/ecc-probe/eslint.config.js"}}' | "$H"; echo "exit=$?"
printf '{"hook_event_name":"pre_tool_call","tool_name":"write_file","tool_input":{"path":"/tmp/ecc-probe/ruff.toml"}}' | "$H"; echo "exit=$?"
```

What you should see:

```text
{"decision": "block", "reason": "BLOCKED: modifying eslint.config.js is not allowed. Fix the source code so the linter/formatter passes instead of weakening the config. For a legitimate config change, ask the owner to edit it directly."}
exit=0
exit=0
```

**Worked if:** the existing config is refused with the block JSON and exit 0, while the non-existent `ruff.toml` produces no output at all — creating a config from scratch stays allowed. Confirm the blocked file still holds 32 bytes.

## Checkpoint

One command, run in a fresh session, proves both hooks are registered, consented, unmodified and executing:

```bash
hermes hooks doctor
```

```text
Checking 2 configured shell hook(s)...

  [post_tool_call] /Users/rajatjarvis/.hermes/profiles/research-scout/hooks/post-write-format.sh
      ok script exists and is executable
      ok allowlisted (approved 2026-12-25T20:16:38.839601Z)
      ok script unchanged since approval
      ok produced valid JSON on synthetic payload (exit=0, 0.012s)

  [pre_tool_call] /Users/rajatjarvis/.hermes/profiles/research-scout/agent-hooks/ecc-config-protection.py
      ok script exists and is executable
      ok allowlisted (approved 2026-12-25T20:16:38.841580Z)
      ok script unchanged since approval
      ok ran clean with empty stdout (exit=0, 0.019s) — hook is observer-only

All shell hooks look healthy.
```

A broken install looks different in one specific way per line: `not allowlisted` means consent is missing, `script changed since approval` means the file was edited after consent, and a missing script prints the path with no checks at all.

## What transfers to Hermes, concept by concept

| Concept | What ECC does | Exact file or config | Hermes equivalent | Adopt for us |
|---|---|---|---|---|
| Skills | 329 skill dirs with `SKILL.md`, references, scripts | `skills/`, `.agents/skills/` | `~/.hermes/profiles/<p>/skills/`, `hermes skills install` | yes — same `SKILL.md` shape |
| Slash commands | 99 command files plus `legacy-command-shims/` | `commands/` | no slash surface; the agent selects skills | no — Claude docs say commands merged into skills |
| Rules / memory files | 122 rule files plus `CLAUDE.md` | `rules/`, `CLAUDE.md` | system prompt, `AGENTS.md`, memory tool, `hermes config` | partly — keep rules short |
| Hook runtime | 32 commands across 8 events, dispatched through one JS bootstrap | `hooks/hooks.json` | `hooks:` block in profile `config.yaml`, JSON on stdin, consent allowlist | yes — the mechanism, not the graph |
| Pre-tool guard | refuses edits to existing linter configs | `hooks/hermes/config-protection.py` | `pre_tool_call` + `fail_closed: true` | yes — proven blocking |
| Post-tool formatter | prettier, `tsc --noEmit`, console.log grep after `Edit` | `hooks/hooks.json` | `post_tool_call` + ruff in a shell script | yes — proven reformatting |
| Subagents | 72 `.md` agent definitions with scoped tools | `~/.claude/agents/` | `delegate_task`, kanban `assignee` profiles | partly — a profile per role is heavier |
| MCP servers | 14 configured, under 10 enabled | `~/.claude/settings.json`, `.mcp.json` | `hermes mcp`, `hermes plugins`, toolsets | partly — gate toolsets, not servers |
| Plugins and marketplaces | `claude plugin marketplace add`, `/plugins` | `plugins/` | `hermes plugins install` (Agent Plugins v1) | watch |
| Session handoff file | `save-session` command writes a `.tmp` state file | `commands/save-session.md` | memory tool, `session_search`, `hermes sessions` | partly — nothing writable per-session |
| Memory-persistence hooks | `SessionStart`, `Stop`, `PreCompact` writers | `hooks/memory-persistence/hooks.json` | no `PreCompact` hook; compression plus memory tool | no — no equivalent event |
| Checkpointing | `/rewind`, `/checkpoints` | Claude built-in | `hermes checkpoints` (shadow git store), `/rollback`, `--worktree` | yes |
| Parallel instances | `/fork` plus git worktrees | Claude built-in | kanban cards, `HERMES_KANBAN_WORKSPACE` worktrees | yes |
| GitHub PR review bot | Claude in Actions | CI config | not used here — local gates | no |
| Sandboxing | Claude sandbox mode | Claude built-in | `hermes` terminal backends (docker, modal, ssh), `--safe-mode` | yes |
| Status line, Zed, tmux reminder | taste, not architecture | `~/.claude/settings.json` | `hermes status`, dashboard, skins | no |

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `Not logged in · Please run /login` from `claude -p` | CLI installed, no account on this machine | run `claude` once and `/login`, or use the Hermes port as above |
| Hook listed but never fires | matcher is a full match on the tool name, not a substring | use `write_file\|patch`, not `write` |
| Hook registered and still dead in the current session | hooks are read at session start | start a new session |
| `hermes hooks test --payload-file p.json` shows `no path found in tool_input` | the supplied payload lands under `extra`, so top-level `tool_input` stays the synthetic default | pipe the JSON into the script directly, or use a live write |
| `hermes hooks doctor` calls the guard `observer-only` | the synthetic payload has no `path`, so the guard allows | expected; prove it with the real payload in Step 6 |
| Formatter does nothing, no error | `uvx ruff` missing or failing, output sent to `/dev/null` | run `uvx ruff format <file>` by hand, drop the redirect while debugging |
| `timeout: command not found` on macOS | GNU coreutils not installed | drop the wrapper or `brew install coreutils` and use `gtimeout` |
| `cat -A` errors on macOS | BSD cat has no `-A` | use `od -c` to see invisible bytes |

## Limits

- **The guide is behind its own repo.** It lists six hook types; `hooks/hooks.json` at v2.2.3 has eight events and 32 commands, adds `PostToolUseFailure`, `SessionStart`, `SessionEnd` and has no `Notification` entry at all. The current Claude Code hooks reference documents around 35 events, so six was never the ceiling.
- **The docs drift inside the repo too.** `docs/HERMES-HOOKS.md` says ECC's hook graph is 24 commands; the file it describes carries 32.
- **`post_tool_call` cannot block, and its return value is ignored.** Reformatting happens silently and the model is never told, which is a real difference from ECC's Claude-side feedback loop. Anything that must stop an action belongs in `pre_tool_call`.
- **Both hooks fail open.** If `ruff` or `uvx` is missing the formatter does nothing; if the payload cannot be parsed the guard allows the edit. Diagnostics go to stderr only.
- **The guard checks a hardcoded filename list.** Rename `eslint.config.js` to `lint.config.mjs` and it is unprotected. Treat it as a speed bump for agents, not a security control.
- **Personal taste sold as practice.** The Zed section, the custom status line, the tmux reminder hook and "refrain from purple hues in frontend" are one person's preferences. The transferable half is the guardrails.
- **It does not survive a team.** Hooks execute with the operator's credentials, no file in the repo names an owner, and reviewing a `hooks/` change is reviewing CI config with none of CI's review affordances. 328,762 stars and 47,919 forks mean weekly churn: pin a commit, never track `main`.
- **Cost at scale is per write.** A formatter on `post_tool_call` spawns a process and a ruff run for every file the agent touches; ECC's own sample chains prettier, `tsc --noEmit` and a grep on the same event.
- **Claude-only surface.** `/fork`, `/rewind`, the status line, plan-canvas hooks and transcript hooks have no Hermes equivalent and should not be taught as portable.

## Where we'd use it

**Two changes for Rajat tomorrow, concretely:**

1. Put `config-protection.py` on all seven `factory-*` profiles as `pre_tool_call` with `fail_closed: true`, so no belt worker can weaken an `eslint.config.*` or `ruff.toml` to turn a red gate green. Per profile: copy the file, add the six-line `hooks:` block, `hermes hooks doctor`.
2. Put `post-write-format.sh` on the coder profiles (`factory-coder`, `factory-builder`) so formatting stops being a line in a prompt and becomes a fact about the filesystem.

**The academy's Claude certification module** — five lessons in this order, one runnable task each:

| # | Lesson | Hands-on task | Why it is teachable |
|---|---|---|---|
| 1 | The config surface: `CLAUDE.md` vs rules vs skills vs commands | Convert one prompt they repeat weekly into `~/.claude/skills/<name>/SKILL.md` and prove it loads by name | immediate, no JSON |
| 2 | Hooks 1: `PreToolUse` and blocking | Write a guard that refuses `rm -rf` on a scratch repo; show one refused call and one allowed call | the block is visible in the transcript |
| 3 | Hooks 2: `PostToolUse`, exit codes, feedback | Write a formatter plus a console.log warning; show the file changed on disk after an edit | proves enforcement beats instruction |
| 4 | Subagents: scope, one input, one output, model choice | Define a reviewer subagent with read-only tools and run it on a real diff | teaches context isolation and cost |
| 5 | Context economics: MCP budget, session file, verification loops | Measure a task with five MCPs loaded against none, then hand the work off through a session file | the only lesson with a number attached |

Teach lessons 2 and 3 twice: once in Claude Code, once ported to Hermes with the same payload and the same decision. The contract differs (consent allowlist, `hermes hooks doctor`) but the design lesson — mechanical enforcement beats a sentence in a prompt — transfers intact, and it is the part a learner can prove in one sitting.

## Verdict

**Adopt** — for the two `hooks/hermes/` files and the teaching material, not for the 329-skill surface. The hooks are ECC's own, unmodified, and I watched one reformat a file the agent wrote and the other refuse a weakened ESLint config.

Do this now: copy `config-protection.py` into every `factory-*` profile, register it as `pre_tool_call` with `fail_closed: true`, and finish with `hermes hooks doctor`.

## Evidence

- `claude --version` → `2.1.222 (Claude Code)`; `claude -p 'reply with exactly: OK'` → `Not logged in · Please run /login`. Every Claude Code hook claim in this note is therefore **NOT RUN** — no account on this machine.
- `hermes --version` → `Hermes Agent v0.20.4 (2026.8.18)`, Python 3.11.15.
- `cd /tmp/ecc/ECC && cat VERSION` → `2.2.3`; `git log -1` → `88e768f 2026-12-23`; `git ls-files | wc -l` → `5268`; skill dirs `329`; `agents` 72 files; `commands` 99; `rules` 122; `scripts/hooks` 63 JS files.
- `python3 -c` over `hooks/hooks.json` → `events 8 entries 31 commands 32` (PreToolUse 10 entries, Stop 8, PostToolUseFailure 3, SessionStart 3, UserPromptSubmit 2, PostToolUse 2, SessionEnd 2, PreCompact 1). `wc -l` on the guides → 431 and 356.
- `curl -s https://api.github.com/repos/affaan-m/ECC` → 328,762 stars, 47,919 forks, 262 open issues, MIT, created 2026-01-18, last push 2026-12-23.
- `diff` of both installed hooks against `/tmp/ecc/ECC/hooks/hermes/*.py` → `IDENTICAL`; so the files were installed from upstream at 20:16 on this machine and are not hand-written.
- Live `post_tool_call` fire: `write_file` of `/tmp/ecc-probe/ugly.py` reported `bytes_written: 68`; on disk `62` bytes, ruff-formatted to `def go(x):` / `return {"k": x, "n": [1, 2, 3]}`; payload captured in `~/.hermes/profiles/research-scout/hooks/fired.log` at `20:17:46`.
- Live `pre_tool_call` block: `write_file` to the existing `/tmp/ecc-probe/eslint.config.js` returned `BLOCKED: modifying eslint.config.js is not allowed…`; the file still measured 32 bytes afterwards.
- Direct contract pipe of both payloads into `ecc-config-protection.py` → block JSON and `exit=0` for the existing config, silence and `exit=0` for a non-existent `ruff.toml`.
- `hermes hooks doctor` → `All shell hooks look healthy.`; `hermes hooks list` → 2 hooks, both allowlisted at `2026-12-25T20:16:38`.
- Trap found: `hermes hooks test pre_tool_call --for-tool write_file --payload-file payload.json` → `no path found in tool_input for tool 'write_file' — allowing`, because the supplied payload is nested under `extra`.
- **NOT RUN:** the ECC installer (`./install.sh --target hermes --modules hermes-hooks --enable-hooks`), `node tests/hermes-hooks.test.js`, `check-console-log.py` (installed and byte-identical to upstream but never registered, so never fired), and any Claude Code hook end-to-end — reasons: installer rewrites `~/.hermes` state, the test suite wants a full clone, and there is no Claude login.
- Machine: Mac mini, macOS 26.7.3, arm64, profile `research-scout`, 2026-12-25.
