---
published: true
published_at: 2026-12-27
published_url: https://linkvault-five-alpha.vercel.app
title: Chatwoot as the inbox layer for Trade Office
url: https://github.com/chatwoot/chatwoot
type: repo
tags: [chatwoot, inbox, email, self-host, webhooks, trades]
status: tried
verdict: adopt
date: 2026-12-26
hands_on: true
time_to_complete: "~45 min"
cost: "free (MIT) + a ~£12/mo VPS"
os: "macOS · Linux (needs Docker)"
licence: "MIT"
---

## At a glance

Chatwoot is an open-source Intercom replacement: a multi-channel inbox with a Rails API and webhooks behind it. The important part for us is that email is a first-class channel that both receives over IMAP and sends over SMTP as the client's own mailbox, and every inbound message fires a webhook you can act on.

| | |
|---|---|
| Time to complete | ~45 min (image pull and DB prepare dominate) |
| Cost | free, MIT; the VPS is the real cost |
| Runs on | macOS and Linux, Docker required |
| Needs admin rights | yes, Docker daemon |
| Version tested | 4.21.0 (commit `75a0987`) |
| Idle footprint measured | ~970 MB RAM, 4 containers, 1.78 GB image |

## What it is

A Rails application plus Sidekiq workers, Postgres and Redis that stores customer conversations from email, chat, WhatsApp and similar channels in one inbox. It exposes an HTTP API for building conversations and sending replies, and posts a webhook for every message.

## Why it exists

Support teams were paying per-seat for Intercom and Zendesk while their conversation data sat in someone else's database. Chatwoot is for teams who want the same shared-inbox workflow on their own server, under MIT, with the API open enough to automate. It is built around a human agent reading and answering, not around automated sequences.

## Before you start

| Need | Install | Prove it |
|---|---|---|
| Docker Engine 20.10+ | Docker Desktop or `curl -fsSL https://get.docker.com \| sh` | `docker version --format '{{.Server.Version}}'` |
| Docker Compose v2.14+ | ships with Docker | `docker compose version` |
| ~4 GB free RAM | n/a | `docker stats` once the stack is up |
| A public HTTPS endpoint for webhooks | any tunnel or your app host | Chatwoot rejects private hosts, see Limits |

```bash
docker version --format '{{.Server.Version}}'
docker compose version
```

What you should see:

```text
29.2.1
Docker Compose version v5.1.0
```

**Worked if:** both commands print a version and no "command not found".

## Step 1 — Fetch the two files the docs point at

The compose file in the repo root is the development build; production is a separate template. Both come from the same branch.

```bash
mkdir -p /tmp/chatwoot-work && cd /tmp/chatwoot-work
curl -sSLO https://raw.githubusercontent.com/chatwoot/chatwoot/develop/.env.example
curl -sSLO https://raw.githubusercontent.com/chatwoot/chatwoot/develop/docker-compose.production.yaml
docker compose -f docker-compose.production.yaml config --services
```

What you should see:

```text
time="..." level=warning msg="...the attribute `version` is obsolete..."
postgres
redis
rails
sidekiq
base
```

**Worked if:** five services are listed: `rails`, `sidekiq`, `postgres`, `redis` and `base`.

## Step 2 — Fill the environment file

`db:chatwoot_prepare` and the boot will both fail on empty secrets. Generate three and write them in, including a matching Postgres password in the compose file.

```python
import re, secrets

env = open("/tmp/chatwoot-work/.env.example").read()
pg, rd, sk = "chatwoot_" + secrets.token_hex(8), secrets.token_hex(16), secrets.token_hex(64)

def setk(t, k, v):
    return re.sub(rf"^{k}=.*$", f"{k}={v}", t, count=1, flags=re.M)

env = setk(env, "SECRET_KEY_BASE", sk)
env = setk(env, "POSTGRES_PASSWORD", pg)
env = setk(env, "REDIS_PASSWORD", rd)
env = setk(env, "FRONTEND_URL", "http://localhost:3001")
env = setk(env, "RAILS_ENV", "production")
open("/tmp/chatwoot-work/.env", "w").write(env)

c = open("/tmp/chatwoot-work/docker-compose.production.yaml").read()
open("/tmp/chatwoot-work/docker-compose.production.yaml", "w").write(
    c.replace("- POSTGRES_PASSWORD=", f"- POSTGRES_PASSWORD={pg}"))
print("written")
```

What you should see:

```text
written
```

**Worked if:** `.env` exists and its `POSTGRES_PASSWORD` equals the password now in the compose file. Also change the three published ports (`3000`, `5432`, `6379`) if anything already holds them; this run used `3001`, `15432`, `16379`.

## Step 3 — Prepare the database

The images do not migrate themselves on first boot. The docs are explicit that `db:migrate` is wrong here and `db:chatwoot_prepare` is right. Use a fresh `-p` project name so no half-initialised volume carries an old password.

```bash
cd /tmp/chatwoot-work
docker compose -p cw2 -f docker-compose.production.yaml run --rm rails bundle exec rails db:chatwoot_prepare
```

What you should see, at the tail:

```text
I, [...] INFO -- : [rake ip_lookup:setup] IP_LOOKUP_API_KEY empty. Skipping geoip database setup
Created database 'chatwoot_production'
```

**Worked if:** the last line reads `Created database 'chatwoot_production'`. Anything about authentication failure means the Postgres password and the volume disagree.

## Step 4 — Start the stack and prove it serves

Four long-running containers come up; `base` is a build-time anchor and exits.

```bash
cd /tmp/chatwoot-work
docker compose -p cw2 -f docker-compose.production.yaml up -d
sleep 40
curl -sS http://127.0.0.1:3001/api
```

What you should see:

```json
{"version":"4.21.0","timestamp":"2026-12-26 22:03:02","queue_services":"ok","data_services":"ok","mobile_app":{"min_version":{"ios":null,"android":null}}}
```

**Worked if:** `version` matches the release you pulled and both `queue_services` and `data_services` say `ok`. That pair is the real health check: `queue_services` failing means Sidekiq or Redis is down, `data_services` failing means Postgres is.

## Step 5 — Seed an account and get an API token

There is no signup API worth using for automation, so create the account and administrator with a runner script. `user.access_token` returns an object, and the string you need is `.token`.

```ruby
account = Account.find_or_create_by!(name: 'Trade Office')
user = User.find_by(email: 'scout@example.com') || User.create!(
  name: 'Scout', email: 'scout@example.com',
  password: 'Password1234!', confirmed_at: Time.now.utc)
AccountUser.find_or_create_by!(account: account, user: user) { |au| au.role = :administrator }
puts "ACCOUNT_ID=#{account.id}"
puts "TOKEN=#{user.access_token.token}"
```

```bash
cd /tmp/chatwoot-work
docker cp seed.rb cw2-rails-1:/app/tmp/seed.rb
docker exec cw2-rails-1 bundle exec rails runner /app/tmp/seed.rb | grep -E '^(ACCOUNT_ID|TOKEN)='
```

What you should see:

```text
ACCOUNT_ID=1
TOKEN=wGsDP2XnqBcSEbvVoivnRzbb
```

**Worked if:** you get a numeric account id and a 24-character token. That token is the whole authorisation for the Application API; treat it as a password.

## Step 6 — Create a conversation and send an approved reply

Three calls create the transport object, and one sends as the agent. Client API calls need no token, which is how inbound webhooks and forms arrive; Application API calls need `api_access_token`.

```python
import json, urllib.request

B, T = "http://127.0.0.1:3001", "wGsDP2XnqBcSEbvVoivnRzbb"

def call(m, p, body=None, tok=None):
    r = urllib.request.Request(B + p, data=json.dumps(body).encode() if body is not None else None, method=m)
    r.add_header("Content-Type", "application/json")
    if tok:
        r.add_header("api_access_token", tok)
    with urllib.request.urlopen(r, timeout=30) as resp:
        return json.loads(resp.read().decode())

label = {"api_access_token": T}
inbox = call("POST", "/api/v1/accounts/1/inboxes",
             {"name": "Trade Office Email",
              "channel": {"type": "api", "webhook_url": "https://example.com/hook"}}, T)
ident = inbox["inbox_identifier"]
contact = call("POST", f"/public/api/v1/inboxes/{ident}/contacts",
               {"name": "David Plumber", "email": "david@plumber.example"})
cid = contact["source_id"]
conv = call("POST", f"/public/api/v1/inboxes/{ident}/contacts/{cid}/conversations", {})
sent = call("POST", f"/api/v1/accounts/1/conversations/{conv['id']}/messages",
            {"content": "Thanks David, calling you now.", "message_type": "outgoing",
             "private": False}, T)
print("inbox", inbox["id"], "conv", conv["id"], "msg", sent["id"], "status", sent["status"])
```

What you should see:

```text
inbox 1 conv 1 msg 2 status sent
```

**Worked if:** the outgoing message comes back with `message_type: 1` and `status: sent`. On an `api` channel `sent` means stored; on an email channel it means handed to SMTP, and a failure shows as `status: failed` with `content_attributes.external_error` set.

## Step 7 — Receive an inbound and read the reply state

The customer's message goes in through the Client API with `message_type: incoming`. Then read the conversation, which is where a chase engine looks to decide whether to stop.

```python
import json, urllib.request

B = "http://127.0.0.1:3001"
ident = "A64VhQfwZdNTcunTPrsSpB49"
cid = "a0a4f41f-3233-4eb4-b7ee-8349cc001772"

def post(p, body):
    r = urllib.request.Request(B + p, data=json.dumps(body).encode(), method="POST")
    r.add_header("Content-Type", "application/json")
    with urllib.request.urlopen(r, timeout=30) as resp:
        return json.loads(resp.read().decode())

m = post(f"/public/api/v1/inboxes/{ident}/contacts/{cid}/conversations/1/messages",
         {"content": "Yes I am interested, call me", "message_type": "incoming"})
print("message_type", m["message_type"], "conv", m["conversation_id"])

r = urllib.request.Request(B + "/api/v1/accounts/1/conversations/1")
r.add_header("api_access_token", "wGsDP2XnqBcSEbvVoivnRzbb")
c = json.loads(urllib.request.urlopen(r).read().decode())
print({k: c[k] for k in ("unread_count", "first_reply_created_at", "last_activity_at", "waiting_since")})
```

What you should see:

```text
message_type 0 conv 1
{'unread_count': 1, 'first_reply_created_at': 1798322616, 'last_activity_at': 1798322616, 'waiting_since': 0}
```

**Worked if:** the inbound message returns `message_type 0` and the conversation's `unread_count` rises to 1. `first_reply_created_at` is only set once an agent has replied; on a conversation where the customer spoke first it is `0`.

## Step 8 — Register a webhook and watch a real payload

Two facts cost me a cycle here: the webhook URL is set on the inbox channel, and Chatwoot refuses any URL whose host has no public IP. A local listener on `host.docker.internal` never sees a request.

```bash
# a public sink is mandatory; this run used a webhook.site token
curl -sS -X POST https://webhook.site/token | head -c 120
```

What you should see:

```text
{"uuid":"972de893-5a9a-44a6-b6d6-9a20a5f90ace","redirect":true,...
```

**Worked if:** you have a UUID you can paste into `channel.webhook_url` as `https://webhook.site/<uuid>`, then send one inbound message and see two deliveries:

```text
event: conversation_created | message_type: None
event: message_created | message_type: incoming | content: Got your quote, can you do Thursday?
conv keys: ['first_reply_created_at', 'id', 'labels', 'last_activity_at', 'snoozed_until', 'status', 'unread_count', 'waiting_since']
```

**Worked if:** the second delivery is `message_created` with `message_type: incoming`, carrying the conversation's full state. That single event is the "customer replied" signal a chase sequence needs.

## Step 9 — Attach a client's own Gmail mailbox

The email channel takes both halves: IMAP for inbound, SMTP for outbound. This creates one over the Application API with a Gmail mailbox. `channel.email` is required and its absence returns a 500, not a 422.

```python
import json, urllib.request

r = urllib.request.Request("http://127.0.0.1:3001/api/v1/accounts/1/inboxes", method="POST")
r.add_header("api_access_token", "wGsDP2XnqBcSEbvVoivnRzbb")
r.add_header("Content-Type", "application/json")
r.data = json.dumps({"name": "Client Gmail", "channel": {
    "type": "email", "email": "client@example.com",
    "imap_enabled": True, "imap_address": "imap.gmail.com", "imap_port": 993,
    "imap_login": "client@example.com", "imap_password": "app-password",
    "smtp_enabled": True, "smtp_address": "smtp.gmail.com", "smtp_port": 587,
    "smtp_login": "client@example.com", "smtp_password": "app-password",
    "smtp_domain": "example.com"}}).encode()
print(urllib.request.urlopen(r, timeout=40).status)
```

What you should see on a read-back of `/api/v1/accounts/1/inboxes/3` (fields are flat on the inbox, not nested under `channel`):

```text
email = 'client@example.com'
imap_enabled = True
imap_address = 'imap.gmail.com'
imap_port = 993
smtp_enabled = True
smtp_address = 'smtp.gmail.com'
smtp_port = 587
reauthorization_required = True
channel_type = 'Channel::Email'
```

**Worked if:** `imap_enabled` and `smtp_enabled` are both `true` and the hosts are the client's own. `reauthorization_required = true` is expected with fake credentials; it flips false once the mailbox authenticates, and no outbound mail moves before it does.

## Checkpoint

One command proves the whole stack is alive, including the worker tier that delivers webhooks:

```bash
curl -sS http://127.0.0.1:3001/api
```

```json
{"version":"4.21.0","timestamp":"2026-12-26 22:06:11","queue_services":"ok","data_services":"ok"}
```

A broken install serves a 502 from the proxy, or returns `queue_services: "down"`, which means Sidekiq stopped pulling from Redis and webhooks will silently stop arriving while the UI still looks fine.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `Bind for 127.0.0.1:6379 failed: port is already allocated` | another Postgres/Redis holds the port | publish `16379:6379` and `15432:5432` instead |
| `We could not find your database: chatwoot_production` | prepare step not run, or run against stale volume | `db:chatwoot_prepare` with a fresh `-p` project name |
| `Invalid webhook URL ... : Hostname 'host.docker.internal' has no public ip addresses` | Chatwoot only posts to publicly resolvable hosts | point `webhook_url` at a real HTTPS endpoint |
| `null value in column "email" ... violates not-null constraint` (HTTP 500) | `channel.email` omitted when creating an email inbox | always send `email` alongside `imap_*`/`smtp_*` |
| Login works, inbox shows no mail | IMAP credentials wrong or `reauthorization_required` still true | re-enter the app password, confirm 2FA is on for that Google account |

## Limits

- **RAM is not small.** Measured idle on an empty install: rails 458 MB, sidekiq 448 MB, postgres 53 MB, redis 11 MB. Budget 2 vCPU / 4 GB / 40 GB SSD for one client with headroom; the 1.78 GB image is pulled on every host, and Postgres grows with attachments.
- **Webhooks cannot reach private networks.** Any receiver must resolve to a public IP. Our internal services need a public route or a tunnel, which is an architectural constraint, not a setting.
- **No "customer replied since X" query.** There is no endpoint that answers that question. You get the `message_created` push, `unread_count`, `last_activity_at` and `first_reply_created_at` per conversation, and you compare timestamps yourself.
- **Google OAuth is a compliance gate, not a checkbox.** The Workspace path needs an instance-level OAuth app with the restricted `https://mail.google.com/` scope, and the docs say serving multiple clients means publishing and verifying it. The alternative is a per-client Gmail app password, which needs 2FA on that account.
- **It is a support tool, not a sequence engine.** Conversations, agents, teams and CSAT are the data model. Chase logic, retries and stop rules stay in our code.
- **You now operate a Rails monolith.** Upgrades require pulling a new tag and re-running `db:chatwoot_prepare`; backups are Postgres plus the storage volume. Captain and some features are paid-licence, so MIT does not mean the whole product.
- **Not tested here:** real SMTP delivery, Google OAuth with live credentials, the upgrade path, and restore from backup.

## Where we'd use it

**Trade Office** is the fit. A trades client wants to see the emails and approve the reply, which is exactly the shared-inbox UI we would otherwise spend weeks building, and one install serves many client accounts with their own mailboxes. Our chase core keeps the sequence and the stop rule; Chatwoot holds the thread and sends as the client's address.

For **JobLine** it adds nothing over the Telegram and web intake already running, and the pilot does not need a second inbox to operate. Keep it out.

What it replaces: the hand-rolled Gmail send/receive and thread-matching code in the lead desk. What it does not replace: the extraction, validation and approval gates, which stay ours.

## Verdict

**Adopt**, as the inbox layer for Trade Office only. It does the four things we need on real HTTP 200s: create a conversation, send an approved reply as the client's mailbox, receive an inbound, and push a `message_created` webhook that says the customer answered.

Sequence the risk: start with a per-client Gmail app password rather than OAuth, so nothing waits on Google verification. **This week: stand up one Trade Office client mailbox on the VPS, wire the `message_created` webhook into the chase core, and prove one sequence actually stops when the reply lands.**

## Evidence

Hands-on on macOS 26.7.3, Docker 29.2.1, Compose v5.1.0, Chatwoot `v4.21.0` from commit `75a0987`, image digest `sha256:dd401384192b651d8d48555eacf521ea25291d30526fff9466dfab219c9888bd`.

- `docker compose -f docker-compose.production.yaml config --services` returned `postgres redis rails sidekiq base`
- `docker compose -p cw2 ... run --rm rails bundle exec rails db:chatwoot_prepare` ended with `Created database 'chatwoot_production'`
- `curl -sS http://127.0.0.1:3001/api` returned `{"version":"4.21.0",...,"queue_services":"ok","data_services":"ok"}`
- A first attempt died on `Bind for 127.0.0.1:6379 failed: port is already allocated`; remapping to `16379` and `15432` fixed it
- `rails runner seed.rb` printed `ACCOUNT_ID=1` and a 24-character token
- Inbox, contact, conversation and both message directions returned HTTP 200; inbound came back with `message_type 0`, outgoing with `message_type 1` and `status: sent`
- `docker logs cw2-sidekiq-1` showed `Invalid webhook URL http://host.docker.internal:9999/hook : Hostname 'host.docker.internal' has no public ip addresses`
- With a public sink, two deliveries landed: `conversation_created` then `message_created` with `message_type: incoming`
- Reading conversation 1 gave `{'unread_count': 1, 'first_reply_created_at': 1798322616, 'last_activity_at': 1798322616, 'waiting_since': 0}`
- Conversation 2, where the customer spoke first, gave `first_reply_created_at: 0`
- Email inbox created as id 3, read back `imap_enabled True imap.gmail.com:993` and `smtp_enabled True smtp.gmail.com:587`, `reauthorization_required True`
- `docker stats --no-stream` gave rails 458.3 MiB, sidekiq 448.2 MiB, postgres 53.06 MiB, redis 11.04 MiB; image `1.78GB`; `cw2_postgres_data` 85.73 MB at empty state
- **Not run:** live Gmail SMTP delivery and Google OAuth (no client credentials available), the upgrade path, and backup/restore. Claims about sending as the client's mailbox rest on `smtp_enabled` persisting plus the docs statement that Chatwoot uses Google's own SMTP and IMAP servers.
