---
published: true
published_at: 2026-12-27
published_url: https://linkvault-five-alpha.vercel.app
title: t3os — a personalised Ubuntu that erases a spare PC and hands it to agents (read-only)
url: https://github.com/pingdotgg/t3os
type: repo
tags: [agent-runtime, ubuntu, headless, computer-use, homelab, t3-code, ggt-fleet]
status: read-only
verdict: skip
date: 2026-12-27
hands_on: false
time_to_complete: "~20 min of reading · 30-60 min to install, not run here"
cost: "free software (MIT); it erases a spare amd64 PC of 128 GB or more"
os: "the box: amd64 only, ARM does not work · setup runs from macOS or Linux"
licence: "MIT for the scripts; it installs Ubuntu 26.04, Claude Code, Codex, Chrome and Tailscale under their own terms"
---

## At a glance

A build tool that bakes a personalised Ubuntu 26.04 Server installer onto a USB stick; the stick erases one spare amd64 PC and leaves a machine where agents run without permission prompts and each session gets its own virtual screen.

The important thing is the security model, not the tooling: the sandbox is the whole machine, so every credential, repo and account that lands on it is one agent mistake away from anything else on it.

| | |
|---|---|
| Time to complete | ~20 min to read this; 30-60 min to install, mostly waiting |
| Cost | free; the real price is a spare PC with 128 GB or more |
| Runs on | a spare amd64 PC, 8 GB RAM, 64 GB disk minimum. No ARM, no VPS |
| Needs admin rights | yes — it erases the target disk and a USB stick |
| Version read | Alpha 0.0.8, commit `d40d76f`, published 2026-12-27 01:32 UTC |
| Installed here | no. Read-only study on request |

## What it is

Three plain nouns. First, about 100 shell scripts in `stick/` that download the Ubuntu ISO plus a 1.2 GB package layer, inject your settings, and produce a per-owner ISO. Second, an Ubuntu `autoinstall.yaml` profile that wipes the largest internal disk and copies a `root/` tree onto it. Third, roughly twenty files that land on the installed system: systemd units, a per-session screen daemon, an nftables ruleset, an `AGENTS.md`, and passwordless sudo.

It is not a Linux distribution, not a container image, not a hypervisor, and not a VPS image. The author's own line is that it is a bunch of hacks on top of Ubuntu 26.04.

## Why it exists

The author read months of agent logs on normal laptops and desktops and concluded the model was rarely the fault: the machine was. A normal computer expects a person in front of it to type passwords, click prompts and look at the screen, while the agent works at 3 a.m. with nobody there.

It is for people with a spare PC who never intend to use that PC as a PC. The README turns away everyone else in four sentences: one computer, wanting to look at the machine, wanting something maintained externally, or wanting an actual OS.

He claims it cut machine-caused agent errors by "about 70%" against his Macs. That number is his, from his own six machines, and there is no measurement in the repo behind it.

## Before you start

This study needed nothing beyond what is already on the machine. Proof commands and the versions they printed here:

| Need | Why | Proof |
|---|---|---|
| `curl` | fetch the repo's markdown without cloning | `curl --version` → `curl 8.7.1` |
| network | GitHub raw and the releases API | `curl -sS -o /dev/null -w '%{http_code}' https://raw.githubusercontent.com/pingdotgg/t3os/main/README.md` → `200` |

If you were going to install it, the README's own list applies, and none of it was tested here:

| Need | Detail |
|---|---|
| Spare PC | 64-bit Intel or AMD, 8 GB RAM, 128 GB disk. 256 GB better. Tested on Mini PCs and servers, not laptops or Intel Macs |
| USB drive | 8 GB or more, and it gets erased |
| Setup computer | Mac or Linux with ~10 GB free. Windows through WSL2 is documented and untested on a real PC |
| Account | Claude or ChatGPT subscription, or an API key |
| Optional | Tailscale, to reach the box from anywhere |

## Step 1 — Fetch the README without cloning anything

Every claim below comes from the repo's own markdown, pulled over HTTPS. No clone, no install.

```bash
curl -sS -o /tmp/t3os-readme.md -w 'http=%{http_code} bytes=%{size_download}\n' https://raw.githubusercontent.com/pingdotgg/t3os/main/README.md && wc -l /tmp/t3os-readme.md
```

What you should see:

```text
http=200 bytes=16944
     354 /tmp/t3os-readme.md
```

**Worked if:** you get `http=200` and a 354-line file, so later greps are reading the release the note was written against.

## Step 2 — Read the failure table it claims to fix

`docs/why.md` is the argument, and it is one table. This prints the table without the headings:

```bash
curl -fsSL https://raw.githubusercontent.com/pingdotgg/t3os/main/docs/why.md | head -26 | tail -14
```

What you should see:

```text
| On a normal computer | On t3os |
|---|---|
| A tool is missing. The agent uses a worse one, or skips the step, and may not tell you. | Many dev tools are there from the start. The agents get a note: if a tool is missing, install it. |
| `sudo` asks for a password. The agent gives up. | `sudo` needs no password. |
| The machine has no screen, or the agent cannot find it. It changes an app that it never sees. | Each agent session gets a private screen on demand, with tools to look, click and type. You can watch and take over. |
| Two agents share one screen and move the same mouse. | Each session has its own screen, mouse and keyboard. |
| The laptop goes to sleep and the work stops. | Sleep is off. |
| The machine crashes at night and waits for a person. | It restarts after a crash or a hang. The disk asks for no password, and T3 Code starts without a login. |
| Each task has its own copy of the project. The copies fill the disk. | Projects, caches and worktrees share one XFS volume. Tools can link files or make copies that share space. T3 Code's data has its own volume, so a full disk does not stop it. |
| `/tmp` is in memory and gets full. | `/tmp` is on the disk. |
| Browsers and Electron apps do not start, because Ubuntu blocks their sandbox. | The block is off. |
| Dev servers fail because the system allows too few watched files. | The limits are higher. |
| A command works on one machine and fails on the next, because the shell or the tools differ. | Every shell is Bash, and plain SSH finds the same tools. |
```

**Worked if:** eleven rows, each pairing a named failure with a mechanism. That table plus `stick/README.md` is the whole product; there is no firmware, kernel patch or scheduler in this repo.

The mechanisms behind the rows, in the repo's own files:

| Claimed failure | Mechanism in the repo |
|---|---|
| Missing tool | Package layer brings Ubuntu, GitHub CLI and Tailscale packages onto the stick; first boot installs Node, Python, Go, Rust, Chrome, Chromium, ripgrep, ffmpeg, tmux and ~20 more. `AGENTS.md` tells the agent to install anything else |
| `sudo` password | Passwordless sudo for the login user, set by `stick/late.sh` |
| No screen to look at | `t3os-space` daemon starts one X display per session, `:100+N`, VNC on `5910+N`, plus a `desktop` MCP server with look, click and type tools. Screen is 1440x900, dark, panels at the bottom |
| Parallel agents fighting | Separate display, separate Chrome profile, separate tmux, per-screen memory cap of 6 GB RAM and 1 GB swap |
| Sleep and night crashes | Sleep off, restart after kernel crash and hardware hang via `/etc/sysctl.d/90-t3os.conf`, plus a kernel-crash check at each start |
| Shared copies fill the disk | One XFS `/home` with no intermediate mounts, so hard links and reflinks work; T3 Code data on its own LVM volume |
| Browsers blocked by AppArmor | Unprivileged user namespaces allowed, which stock Ubuntu blocks |

## Step 3 — Read what it does to the disk

The storage layout decides how much of the machine you actually get. This prints the table and the notes under it:

```bash
curl -fsSL https://raw.githubusercontent.com/pingdotgg/t3os/main/stick/README.md | head -120 | tail -16
```

What you should see:

```text
| Mount | Contents | Size |
|---|---|---|
| `/` | Ubuntu and `/tmp` | Up to 100 GiB, ext4 |
| Swap | More room when memory is full | 32 GiB or the size of the RAM, whichever is larger, but at most an eighth of the disk |
| `/var/lib/t3` | `~/.t3/userdata` and `~/.t3/runtime` | A quarter of the rest, from 32 to 128 GiB, XFS |
| `/home` | Projects, worktrees, caches and agent data | Everything else, XFS |

- `/home` gets about 44 GB on a 128 GB disk, 74 GB on 256 GB, and 248 GB on 500 GB.
- T3 Code's database has its own volume, so a full `/home` cannot stop it. With
  less than 64 GiB left after swap, it stays on `/home`.
- Everything else is on one mount, because hard links do not work across mounts.
- If `/home` cannot mount, the PC still starts, and SSH uses a copy of the home
  folder on the root volume. The first login can then take 3 minutes.
```

**Worked if:** you can see the arithmetic. A 128 GB box gives agents about 44 GB, so the 128 GB in the README minimum is the floor, not a comfortable size.

The rest of the machine-level cost, all stated in `docs/security.md` and `docs/daily-use.md`:

| Area | What it does |
|---|---|
| Disk | Erases the largest internal SSD. Refuses to run the ERASE path if more than one internal disk is attached |
| Access | SSH with your key only, password login off. A cloud-init file that allowed passwords was a real bug, fixed in 0.0.5 |
| Firewall | nftables in `/etc/t3os/firewall.nft`. Blocks new internet connections to every port an agent opens, trusts private subnets, so office neighbours can reach agent servers |
| Screens | VNC listens on the box and the tailnet, one 8-character password opens every agent screen |
| T3 Code | Port 3773 accepts devices on the LAN and tailnet with a pairing code; on the LAN that traffic is plain HTTP |
| Telemetry | One anonymous `t3os.install_completed` ping to `ingest.t3.codes` after first boot, off with `T3OS_INSTALL_PING=0` or `DO_NOT_TRACK=1`; one GitHub release check a day per session; optional `t3os feedback`, which an agent may send after showing you the text |
| Credentials | Wi-Fi password, a Claude token or proxy key, and a Tailscale key are copied to the stick and to the box, and the DISK IS NOT ENCRYPTED. Logins sit as plain files in the home folder |
| Power | Sleep off, CPU at full speed, restarts after a crash. Firmware "restore on AC power loss" is left to you |

## Step 4 — Read the list of what it does not do

The README's status block is the honest part, and it is short:

```bash
curl -fsSL https://raw.githubusercontent.com/pingdotgg/t3os/main/README.md | head -136 | tail -21
```

What you should see:

```text
- **t3os updates only with your yes.** An agent tells you about a new release and
  [updates the PC](docs/daily-use.md#updates) if you agree. The disk layout stays.
- **No rollback.** An update saves the files that it changes. If an agent breaks the
  system, you repair it or install again.
- **No backup.** Push your work to Git. Everything else is on one disk.
- **No VPS.** The installer needs a network that gives out addresses (DHCP). Many rented
  servers do not have one, and then the first start waits forever.
- **The firewall trusts your own network.** People in the same office or house can open a
  server that an agent starts. [Open a port or turn it off](docs/security.md#the-firewall)
- **No disk encryption.** Whoever takes the PC can read the logins on it.
- **One disk.** The installer picks the largest internal SSD. It never picks a USB drive.
  Disconnect all other disks. ERASE does not start while there is more than one. Before
  you connect an old one again, read
  [this catch](#the-pc-does-not-start-with-a-disk-from-an-older-ubuntu).
- **Wi-Fi needs a normal password.** Networks with a login page do not work.
- **First boot downloads the newest version of each tool.** If one download fails,
  the PC says so on its screen.
```

**Worked if:** you count four "no" items in the first six lines — no rollback, no backup, no VPS, no encryption. Those are the four things a client-facing deployment needs most.

Updates are not a package manager. An agent on the box reads the release notes, compares them with the box, and applies the parts that fit, keeping your settings. `/var/lib/t3os/backup` holds the files it replaced, and `/var/lib/t3os/history.jsonl` records each event. Nothing restarts without asking.

## Step 5 — Pin the version you are reading about

Releases are frequent and the docs move with them, so pin the commit before trusting any sentence above:

```bash
curl -fsSL https://github.com/pingdotgg/t3os/releases/latest/download/VERSION
```

What you should see:

```text
version=0.0.8
stage=alpha
commit=d40d76f0d684dceb67251a382da00bfffab57d78
```

**Worked if:** `version=0.0.8` and a 40-character commit. Anything else means a newer release, so re-read `README.md` and `stick/README.md` before quoting this note.

## Step 6 — Check whether it is required for T3 Code

T3 Code is the same author's control plane, already in the vault. The install puts it on the box, so the question is whether the box is required:

```bash
curl -fsSL https://raw.githubusercontent.com/pingdotgg/t3os/main/setup/PLAYBOOK.md | grep -n 'skip this if the user does not use it'
```

What you should see:

```text
514:- **T3 Code:** skip this if the user does not use it. `ssh <name>`, then `claude` or
```

**Worked if:** you get that line, which makes T3 Code optional on the box. The dependency runs the other way: t3os ships and configures T3 Code, and T3 Code does not need t3os. We ran T3 Code from source on this Mac mini on 2026-12-25, on arm64, with no t3os anywhere.

## Checkpoint

One command pair proves the note is aimed at the current tree and not at a stale tag: the commit inside the release must equal the head of `main`.

```bash
curl -fsSL https://github.com/pingdotgg/t3os/releases/latest/download/VERSION | grep commit; curl -sSL https://api.github.com/repos/pingdotgg/t3os/commits/main | grep -m1 '"sha"'
```

What you should see:

```text
commit=d40d76f0d684dceb67251a382da00bfffab57d78
  "sha": "d40d76f0d684dceb67251a382da00bfffab57d78",
```

A broken result is two different hashes, which means the release lags `main` and the installed system differs from the docs you read, or a 404, which means the release asset was rebuilt or removed.

## When it goes wrong

Documented failures from the README's "Known catches" and the playbook. None of these were hit here, because nothing was installed.

| Symptom | Cause | Fix |
|---|---|---|
| Installs on an empty disk only, yellow screen `DISK-NOT-EMPTY` | Disk has partitions; ERASE needs a keypress during the 5-second countdown, and refuses when more than one internal disk is attached | Disconnect extra disks, restart, pick ERASE |
| First boot hangs forever on a rented server | No DHCP, so the network step never completes | Not supported. A VPS is out of scope until upstream changes it |
| PC restarts itself, kernel error about `mt7925_mac_sta_poll` | MediaTek MT7925 Wi-Fi driver bug in Linux 7.1+ | Move `/etc/t3os/wifi.yaml` aside and use Ethernet; the upstream fix is in no release |
| Browser will not start inside `bwrap`: `No usable sandbox!` | Ubuntu's AppArmor profile blocks unprivileged user namespaces inside a nested sandbox | Run the browser outside `bwrap`, or disable the `bwrap-userns-restrict` profile |
| `modinfo nvidia` says module not found | Kernel moved before its NVIDIA modules | Install `linux-modules-nvidia-620-open-generic` with the driver, or boot Linux 7.0 |
| Box disappears from the tailnet after 180 days | Tailscale key expiry is on by default | Disable key expiry in the admin console, or `tailscale up --operator=$USER` from the LAN |
| `apt-get update` fails and names `stonking` after July 2027 | Ubuntu 26.10 archive removed; the kernel pin still points at it | Delete `/etc/apt/sources.list.d/t3os-kernel.sources` and the preferences file |
| Agent broke the system | No rollback and no snapshots | Restore files from `/var/lib/t3os/backup`, or reinstall. Package updates are not covered |

## Limits

- **Architecture.** amd64 only. ARM does not work, which rules out the Mac mini, every Apple laptop, and most cheap ARM boards.
- **No VPS.** The installer needs DHCP, so the deployment shape that matters for client work is explicitly unsupported.
- **No encryption, no backup, no rollback.** The disk is readable by whoever takes the box, and a full restore means a reinstall.
- **One disk, one machine.** No clustering, no second-disk install path except a manual LVM `pvmove` documented in the playbook.
- **Shared UID.** Every agent runs as your user with passwordless sudo, so one agent can read another's tokens and repos. The security doc says this plainly and asks you to keep private accounts off the box.
- **Agent-started servers have no job manager.** `nohup` and `&` behave as badly there as anywhere; the author lists it as unsolved.
- **Maturity.** Created 2026-12-21, version 0.0.8 six days later, 54 open issues, releases roughly daily, 1,465 stars, 109 forks. The README opens with an apology for the issues.
- **Upstream will not take your features.** `CONTRIBUTING.md` closes feature PRs, bans a second way to do anything, and caps outsiders at 3 open PRs. If you need a change, you fork and own it.
- **Tool drift.** First boot installs Claude Code, Codex and Chrome from their vendors' sites, and the repo states it does not check what is in them.

## Where we'd use it

Not for JobLine. Lead extraction, quoting and the lead desk are text and API work, and `jobline-lead-desk` already runs on a VPS where Docker, Traefik and one database per client give isolation between clients that t3os cannot give on a single box.

Not for ggt-fleet. That console is staff-facing and multi-tenant; a per-client VPS with a container boundary stays the cheaper, more auditable answer, and a t3os box would be a fifth machine class to patch, back up and key-manage with no backup or encryption story.

The one honest opening is computer-use: if a GGT or JobLine demo ever needs an agent to drive a trade site's real form, screenshot the evidence and keep a session alive between stops, then a t3os box on a spare mini PC is the shortest documented path to that, per-session screens included. The blocker is hardware, not software: this Mac mini is arm64, and ARM does not work.

For the ESP32 and firmware work, a t3os box would be an expensive build runner. A Linux VM on the Mac does the same job and can be snapshotted.

## Verdict

Skip. It solves a real problem — unattended agents on a machine you do not use — but it solves it by erasing hardware, and the three things his fleet depends on (arm64, VPS installs, a rollback or backup path) are the three it does not have.

**This week:** do nothing and buy nothing. Keep T3 Code as the control plane, and only revisit t3os if a client asks for a computer-use agent, at which point test it in the documented VM on an amd64 host first.

## Evidence

Read on 2026-12-27 on the Mac mini (macOS 26.7.3, arm64), with `curl 8.7.1` and `node v26.15.1`. Nothing was installed, flashed, virtualised or executed from this repo, per the task instruction.

Files read, all at commit `d40d76f` / Alpha 0.0.8:

| File | Lines | Read |
|---|---|---|
| `README.md` | 354 | fully |
| `setup/PLAYBOOK.md` | 638 | sections 1-13 plus Windows |
| `docs/why.md` | 66 | fully |
| `docs/security.md` | 169 | fully |
| `docs/daily-use.md` | 226 | fully |
| `stick/README.md` | 280 | fully |
| `CONTRIBUTING.md` | 118 | fully |
| `VERSION` | 3 | fully |
| `docs/setup-by-hand.md` | 238 | downloaded, skimmed for the VM path only |
| all 8 release notes v0.0.1 to v0.0.8 | — | first ~1,500 characters each |

Commands run, in order:

```text
curl -sS -o /tmp/t3os-readme.md -w 'http=%{http_code} bytes=%{size_download}\n' https://raw.githubusercontent.com/pingdotgg/t3os/main/README.md  -> http=200 bytes=16944
wc -l /tmp/t3os-readme.md  -> 354
curl -fsSL https://raw.githubusercontent.com/pingdotgg/t3os/main/docs/why.md | head -26 | tail -14  -> 11-row table quoted in Step 2
curl -fsSL https://raw.githubusercontent.com/pingdotgg/t3os/main/stick/README.md | head -120 | tail -16  -> storage table quoted in Step 3
curl -fsSL https://raw.githubusercontent.com/pingdotgg/t3os/main/README.md | head -136 | tail -21  -> limits list quoted in Step 4
curl -fsSL https://github.com/pingdotgg/t3os/releases/latest/download/VERSION  -> version=0.0.8, stage=alpha, commit=d40d76f0d684dceb67251a382da00bfffab57d78
curl -fsSL https://raw.githubusercontent.com/pingdotgg/t3os/main/setup/PLAYBOOK.md | grep -n 'skip this if the user does not use it'  -> 514
curl -sSL https://api.github.com/repos/pingdotgg/t3os | grep -E '"(description|created_at|stargazers_count|open_issues_count|forks_count)"'  -> created 2026-12-21T09:14:37Z, 1465 stars, 109 forks, 54 open issues
curl -sSL https://api.github.com/repos/pingdotgg/t3os/commits/main | grep -m1 '"sha"'  -> d40d76f0d684dceb67251a382da00bfffab57d78
curl -sSL https://api.github.com/repos/pingdotgg/t3os/releases  -> tags v0.0.1 to v0.0.8, assets t3os.tar.gz (0.3 MB) and t3os-packages.squashfs (1204.5 MB)
```

**Not run, and why:** the README install command, `stick/build.sh`, `stick/flash.sh`, `tests/vm-install.sh`, and any `t3os`, `t3`, `claude` or `codex` command on a box. The task was explicit: understand it, do not install it. No VM was built either, so the VM-only claims in the README (44 GB of `/home` on a 128 GB disk, the 70% error reduction, screen behaviour) are the author's numbers, not measurements.

Assumed: that the GitHub API and raw text served the same commit as the release, which the Checkpoint equal-hash test supports; and that "our Mac mini is arm64" matters, from `uname -m` → `arm64`.
