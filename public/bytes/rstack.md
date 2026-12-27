---
published: true
published_at: 2026-12-25
published_url: https://linkvault-five-alpha.vercel.app
title: rstack — one developer's worktree-to-5/5 agent workflow
url: https://github.com/michaelshimeles/rstack
type: repo
tags: [agents, git-worktrees, code-review, evidence, agent-skills]
status: tried
verdict: watch
date: 2026-12-25
hands_on: true
time_to_complete: "~20 min"
cost: "free to read · Greptile $1/credit for the review loop"
os: "macOS · Linux (recorder needs a GUI desktop)"
licence: "no top-level licence — per-skill: MIT ×3, PolyForm Shield ×1, none ×3"
---

## At a glance

A working agent workflow from one developer: seven `SKILL.md` skills plus an `AGENTS.md` that takes a change from a clean worktree to a PR that scores 5/5.

The one thing worth taking is the stop condition — a score threshold bound to an exact revision, a hard iteration cap, and an explicit "the reviewer cannot review" state. The rest is tooling around a paid bot.

| | |
|---|---|
| Time to complete | ~20 min |
| Cost | free to read; the review loop needs Greptile credits ($1/credit) |
| Runs on | any OS for the git/Python parts; the screen recorder needs a GUI |
| Needs admin rights | no |
| Version tested | commit `02c75ca`, 43 commits, 7 skills |

## What it is

Seven skills a coding agent loads as folders, plus a workflow file that says when to use each one. The loop is Isolate (`/new-feature`), Build (`/code-structure`), Prove (`/evidence-driven-testing`), Ship (`/before-and-after` + `/greploop`), and every human-facing string passes through `/unslop`.

The repo is 34 files: 20 markdown, 4 Python/shell scripts, 5 pytest files, 2 images.

| Skill | Lines | Licence in folder | Who wrote it |
|---|---|---|---|
| `new-feature` | 120 | none | the repo author |
| `code-structure` | 131 | none | the repo author |
| `evidence-driven-testing` | 326 | none | the repo author |
| `before-and-after` | 134 | PolyForm Shield 1.0.0 | vendored from vercel-labs |
| `greploop` | 106 | MIT | vendored from greptileai |
| `greploop-apps` | 27 | MIT | local entrypoint for greploop |
| `unslop` | 80 | MIT | vendored from cursor/plugins |
| `stageshow` | — | upstream | not in this repo; installed separately |

## Why it exists

The author's problem is stated in `AGENTS.md` rather than argued in prose: agents build on `main`, agents collide in one checkout, agents claim a fix works without showing it, and agents stop a review loop whenever they feel like it. Each skill answers one of those.

It is written for one developer running one agent in one repo, on GitHub, with Greptile installed. `AGENTS.md` says so directly: copy the file into another repo and swap in that repo's checks.

## Before you start

| Need | Install | Prove it |
|---|---|---|
| git | `brew install git` | `git --version` → `git version 2.50.1` |
| python3 3.10+ (for `check_pr.py`, `evidence.py`) | `brew install python` | `python3 -V` → `Python 3.13.12` |
| gh, authenticated (only for `check_pr.py` and the Greptile loop) | `brew install gh && gh auth login` | `gh auth status` → `Logged in to github.com` |
| ffmpeg with `libx264` and the `ass` filter (recorder only) | `brew install ffmpeg` | `python3 evidence.py doctor` → `ready: yes` |
| Node 20+ (headless Playwright helper only) | `brew install node` | `node -v` → `v22.23.2` |

The `ass` line matters. This Mac's Homebrew ffmpeg was built without it and the recorder refuses to start. Check before planning around the video path:

```bash
ffmpeg -hide_banner -filters | grep -w ass
```

What you get here:

```text
no ass filter in this ffmpeg build
```

**Worked if:** every row above prints its version, and you know whether the `ass` filter exists on your machine.

## Step 1 — Clone the stack and read the workflow file

The workflow lives in `AGENTS.md`, not in the skills. Read it first; the skills are footnotes to it.

```bash
git clone https://github.com/michaelshimeles/rstack.git
cd rstack
wc -l AGENTS.md
find . -path ./.git -prune -o -type f -print | wc -l
grep -c "" greploop/SKILL.md
```

What you should see:

```text
     186 AGENTS.md
      34
     106 greploop/SKILL.md
```

**Worked if:** `AGENTS.md` is 186 lines and the repo holds 34 files. If you see more, you are on a newer commit — the five-step workflow in the first 50 lines is the part that matters.

## Step 2 — Run the Isolate step in a throwaway repo

`/new-feature` is a checklist, not code: fetch, scope-check open PRs, name the task, `git worktree add` from `origin/main`, then enter and print the branch. Only steps 1, 3, 4 and 5 can be run without a GitHub remote, so that is what this does.

```bash
BASE=/tmp/rstack-hands-on-2
mkdir -p "$BASE" && cd "$BASE"
git init --bare -q origin.git
git init -q seed && cd seed
git config user.email agent@example.com && git config user.name Agent
printf '# demo\n' > README.md && git add README.md && git commit -q -m "seed commit"
git branch -M main && git remote add origin "$BASE/origin.git" && git push -q -u origin main
git fetch origin
git worktree add "$BASE/worktrees/user-auth-0816a" -b agent/user-auth-0816a origin/main
cd "$BASE/worktrees/user-auth-0816a"
git branch --show-current
git worktree list
```

What you should see:

```text
Preparing worktree (new branch 'agent/user-auth-0816a')
branch 'agent/user-auth-0816a' set up to track 'origin/main'.
HEAD is now at e356e88 seed commit
agent/user-auth-0816a
/private/tmp/rstack-hands-on-2/seed                       e356e88 [main]
/private/tmp/rstack-hands-on-2/worktrees/user-auth-0816a  e356e88 [agent/user-auth-0816a]
```

**Worked if:** `git branch --show-current` prints your branch and never `main`, and `git worktree list` shows the seed checkout beside the new worktree.

## Step 3 — Run the Prove step on a trivial change

The evidence skill wants a failure captured before the fix and a success after it. For a non-UI change the artefact is an output pair plus an `assertions.md`, kept in a gitignored `.artifacts/` folder.

```bash
cd /tmp/rstack-hands-on-2/worktrees/user-auth-0816a
ART=.artifacts/greet-fix && mkdir -p "$ART" && printf '.artifacts/\n' > .gitignore
printf '#!/usr/bin/env bash\necho "Hello, Agent"\n' > greet.sh && chmod +x greet.sh
printf '#!/usr/bin/env bash\ngot=$(./greet.sh); want="Hello, agent"\n[ "$got" = "$want" ] && echo "PASS: $got" || { echo "FAIL: got '"'"'$got'"'"', want '"'"'$want'"'"'"; exit 1; }\n' > check_greet.sh && chmod +x check_greet.sh
./check_greet.sh > "$ART/01-it-prints-hello-agent-FAILED.txt" 2>&1 || cat "$ART/01-it-prints-hello-agent-FAILED.txt"
sed -i '' 's/Hello, Agent/Hello, agent/' greet.sh
./check_greet.sh | tee "$ART/02-it-prints-hello-agent-PASSED.txt"
find "$ART" -type f | sort
git status --short
```

What you should see:

```text
FAIL: got 'Hello, Agent', want 'Hello, agent'
PASS: Hello, agent
.artifacts/greet-fix/01-it-prints-hello-agent-FAILED.txt
.artifacts/greet-fix/02-it-prints-hello-agent-PASSED.txt
.artifacts/greet-fix/assertions.md
?? .gitignore
?? check_greet.sh
?? greet.sh
```

**Worked if:** `.artifacts/greet-fix/` holds the failed run and the passed run, and `git status` does not list either — evidence gets uploaded, never committed.

## Step 4 — Read the greploop stop condition without a Greptile key

The review loop needs Greptile installed on the repo and an authenticated `gh`. This repo is not Rajat's, so the loop itself is **NOT RUN**. The helper's flag surface and the stop rules can be read and quoted, which is where the value sits.

```bash
cd /tmp/rstack-scan/repo
python3 greploop/scripts/github_review.py start --help
sed -n '55,71p' greploop/SKILL.md
```

What you should see:

```text
usage: github_review.py start [-h] --repo REPO --pr PR
                              [--trigger {@greptile,@greptile-apps}]
                              --output OUTPUT [--bot BOT]
                              [--stuck-after STUCK_AFTER]
                              [--ignore-check IGNORE_CHECK]
```

And these two paragraphs, which are the whole idea:

```text
If the current review is 5/5, no actionable Greptile findings remain, and
relevant checks pass, finish. A 5/5 can still come with comments, and each
one needs a fix or a written answer.

Stop when the cap is reached or the remaining findings require a scope
decision. Report the actual result and remaining work. Do not raise the cap
automatically or call a partial result complete.
```

**Worked if:** the usage block prints and you can see that completion is two conditions — score 5/5 *and* an empty actionable set — not the score alone.

## Step 5 — Audit the licences folder by folder

The repo has no top-level licence. Read what each folder actually carries before reusing anything.

```bash
cd /tmp/rstack-scan/repo
head -1 */LICENSE
for d in new-feature code-structure evidence-driven-testing before-and-after greploop greploop-apps unslop; do
  if [ -f "$d/LICENSE" ]; then echo "$d: has LICENSE"; else echo "$d: NO LICENSE FILE"; fi
done
```

What you should see:

```text
==> before-and-after/LICENSE <==
PolyForm Shield License 1.0.0

==> greploop-apps/LICENSE <==
MIT License

==> greploop/LICENSE <==
MIT License

==> unslop/LICENSE <==
MIT License

new-feature: NO LICENSE FILE
code-structure: NO LICENSE FILE
evidence-driven-testing: NO LICENSE FILE
```

**Worked if:** three folders report `NO LICENSE FILE` and `before-and-after` reports PolyForm Shield rather than a permissive licence. `README.md` agrees: "The repo has no top-level license file. Only the vendored skills ship a license."

## Checkpoint

From the worktree, this proves the isolate and prove halves both hold:

```bash
cd /tmp/rstack-hands-on-2/worktrees/user-auth-0816a && git branch --show-current && ./check_greet.sh
```

```text
agent/user-auth-0816a
PASS: Hello, agent
```

A broken version prints `main`, or prints `FAIL: got 'Hello, Agent'` because the fix never landed, or fails with `fatal: not a git repository` because you are in the seed checkout instead of the worktree.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `ready: no (toolchain)` and `ass_filter: missing` | Homebrew ffmpeg built without libass | Rebuild ffmpeg with `--enable-libass`, or use the headless path with output pairs |
| `capture_ready: no (auto source: none)` | macOS Screen Recording permission not granted to the terminal | Grant it in System Settings, or skip recording and use the file protocol |
| `gh pr view: none of the git remotes ... point to a known GitHub host` | `check_pr.py` run in a repo without a GitHub remote | Expected outside GitHub. The script fails closed to `leave_alone` and exit 1 |
| `leave_alone` on a PR you own | Someone pushed in the last 2 hours (`IDLE_HOURS = 2`) | Wait, or re-run with `--mine` from the worktree you opened it in |
| `fatal: '<name>' is already a worktree` | Task name collision | Pick a new name with a fresh suffix; the skill forbids forcing or reusing |
| `branch ... set up to track 'origin/main'` then PR opens against `main` | You branched from a stale `origin/main` | `git fetch origin` before `git worktree add`, as step 1 says |
| `greploop` reports `blocked` or `no_response` | Greptile out of credits, billing problem, or not installed | Stop looping; get a reviewer that is not the author, and report it as such |

## Limits

- **The score is rented.** Greptile Pro is $1/credit: base review 1 credit, Plus 3, Apex 10, with 100 free credits for two weeks. A five-cycle base loop is about $5 per PR, an Apex loop about $50. Nothing in the workflow works without an account.
- **The flagship evidence path is dead out of the box here.** `doctor` exits 1 on this Mac: no `ass` filter, no capturable source. Annotated video needs a GUI desktop plus a specific ffmpeg build.
- **No default image host.** `before-and-after` needs `IMAGE_UPLOAD_COMMAND` pointed at something you run, because 0x0.st stopped accepting uploads.
- **Team scale is unproven.** Isolation is one worktree per agent per task, and the overlap check is a human read of `gh pr list` plus `gh pr diff --name-only`. There is no lock. The author's own note admits worktrees do not isolate dev-server ports or a shared database.
- **No CI.** The loop runs from a developer machine with an authenticated `gh`, so nothing stops a human or agent from skipping it. The pytest suite exercises synthetic recorder input and local API fixtures; it does not run a live review.
- **Preference dressed as process.** The 1,000-changed-line ceiling is arbitrary. The "if yes / if no" reply shape and the swap-out-inside-names rule are writing preferences, useful but not gates. `stageshow` makes mock product screenshots for marketing and has nothing to do with shipping code.
- **One author.** 42 of 43 commits are Michael Shimeles, six months of history, one external contributor.

## The step-to-mechanism map

| Step | Skill | What it enforces | Exact mechanism | Hermes equivalent today |
|---|---|---|---|---|
| Isolate | `new-feature` | Never build on `main`; one branch per task | `git worktree add … -b agent/<task> origin/main`, then `git branch --show-current` must print the branch | Kanban `workspace_kind: worktree` + `HERMES_KANBAN_BRANCH` gives one branch per task. No PR-overlap check — that is a gap |
| Isolate | `check_pr.py` | Decides if an existing PR may be touched | 181-line Python, five verdicts (`take_over`, `continue`, `update_first`, `leave_alone`, `new_branch`), fails closed to `leave_alone` + exit 1 | Nothing. Kanban has `blocked`/`needs_input`, which is coarser |
| Build | `code-structure` | Shared mechanics live in services, policy in actions | Prose checklist plus a migration rule: extract one block, replace one caller, verify, then migrate | `rajat-build-patterns`, `nextjs-api-patterns`, `mastra-agent-architecture` already carry the conventions |
| Prove | `evidence-driven-testing` | Failure recorded before the fix, success after | `evidence.py` (1358 lines) records FFmpeg video, burns annotations in with the `ass` filter, writes `evidence.mp4` + `report.md` + `manifest.json`; headless path uses numbered captures and `assertions.md` | `old-coder` (evidence-first gauntlet), `dogfood`, `production-release-verification`, and the byte validator. Ours is terminal-shaped, not video |
| Ship | `before-and-after` | A visible change shows before and after | Wraps `@vercel/before-and-after`, uploads via `IMAGE_UPLOAD_COMMAND`, prints a PR table | Chrome headless `--screenshot` plus `local-html-to-image` |
| Ship | `greploop` | Review converges or stops honestly | `github_review.py` posts one trigger per attempt, `wait` rejects stale scores, rebuilds freshness from `commit_id` / last-reviewed-commit, 10-cycle default cap, four "cannot review" states | `ai-code-review-gate` plus the Kanban review lane (`kanban_request_review` / `request_changes`). No numeric threshold, no plateau rule |
| Any text | `unslop` | Strip AI tells from anything a person reads | 80-line pattern list plus a self-audit that asks what makes the text read as machine-written | `web-copy-style` |
| Done | `AGENTS.md` | A ship is finished only when every checklist line holds | Nine-item `[ ]` list, each tied to an artefact | `check-byte.mjs`, `story-completion-checklist`, `local-delivery-gates` |
| Multi-agent | `AGENTS.md` | No commits to `main`, no force-push, no touching another agent's worktree | Prose rules plus `--force-with-lease` on your own branch only | Kanban workspace isolation. No force-push rule — a gap |

## Direct answers

**Does 5/5-or-stop fix a review loop that never converges?** Partly, and not the way the README implies. What converges is the cap plus the honesty rule, not the number. `SKILL.md` states that a 5/5 can arrive with unresolved comments, so the completion test is two conditions joined by AND: score 5/5 *and* zero unresolved actionable findings. A score alone is a moving target a reviewer can satisfy while leaving work behind.

For a SPEC review the equivalent is a fixed rubric rather than a score out of five. Six yes/no checks on the spec, all six required, plus three stop conditions:

| Element | Code version here | Spec-review version |
|---|---|---|
| Threshold | 5/5 and no unresolved actionable findings | 6/6 rubric items pass and no blocking finding open |
| Freshness | Score must belong to the current head; stale checks rejected | Verdict carries the spec's content hash; a verdict on an older hash is discarded |
| Cap | `--max-iterations`, default 10 | 3 rounds |
| Terminal states | `blocked`, `no_response`, timed out | Reviewer unavailable, spec unchanged since last round, revisions exhausted |
| False positive | Fix or record the reason plus supporting evidence | Same: waive with a written reason, never silently |
| Honesty | Report the real score and the remaining work | Report the real item count and the open findings |

One thing this repo lacks and the spec loop needs: a plateau rule. Two consecutive rounds whose blocking-finding set is identical means the loop cannot converge by editing, and it should escalate to Rajat instead of spending round three.

**What to adopt this week, and the smallest change.** Two mechanisms: freshness binding and the plateau stop. Smallest change to the spec-loop critic: make it emit JSON instead of prose, with `revision_hash`, `rubric` (six booleans), and `blocking_findings` (each with a stable `id`, the quoted line, and the required fix). The loop then refuses any verdict whose `revision_hash` is not the current spec hash, and after two rounds with an unchanged id set it stops and hands over the diff of what was tried. That is a contract change, not a new skill.

**Service-layer rule for the Next.js products.** It does not conflict, and it is not the gap. Our products already split route handlers from `lib/`. In Mastra terms the mapping is direct: workflow steps are the orchestration layer, tools are the service layer. The rule's own escape hatch agrees — "avoid extraction that adds indirection without a concrete benefit". Worth reading, not worth importing as a new skill.

**Licensing, file by file.** No top-level `LICENSE`, so the repo as a whole is all rights reserved.

| Path | Licence | Commercial reuse |
|---|---|---|
| `greploop/`, `greploop-apps/` | MIT, © Greptile AI | Copy freely, keep the notice |
| `unslop/` | MIT, © Lauren Tan | Copy freely, keep the notice |
| `before-and-after/` | PolyForm Shield 1.0.0, © James Clements | Source-available, not open source. Clause 1 forbids using it to provide a competing product or service. Using it on your own pages is fine; shipping it inside a product that competes is not |
| `new-feature/`, `code-structure/`, `evidence-driven-testing/` | none | No permission granted. Re-implement the ideas, do not copy the text or the scripts |
| `stageshow` | not in this repo | Check benjitaylor/skills upstream |

## Where we'd use it

- **JobLine spec review.** The critic in the jobline-lead-desk pipeline currently returns prose, so a second pass can accept a stale judgement. Revision-hash binding plus the plateau stop is the smallest fix, and it is the one that ends ping-pong at round three instead of round eight.
- **The desks and the kanban factory.** The review lane already has `request_changes`; adding the plateau rule turns a coder/reviewer loop into an escalation with "here is what was tried", which is what Rajat asked for.
- **Not the evidence recorder.** This Mac has no `ass` filter and the byte pipeline already proves claims with terminal output. Adding a video dependency buys nothing for LinkVault or JobLine.
- **Not `before-and-after`.** PolyForm Shield makes it wrong for anything Rajat sells, and Chrome headless covers the same need.

## Verdict

Watch. The workflow is a considered formalisation of what Rajat already does, and two mechanisms are genuinely better than ours: freshness binding and a cap that cannot be raised by the agent. The stack itself is one person's setup, tied to a paid bot, with three of seven skills unlicensed.

**This week:** write the spec-critic JSON contract with `revision_hash`, six rubric booleans, and stable finding ids, and make the loop reject stale hashes and stop after two unchanged rounds.

## Evidence

- `git clone https://github.com/michaelshimeles/rstack.git` → commit `02c75ca` "Upload PR images through your own image host (#28)", 43 commits, 34 files, HEAD dated 2026-12-24.
- Read in full: `AGENTS.md` (186 lines), `README.md`, `greploop/SKILL.md` (106), `new-feature/SKILL.md` (120), `code-structure/SKILL.md` (131), `evidence-driven-testing/SKILL.md` (326), `greploop/references/github.md` (84), `greploop-apps/SKILL.md` (27), `unslop/SKILL.md` (80), plus the head of `check_pr.py` and `github_review.py --help`.
- `git rev-list --count HEAD` → `43`; `git shortlog -sn` → 42 commits by Michael Shimeles, 1 by Andrew Qu.
- Isolate ran for real in `/tmp/rstack-hands-on-2`: seed repo → bare origin → `git worktree add` → `git branch --show-current` printed `agent/user-auth-0816a`, `git worktree list` printed two entries.
- Prove ran for real on a one-line change (`Hello, Agent` → `Hello, agent`): fresh failure captured, fix applied, pass captured, three files in `.artifacts/greet-fix/`, all untracked by git.
- `python3 evidence.py doctor` → exit 1, `platform: darwin`, `ffmpeg: ok`, `libx264: ok`, `ass_filter: missing`, `ready: no`, `capture_ready: no`. Confirmed independently: `ffmpeg -filters | grep -w ass` → `no ass filter in this ffmpeg build`.
- `python3 check_pr.py 42` in the throwaway worktree → `{"verdict": "leave_alone", "why": ["could not check the PR: gh pr view: none of the git remotes ... point to a known GitHub host"]}`, exit 1. Fails closed.
- Machine: Mac mini, macOS 26.7.3, `git 2.50.1`, `Python 3.13.12`, `node v22.23.2`, `gh` authenticated as `rajataijarvis-coder`.
- **NOT RUN:** the Greptile review loop end to end. It needs Greptile installed on a GitHub repo this account can trigger, which the rstack repo is not. Stop-condition logic was read from `greploop/SKILL.md` and `greploop/references/github.md` instead, quoted above.
- **NOT RUN:** the annotated screen recording. `doctor` reports `capture_ready: no` on this machine, and the `ass` filter is absent, so the video path cannot start here.
- **NOT RUN:** `npx skills add michaelshimeles/rstack`. Skills were read from the clone; nothing was installed into a profile.
- Greptile pricing read from `https://www.greptile.com/pricing` on 2026-12-25: Pro $1/credit, base review 1 credit, Plus 3, Apex 10, 100 free credits for two weeks.
