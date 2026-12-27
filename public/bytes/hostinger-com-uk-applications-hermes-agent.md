---
published: true
published_at: 2026-12-26
published_url: https://linkvault-five-alpha.vercel.app
title: Hostinger — Hermes Agent one-click hosting
url: https://www.hostinger.com/uk/applications/hermes-agent
type: product
tags: [hosting, vps, hermes-agent, deployment, pricing]
status: partial
verdict: watch
date: 2026-12-26
hands_on: true
time_to_complete: "~20 min"
cost: "free locally · £95.76 prepaid for the VPS"
os: "any (Docker)"
licence: "unknown"
---

## At a glance

A Hostinger sales page for a VPS template that deploys Hermes Agent in one click. The important
part is that the click wraps the official `nousresearch/hermes-agent` Docker image, so you can
have the identical agent running locally in six commands without buying anything.

| | |
|---|---|
| Time to complete | ~20 min |
| Cost | free locally; £95.76 prepaid for 24 months of VM 1 |
| Runs on | any host with Docker (verified on macOS arm64) |
| Needs admin rights | only to install Docker |
| Version tested | image `v1.1.1 (2026.9.24)`, digest `sha256:ddd4943c` |
| What was not tested | the Hostinger VPS itself, Traefik, AI Router credits |

## What it is

Hostinger sells two things under one brand: a **self-hosted** VPS where their Docker Catalog
deploys the official Hermes image for you, and a **Managed Hermes** subscription where they also
run the updates and backups. This byte is about the first one, because it is the part you can
reproduce, price and audit.

The claim worth testing is "one-click". The click is a Hostinger console action, but the
container it produces is public and unmodified, which makes the whole thing verifiable from a
laptop. That is what the steps below do.

## Why it exists

The seller's problem: the people who want an always-on agent are often the people least willing
to run a Linux box. Hermes already installs in one command on a server, but that command assumes
an SSH session, a provider key and a decision about isolation.

Hostinger's answer is a catalog entry with a form in front of it: pick a plan, type an admin
password, paste one API key, press Deploy. They also pre-fill their own AI Router key and
Oxylabs credits, so a buyer never leaves the Hostinger account. The audience is split down the
middle in their own FAQ — beginners get Managed, developers get the VPS.

Treat the page as an advert with a price list, not as documentation. The documentation is two
separate knowledge-base articles, and they do not always match the image you get.

## Before you start

| Requirement | Install | Prove it |
|---|---|---|
| Docker Engine or Desktop, 24+ | `brew install --cask docker` or docs.docker.com | `docker --version` |
| ~2 GB free disk | — | image is 1.38 GB compressed, ~4 GB unpacked |
| A model provider key | — | `hermes setup` inside the container asks for it |
| `curl` | built in on macOS and Linux | `curl --version` |

You do not need a Hostinger account, a VPS or a card for any step in this note. If you later buy
the VPS, the only difference is that Hostinger runs step 5 for you in Docker Manager.

## Step 1 — Pull the exact image the template deploys

The page never names an image. The support article does: the container plus Traefik, started from
Docker Manager → Catalog. The image itself is `nousresearch/hermes-agent`.

```bash
docker pull nousresearch/hermes-agent:latest
```

What you should see:

```text
Digest: sha256:ddd4943cdf27b97202d3d045490bc4413cddfffd7d91ba7b04f06964b977ec6f
Status: Downloaded newer image for nousresearch/hermes-agent:latest
docker.io/nousresearch/hermes-agent:latest
```

**Worked if:** the digest matches, or you note the digest you got — `latest` moves, so record it.

## Step 2 — Confirm the version and the install method

Hermes reports how it was installed. A container install is package-owned, which decides how you
update it later.

```bash
docker run --rm nousresearch/hermes-agent:latest hermes --version
```

What you should see:

```text
Hermes Agent v1.1.1 (2026.9.24) · upstream 4f198968
Install directory: /opt/hermes
Install method: docker
Python: 3.14.9
OpenAI SDK: 2.54.0
```

**Worked if:** the last four lines appear after the s6/skill-sync noise. The image is ahead of the
desktop release on my machine (v0.20.4), so do not assume the two match.

## Step 3 — Create the data volume and see what lands in it

Everything you would back up lives in `/opt/data`. The template mounts a host directory there;
this step proves what the mount actually holds.

```bash
DATA_DIR=$(mktemp -d /tmp/hvps.XXXXXX) && echo "$DATA_DIR"
docker run --rm -v "$DATA_DIR:/opt/data" nousresearch/hermes-agent:latest hermes --version
ls -a "$DATA_DIR"
```

What you should see:

```text
.env
SOUL.md
audio_cache
backups
cache
config.yaml
cron
home
hooks
memories
pairing
plans
platforms
plugins
sessions
skills
```

**Worked if:** `config.yaml` and `.env` exist. That pair, plus `memories/`, `skills/` and `sessions/`,
is the entire state of the agent — the backup unit for a VPS.

## Step 4 — Turn on the web console and put a sign-in on it

The page sells an "AI Web Console". In the current image that is the gateway Webapp, default port
9120, and any bind beyond loopback demands authentication. Set both here.

```bash
docker run --rm -v "$DATA_DIR:/opt/data" nousresearch/hermes-agent:latest hermes config set webapp.host 0.0.0.0
docker run --rm -v "$DATA_DIR:/opt/data" nousresearch/hermes-agent:latest hermes config set webapp.port 9120
printf 'pick-a-long-passphrase\n' | docker run -i --rm -v "$DATA_DIR:/opt/data" nousresearch/hermes-agent:latest hermes webapp password --username admin --password-stdin
grep -A4 '^webapp:' "$DATA_DIR/config.yaml"
```

What you should see:

```text
webapp:
  enabled: true
  host: 0.0.0.0
  port: 9120
dashboard:
  basic_auth:
    username: admin
    password_hash: scrypt$16384$8$1$...
```

**Worked if:** `host`, `port` and a `password_hash` are all present. The password is never stored
in plaintext and never passed on the command line.

## Step 5 — Run the gateway as the container command

`gateway run` is the always-on mode the image is built for. Run `hermes webapp` as the container
command instead and it prints a one-use link, exits, and s6 restarts the container forever.

```bash
docker run -d --name hvps-gw --restart unless-stopped -v "$DATA_DIR:/opt/data" -p 127.0.0.1:9120:9120 nousresearch/hermes-agent:latest gateway run
sleep 30 && docker logs hvps-gw 2>&1 | tail -6
```

What you should see:

```text
|           Hermes Gateway Starting...                 |
|  Messaging platforms + cron scheduler                |
2026-12-26 06:52:22,978 WARNING gateway.control_socket: Control socket cannot be used in /opt/data
```

**Worked if:** the gateway banner appears and `docker ps` shows the container up, not restarting.
The control-socket warning is expected on a bind mount and does not stop the gateway.

## Step 6 — Sign in to the console through the API

A 302 to `/login` proves a gate exists. Posting the form proves the console behind it works. The
login page calls `POST /auth/password-login` with a `provider` field the HTML form does not show.

```bash
curl -s -i -c /tmp/hvps-cookies.txt -X POST -H 'Content-Type: application/json' \
  -d '{"provider":"basic","username":"admin","password":"pick-a-long-passphrase"}' \
  http://127.0.0.1:9120/auth/password-login | head -8
curl -s -b /tmp/hvps-cookies.txt -o /tmp/hvps-app.html -w 'app http=%{http_code}\n' http://127.0.0.1:9120/
```

What you should see:

```text
HTTP/1.1 200 OK
set-cookie: hermes_session_at_...=...; HttpOnly; Max-Age=43200; Path=/; SameSite=lax
set-cookie: hermes_webapp_signin_...=...; HttpOnly; Max-Age=2592000

{"ok":true,"next":"/"}
app http=200
```

**Worked if:** the second call returns 200 and `/tmp/hvps-app.html` has `<title>Hermes</title>`.
Getting 422 with `body.provider Field required` means you left `provider` out.

## Step 7 — Measure the footprint before you pick a plan

The page says Hermes runs on every plan, starting at 1 vCPU and 4 GB. Measure it rather than
trust the table.

```bash
docker stats --no-stream --format '{{.Name}} cpu={{.CPUPerc}} mem={{.MemUsage}}' hvps-gw
docker run --rm -v "$DATA_DIR:/opt/data" nousresearch/hermes-agent:latest hermes doctor 2>&1 | grep -A2 'Command Installation'
```

What you should see:

```text
hvps-gw cpu=0.54% mem=477.5MiB / 7.653GiB (6.09%)
Command Installation
  Hermes command managed by docker (/opt/hermes/libexec/hermes)
  -> Running inside a container - using local terminal backend (docker-in-docker is not configured by default)
```

**Worked if:** idle memory is in the few-hundred-MB range. That fits VM 1 comfortably; browser
automation is the part that pushes it toward the 2-4 GB Hostinger quotes.

## Checkpoint

One command proves the console is alive and gated:

```bash
curl -s -o /dev/null -w 'http=%{http_code} redirect=%{redirect_url}\n' http://127.0.0.1:9120/
```

Expected:

```text
http=302 redirect=http://127.0.0.1:9120/login?next=%2F
```

Broken looks like `http=000` — nothing is listening, either because the container is restarting,
or because the Webapp is still bound to `127.0.0.1` inside the container while you published the
port on the host.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| Container restarts in a loop, port 9120 dead, `http=000` | `hermes webapp` printed its one-use link and exited; s6 restarted the container | use `gateway run` as the container command |
| `http=000` with the port published and the container up | Webapp bound to `127.0.0.1` inside the container, so the published port reaches nothing | `hermes config set webapp.host 0.0.0.0`, then set a password |
| `422 ... body.provider Field required` on the login POST | The console's login endpoint wants a provider, not only credentials | send `{"provider":"basic",...}` |
| `hermes dashboard` prints a deprecation notice | The dashboard was replaced by the gateway Webapp during 2026 | use `hermes webapp`, and ignore any guide pointing at port 9119 |
| `WARNING gateway.control_socket: Control socket cannot be used in /opt/data` | A bind-mounted volume cannot keep a unix socket private | none needed; the gateway serves normally |
| `hermes update` does not move the version | Docker installs are package-owned, so the agent will not update itself | pull a newer image tag, or Hostinger Docker Manager → Update |
| Agent runs commands on the host | `terminal.backend` defaults to `local` | on the VPS the container is the sandbox; setting a nested docker backend fails because docker-in-docker is not configured |

## Limits

- **The page is an advert.** No image tag, no changelog, no upgrade path, no mention that the
  console moved ports. Hostinger's own tutorial still documents `127.0.0.1:9119` for the dashboard,
  which the image now deprecates in favour of the Webapp on 9120. A resold wrapper inherits that lag.
- **The headline price is prepay, not monthly.** £3.99/mo is 24 months paid up front, £95.76 today,
  renewing at £8.99/mo. Every plan on the page is billed that way; shorter terms were not verified.
- **One click is deploy, not configuration.** After the container starts, the setup wizard still
  asks for provider, model and messaging channel. That is the real work and it is unchanged.
- **Traefik, the firewall console and the pre-filled AI Router key are Hostinger-side.** Not run
  here, so not verified. The knowledge base says Traefik is started alongside the container.
- **The managed tier traps data.** Managed and VPS are separate subscriptions; the free one-time
  switch to a KVM 1 VPS does not migrate memory, agents or conversation history, and does not
  reverse. Managed Hermes also cannot connect Hermes Desktop or Bot Mode.

| | Managed Hermes | Self-hosted VPS |
|---|---|---|
| Setup | form in the Hostinger dashboard | Docker Manager → Catalog → Deploy |
| Updates | Hostinger | you, or Docker Manager → Update |
| Provider key | Hostinger AI Router, pre-filled | yours, or their key |
| Desktop / Bot Mode | not supported | works |
| Root access | no | yes |
| Price | same plan table, credits included | same plan table, keys optional |

## Where we'd use it

The fit is the **factory dispatcher and the ggt-fleet staff console**, not the products. Those two
need a Hermes process that survives the Mac mini being asleep: the kanban dispatcher, the cron
jobs and the gateway have to keep running while I am not at the desk. A VM 2 at £5.99/mo prepaid
is cheaper than a second always-on machine and takes twelve minutes to reach the state in step 6.

JobLine does not want this — it is Vercel plus its own Postgres, and a second runtime outside that
pair buys nothing. FrankMate and the academy site are the same story: no always-on agent process,
so no VPS.

The honest version: if the factory stays a weekday, desk-present tool, skip the hosting entirely
and keep running Hermes locally. The VPS buys uptime, not capability.

## Verdict

**Watch.** The hosting is real, cheap and reproducible — the image is the official one and the
console is solid once you know it moved to 9120. What is not there yet is the productised part:
pricing is 24-month prepay, the wrapper's own documentation is already stale, and the managed tier
holds your data hostage between plans.

**This week:** run steps 1-7 locally against `nousresearch/hermes-agent` and write down the digest
you get — do not open a Hostinger cart until the factory actually misses a scheduled run because
the Mac was asleep.

## Evidence

Commands run on 2026-12-26, macOS 26.7.3 on an arm64 Mac mini, Docker 29.2.1 (desktop-linux),
local `hermes` v0.20.4 (2026.8.18) for comparison.

- `docker pull nousresearch/hermes-agent:latest` → `Digest: sha256:ddd4943cdf27b97202d3d045490bc4413cddfffd7d91ba7b04f06964b977ec6f`, manifest lists linux/amd64 and linux/arm64, image size 1,377,133,655 bytes
- `docker run --rm nousresearch/hermes-agent:latest hermes --version` → `v1.1.1 (2026.9.24)`, `Install method: docker`, Python 3.14.9
- `docker run --rm -v /tmp/hvps.0xOfKP:/opt/data ... hermes --version` → created `.env`, `config.yaml`, `cron`, `memories`, `plugins`, `sessions`, `skills`
- `hermes dashboard --help` → printed "is deprecated: the gateway's Webapp (`hermes webapp`) and Hermes Desktop replace it"; default port 9119
- `hermes webapp --help` → `--host` default 127.0.0.1, `--port` default 9120, `webapp.enabled` in config.yaml
- `hermes config set webapp.host 0.0.0.0`, `hermes config set webapp.port 9120` → confirmed in `config.yaml` line 2377
- `printf '...' | hermes webapp password --username admin --password-stdin` → `dashboard.basic_auth` with `password_hash: scrypt$16384$8$1$...`
- `docker run -d --name hvps-gw -p 127.0.0.1:9120:9120 ... gateway run` → gateway banner, `WARNING gateway.control_socket: Control socket cannot be used in /opt/data`
- `curl -s -D - http://127.0.0.1:9120/` → `HTTP/1.1 302 Found`, `location: /login?next=%2F`, `server: uvicorn`
- `curl -sL http://127.0.0.1:9120/login` → `<title>Sign in — Hermes Agent</title>`, form `data-provider="basic"`, JS calls `prefix + '/auth/password-login'`
- `curl -X POST .../auth/password-login -d '{"username":...}'` → `422`, `body.provider Field required`
- `curl -X POST .../auth/password-login -d '{"provider":"basic",...}'` → `200 {"ok":true,"next":"/"}`, three `hermes_session_*` cookies
- `curl -b cookies http://127.0.0.1:9120/` → `app http=200`, `<title>Hermes</title>`
- `docker stats --no-stream hvps-gw` → `cpu=0.54% mem=477.5MiB / 7.653GiB (6.09%)`
- `hermes doctor` → `Hermes command managed by docker`, `Running inside a container - using local terminal backend (docker-in-docker is not configured by default)`, config v61
- `hermes config get terminal.backend` → `local`
- The earlier `docker run ... hermes webapp` container restarted within 27 s and `curl` returned `http=000`

**Not run, and why:**

- Buying the Hostinger VPS, Deploy in Docker Manager, Traefik, the AI Router key and Oxylabs credits — requires a paid account and card. The page and both knowledge-base articles were read instead.
- `hermes update` — refused by the local approval guard in this unattended session.
- Removing the test containers after the run — `docker stop` / `docker rm` are also blocked by that
  guard, so `hvps-gw` may still be listening on `127.0.0.1:9120` on this machine.
- Exact billing behaviour beyond the 24-month table on the page — not verified.
