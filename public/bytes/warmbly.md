---
published: true
published_at: 2026-12-27
published_url: https://linkvault-five-alpha.vercel.app
title: Warmbly — self-hosted cold email and warmup (candidate sending rail)
url: https://github.com/warmbly/warmbly
type: repo
tags: [cold-email, warmup, sending-rail, go, self-hosted, rest-api, webhooks]
status: read-only
verdict: watch
date: 2026-12-27
hands_on: false
time_to_complete: "~40 min read-only audit"
cost: "free (Apache-2.0). Cloud link and paid pools are optional"
os: "Linux (self-host script targets Linux; images are amd64/arm64)"
licence: "Apache-2.0 in LICENSE; docs/public/openapi.json declares the API itself Proprietary"
summary: >-
  Read-only audit of warmbly/warmbly at 3810a99 (2026-12-26). The REST surface can take a
  pre-rendered HTML+plain email per contact per step (PUT /campaigns/{id}/leads/{contactId}/emails/{stepId},
  stored in campaign_lead_step_overrides, a near-drop-in for growth.draft) and can send a one-off
  scheduled email from a named mailbox (POST /emails/{id}/send, send_mode=scheduled). Caps, spacing,
  provider pauses and stop-on-reply are real and enforced in the send plan, not the UI. Two gaps decide
  it: self-hosted warmup only warms against your own mailboxes (no shared pool), and the send endpoints
  carry no Idempotency-Key. Verdict watch: usable rail for campaign mechanics, not for warmup, and our
  handoff needs its own dedupe.
---

## At a glance

A Go/Postgres cold-email platform with a 533-path REST API, a unified inbox and a warmup system, shipped as a 16-container compose stack under Apache-2.0.

The single most important thing: it will accept our pre-rendered email bodies per contact and per step through the API, in a table shaped exactly like `growth.draft`, but self-hosted warmup has no pool of outside mailboxes, so it cannot warm anything on its own.

| | |
|---|---|
| Time to complete | ~40 min, read-only |
| Cost | free (Apache-2.0); cloud link and paid warmup pools optional |
| Runs on | Linux; the images are amd64 and arm64 |
| Needs admin rights | no for this audit, yes to install |
| Version tested | commit `3810a99`, `git describe`-derived tag `prod` in compose |
| Size | 373 MB checkout, 481 migrations, 352 tables, 533 API paths, 68 webhook event types |

## What it is

Warmbly sends cold email sequences from mailboxes you already own, warms those mailboxes by exchanging ordinary-looking plain-text mail with other mailboxes, and records opens, clicks, replies and bounces in one dashboard. It is a full CRM product (contacts, pipelines, deals, meetings, automations, HubSpot and Slack integrations) that happens to send mail, not a mail-sending library.

The two halves have different ownership. The sending engine is complete and self-hostable. The warmup network is partly a hosted service: self-hosted installs only warm mailboxes against each other on the same instance.

## Why it exists

From the README: "The open-source agentic cold email and warmup platform." The author's problem, stated in the docs, is that people buy throwaway domains and burn them, so this product instead runs cold mail from the mailboxes a person actually owns and treats warmup as diagnostic rather than a trick.

Who it is for: agencies and teams already running outbound who want to own the data instead of renting an Instantly or Smartlead seat. Mindroot Ltd is the vendor; the code is a single Go monorepo with a Next.js web app in the same repo.

## Before you start

| Need | Install | Prove it |
|---|---|---|
| git | `brew install git` or system package | `git --version` → `git version 2.x` |
| jq | `brew install jq` | `jq --version` → `jq-1.7` |
| docker (only to run it, not for this audit) | Docker 20.10+ with Compose v2 | `docker compose version` |
| ~2 GB disk, 4 GB RAM if you do install | n/a | the install doc states both, and that the stack idles near 300 MB |

Nothing in this byte installs the product, runs `install.sh`, or connects a mailbox. Every command below reads the public repository.

## Step 1 — Clone and pin the revision

A shallow clone is enough for the whole audit, and pinning matters because `main` moves daily.

```bash
git clone --depth 1 https://github.com/warmbly/warmbly /tmp/warmbly-src
cd /tmp/warmbly-src && git log -1 --format='%H %ci'
```

What you should see:

```text
3810a99014fcd16caeeb3ad11f326ed68f6e5dac 2026-12-26 18:43:58 +0000
```

**Worked if:** you get that SHA or a newer one; every file reference below is relative to the repo root.

## Step 2 — Read what clamps a mailbox's day

This is the answer to the sending-model question. A campaign does not own a mailbox; a mailbox has one cold cap per day, and each campaign gets a share of it after five clamps.

```bash
cd /tmp/warmbly-src && sed -n '160,170p' internal/models/campaign_send_plan.go
```

What you should see:

```text
	CapToday int `json:"cap_today"`
	// LimitedBy names the clamp that set CapToday: mailbox_daily_cap,
	// campaign_daily_limit, campaign_ramp, warmup_graduation or
	// workspace_risk.
	LimitedBy string `json:"limited_by"`
```

**Worked if:** the five clamp names appear. `GET /campaigns/{id}/send-plan` returns this per mailbox, including `state`, `min_gap_seconds` and `sent_by_other_campaigns`.

What the caps actually enforce, from the same file and the docs:

| Layer | Field or file | Behaviour |
|---|---|---|
| Per-mailbox cold cap | `email_account` `daily_cap`, `CapToday` after clamps | hard ceiling per UTC day |
| Campaign daily limit | `campaigns.daily_limit`, `CampaignDailyLimitMin = 3`, `LimitMax = 5000` | lower of the two binds |
| New-lead throttle | `max_new_leads_per_day` | stops a campaign exhausting its cap on first steps |
| Spacing | `min_gap_seconds`, warmup shares it | two sends from one mailbox never land closer |
| Provider quota | daily limit, rate limit, sender-restricted pauses | mailbox-level, see Step 3 table |

When a cap is hit mid-sequence the lead is not dropped and not moved: `CampaignLeadSupply` counts it under `waiting_on_sender` or `waiting_on_provider_limit` and the step goes out on the next day that has room. A provider refusal "costs the lead nothing", so it does not consume one of the step's attempts (`docs/content/docs/guides/mailboxes.mdx:779`).

## Step 3 — See the two Gmail connect paths

Gmail is not one path, and this decides whether we can use it at all for a client without Workspace.

```bash
cd /tmp/warmbly-src && grep -m1 -n "Personal Gmail accounts connect" docs/content/docs/guides/mailboxes.mdx | cut -c1-200
```

What you should see:

```text
213:Personal Gmail accounts connect with an app password over IMAP and SMTP, not with Google sign-in.
```

**Worked if:** the line appears. A Google sign-in started for an `@gmail.com` address is refused with `google_personal_app_password`.

Details that matter for us:

| Item | Reality in the code and docs |
|---|---|
| Personal Gmail | app password over IMAP+SMTP, 2-Step Verification required, no OAuth |
| Google Workspace | per-mailbox OAuth, or domain-wide delegation via `GOOGLE_WORKSPACE_GRANT_KEY` |
| OAuth scope | full mailbox: `internal/repository/http_brokered_token.go:31` asks the control plane for a token "carrying https://mail.google.com/" |
| Token lifetime | "Google revokes Gmail tokens when the account's password changes", so a password change means re-authorising |
| Daily limits respected | Google Workspace 2000/day and M365 10000/day are named as the ceilings `LimitMax = 5000` is sized against (`internal/config/constants.go:6-11`); the "safe cold band stays 30-50/day" |
| Warmup + cold on one mailbox | encouraged, not discouraged: "Keep warmup on after campaigns start", and on Automatic volume at least three warmup emails a day keep flowing |

## Step 4 — Read the warmup pool boundary

This is the finding that changes the buy decision, so read it in the author's words.

```bash
cd /tmp/warmbly-src && grep -m1 -n "self-hosted instance warms" docs/content/docs/guides/warmup.mdx | cut -c1-160
```

What you should see:

```text
47:- A self-hosted instance warms every mailbox, but only against the other mailboxes on that instance, with no shared pool.
```

**Worked if:** that line appears. The shared pool, the Premium pool and the managed placement test are hosted-cloud features (`docs/content/docs/guides/warmbly-cloud.mdx`).

What the pool does, mechanically, from `warmup.mdx` and `internal/app/cloudlink`:

- Picks a partner mailbox, avoiding recent partners, then starts a thread or replies to one, sending short plain text through that mailbox's own worker.
- Ships about seventy hand-written threads, so warmup runs with no AI provider; with an OpenAI key configured, generated threads need a structural check and a separate review pass before use.
- Judges spam placement at Google, Microsoft and Yahoo only; spam placement "slows a mailbox down but does not, on its own, quarantine or block it".
- After 7 days of warmup, about a quarter of new warmup threads open with the mailbox's own campaign copy, which is the only place the product tests our real email.
- Carries task/sender/recipient-bound tokens and no open or click pixels; a thread that says it is automated is refused before it sends.

Evidence that it works, as distinct from marketing: the docs themselves decline to claim it. "It reveals configuration and delivery problems, but it does not guarantee inbox placement." There is no benchmark, no A/B result and no third-party study in the repo. The only measurable output is the diagnostic series behind `GET /analytics/warmup` (sends, replies, placement per mailbox per day), which tells you whether a mailbox is landing in spam today, not whether warmup raised reputation.

## Step 5 — Prove the per-contact pre-rendered email endpoint

This is the answer to our handoff question: can we push our own HTML and text, written by our content agent, one per contact per step.

```bash
cd /tmp/warmbly-src && jq -r '.paths["/campaigns/{id}/leads/{contactId}/emails/{stepId}"].put.requestBody.content["application/json"].schema|tostring' docs/public/openapi.json | cut -c1-260
```

What you should see:

```text
{"type":"object","properties":{"subject":{"type":"string","maxLength":998,...
"body_html":{"type":"string"},"body_plain":{"type":"string"}},...
```

**Worked if:** `body_html` and `body_plain` are both accepted and the schema is `anyOf` on either being non-blank. The storage table states the intent plainly: "One lead's own copy of one email step. It replaces the step's copy for that lead only and is sent as written, without A/B variants or AI blocks" (`campaign_lead_step_overrides`).

The rest of the push path, all REST, no UI:

| Step | Endpoint |
|---|---|
| Create contacts | `POST /contacts` |
| Create the campaign and its steps | `POST /campaigns` with `steps`, `senders`, `daily_limit`, `stop_on_reply`, `schedule_windows`, `start_date` |
| Enrol leads | `PUT /campaigns/{id}/segments` (members "enrolled as leads immediately and kept current") |
| Write our draft per lead per step | `PUT /campaigns/{id}/leads/{contactId}/emails/{stepId}` |
| Hold or release one lead | `POST /campaigns/{id}/leads/{contactId}/hold`, `/pause`, `/resume` |
| Start | `POST /campaigns/{id}/start` |
| Inspect the day plan | `GET /campaigns/{id}/send-plan` |

## Step 6 — Prove the scheduled one-off send

If we would rather not model a campaign, one email can be pushed with a date and a chosen mailbox.

```bash
cd /tmp/warmbly-src && jq -r '.components.schemas.MailboxSendRequest.properties|"\(.send_mode.enum) scheduled_at=\(.scheduled_at.description)"' docs/public/openapi.json
```

What you should see:

```text
["instant","smart","scheduled"] scheduled_at=Required when send_mode is scheduled. Must be in the future.
```

**Worked if:** all three send modes are listed. `POST /emails/{id}/send` requires scope `SEND_CAMPAIGNS`, takes `body_html` and `body_plain`, and dispatches through that mailbox's assigned worker.

The distinction that matters: this endpoint is a conversation-lane send, not a campaign send. Under `docs/content/docs/development/send-safety.mdx` manual and compose sends "spend none of those allocations" and are held to a rolling fair-use allowance instead. Twenty a day through this endpoint therefore leaves the campaign cap machinery (ramp, new-lead throttle, stop-on-reply) unused.

## Step 7 — List the tracking webhooks

```bash
cd /tmp/warmbly-src && grep -n 'WebhookEventType = ' internal/models/webhook.go | sed -n '1,12p'
```

What you should see:

```text
22:	WebhookEventCampaignEmailSent      WebhookEventType = "campaign.email_sent"
23:	WebhookEventCampaignEmailDelivered WebhookEventType = "campaign.email_delivered"
24:	WebhookEventCampaignEmailOpened    WebhookEventType = "campaign.email_opened"
25:	WebhookEventCampaignEmailClicked   WebhookEventType = "campaign.email_clicked"
26:	WebhookEventCampaignEmailBounced   WebhookEventType = "campaign.email_bounced"
27:	WebhookEventCampaignReplyReceived  WebhookEventType = "campaign.reply_received"
```

**Worked if:** 68 event types exist in total, and the ones we need are all present: sent, delivered, opened, clicked, bounced, replied, unsubscribed, plus `inbox.reply_received` and `campaign.completed`. Delivery is a signed POST with `X-Warmbly-Signature`, one test challenge before real events, retry up to 8 attempts, full delivery log, and firehose events (sends, opens, clicks) must be subscribed to explicitly.

## Step 8 — Show that the reply webhook drops the body

The reply event carries enough to act on and not enough to read.

```bash
cd /tmp/warmbly-src && sed -n '507,525p' internal/app/integration/dispatch.go
```

What you should see:

```text
func publicEventData(data map[string]any) map[string]any {
	if !hasInternal {
		return data
	}
	out := make(map[string]any, len(data))
```

with a loop beneath that skips every key starting with an underscore.

**Worked if:** the underscore-prefix skip is visible. In `internal/app/advanced/service.go:1915-1942` the reply payload sets `_body_text` and `_message_id` for native actions and strips them before the customer webhook, so what we receive is `contact_email`, `intent`, `confidence`, `subject`, `snippet`, `action_taken`, `thread_id`, `campaign_id`, `contact_id`.

Two consequences. First, the sequence does stop on its own: `stop_on_reply` is enforced in campaign routing (`internal/repository/pg_campaign_progress.go:2525`), so a reply ends that lead's remaining steps without us calling anything. Second, getting the reply text needs a second call to `GET /unibox?address=...` and a thread read, because the webhook body is a snippet. The reply also does not need to live in their inbox: it is already in ours if we connect the mailbox, and the webhook fires independently of who reads it.

## Step 9 — Check idempotency coverage across the API

Retry behaviour decides whether we can hand a send to this rail from a queue.

```bash
cd /tmp/warmbly-src && python3 /tmp/warm-idem.py
```

What you should see, trimmed to the line that matters:

```text
PARAM POST /templates/analyze Idempotency-Key header
ENDPOINT PUT /campaigns/{id}/segments
ENDPOINT POST /campaigns/{id}/review/approve
```

**Worked if:** `Idempotency-Key` is documented as a header parameter on exactly one endpoint (`POST /templates/analyze`), and appears only in prose on the segment link and review approve paths ("a retry of an initial link that landed answers 409 unless it carries the same Idempotency-Key").

That means `POST /campaigns`, `POST /emails/{id}/send` and the per-lead override `PUT` have no documented idempotency key. Our worker must keep its own `(lead_id, step, offer_pack_version)` state and reconcile before retrying, or a retried send goes out twice.

## Step 10 — Count the containers and the RAM line

```bash
cd /tmp/warmbly-src && awk '/^services:/{f=1;next}/^volumes:|^networks:/{f=0}f&&/^  [a-z0-9_-]+:/{c++}END{print c}' docker-compose.yml && sed -n '73,75p' docs/content/docs/development/install.mdx
```

What you should see:

```text
16
| ~2 GB disk | The images, not a build cache. There is no build |
| 4 GB RAM | The running stack idles near 300 MB |
```

**Worked if:** 16 services: postgres 16, redis 7, nats 2.10, backend, consumer, worker, tracking, realtime, web, admin, portal, forms, seed, updater, plus mailpit and dovecot for SMTP paths. Images pull from `ghcr.io/warmbly/warmbly/<service>:${WARMBLY_TAG}`; the "image mode" install has no git and no build, and the updater writes a new tag into `.env` and recreates changed containers.

## Checkpoint

One command proves the whole rail is present in this revision: the per-contact body endpoint, the scheduled send mode and the reply-stop flag.

```bash
cd /tmp/warmbly-src && jq -r '.paths|keys|length' docs/public/openapi.json && jq -r '.components.schemas.MailboxSendRequest.properties.send_mode.enum|tostring' docs/public/openapi.json && grep -c "stop_on_reply" internal/models/campaign.go
```

What you should see:

```text
533
["instant","smart","scheduled"]
```

followed by a non-zero count. A broken clone prints nothing for the second command and fails the first with `jq: error ... Cannot index null` because `docs/public/openapi.json` is missing — the spec is committed, not generated at build time, so a missing file means a wrong path, not a wrong version.

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `jq: error ... Cannot index null` on the openapi queries | not at the repo root, or a shallow clone without `docs/` | `cd /tmp/warmbly-src && ls docs/public/openapi.json` |
| `google_personal_app_password` when connecting `@gmail.com` | personal Gmail cannot use Google sign-in | create an app password with 2FA on, connect over IMAP+SMTP |
| Google sign-in answers "Access blocked" | the Workspace domain admin has not trusted the OAuth client | admin adds the app as trusted once, or use domain-wide delegation via `GOOGLE_WORKSPACE_GRANT_KEY` |
| Mailbox shows Paused with a quota message | provider daily limit spent (Gmail `5.4.5`, Microsoft submission quota) | pause lasts until the provider's reset or 24 hours; other mailboxes keep sending |
| Reply never reaches us | only `campaign.reply_received` was subscribed, and the body is not in it | subscribe, then read the thread over `GET /unibox?address=` |
| A send repeats after a worker retry | no `Idempotency-Key` on `POST /emails/{id}/send` | dedupe on our side with a send intent row keyed by lead, step and pack version |
| `cloud_link_no_key` when linking the hosted pool | `CREDENTIALS_ENCRYPTION_KEY` unset | set it and restart; the cloud token is encrypted with it |
| Warmup never fires on a two-mailbox instance | self-hosted warmup has no shared pool, and both mailboxes are yours | expect diagnostics only, or link Warmbly Cloud and hand it the credentials |

## Limits

Maturity: one vendor, one repo, 481 migrations and 18,757 words of `AGENTS.md`. It is a young product moving fast; the last commit before this audit was a Microsoft sign-in fix.

Trust, in the author's own settings:

| Question | Answer in the source |
|---|---|
| Licence | `LICENSE` is Apache-2.0 (4 occurrences of "Apache License"), but `docs/public/openapi.json` `.info.license` says `{"name":"Proprietary","url":"https://warmbly.com"}`. The repo grant and the spec metadata disagree; treat Apache-2.0 as the code grant and ask before relying on it for the API |
| Telemetry by default | `POSTHOG_KEY` is commented out in `.env.example` and the config entry says "unset means neither is sent and no host is contacted". `SENTRY_DSN` optional |
| Outbound calls in a self-hosted install | `internal/app/cloudlink/service.go` defaults to `https://api.warmbly.com`, but only when a workspace is linked to the cloud pool; the pool link, mailbox store, AI credits and managed placement tests all call it. Nothing in the send path does |
| What leaves the box | the cloud link hands the cloud the credentials of every mailbox it warms (`ErrCredentialHeld`, `ErrExecutorInvalid` are explicit about it) |
| Update path | image mode pulls from `ghcr.io/warmbly/warmbly/*`; the updater sidecar holds the docker socket |

Data model fit, against our `growth.lead` and `growth.draft`:

| Ours | Warmbly | Cost to sync |
|---|---|---|
| `growth.lead` | `contacts` + `campaign_leads`, joined per campaign | one insert plus one segment enrol; our lead id has to live in a custom field or the sync map |
| `growth.draft` (10 per lead per pack version) | `campaign_lead_step_overrides (campaign_id, contact_id, sequence_id, subject, body_html, body_plain)` | near-identical shape; the pack version has to become a campaign id, so a new pack version means a new campaign, not a new row |
| `growth.draft` status | `campaign_leads.review_pending_at` + `POST /campaigns/{id}/review/approve` | review mode is a real gate: a lead's first email waits for approval, which is our gate pattern already built |
| send events | `campaign_tasks`, `campaign_email_sent/opened/clicked/bounced` webhooks | map `task_id` to our draft row |

Two limits that decide scope. There is no per-contact send date: scheduling is campaign-level (`start_date`, `schedule_windows`, `timezone`, `entry_delay_minutes`) plus per-lead hold and pause, so "send this one on 14 Jan at 09:12" becomes "hold everything else and release this lead in that window". And 16 containers with Postgres, Redis and NATS on one VPS is fine for one client, awkward for a compose-per-client pattern where each client would repeat the whole stack.

## Where we'd use it

For the JobLine Pilot outbound lane, this is the closest thing to a drop-in we have looked at: our content agent already writes ten bodies per lead per offer pack, and `campaign_lead_step_overrides` is the table those drafts want to become. Review mode plus `review/approve` mirrors the gate we built. The cap arithmetic (mailbox cap, campaign limit, new-lead throttle, min gap) is the "post 20 a day, spaced out" behaviour described in one place instead of in our scheduler.

For the ggt-agent-desk service, twenty a day per mailbox across several client mailboxes is exactly the shape of the send plan, and `stop_on_reply` plus the reply webhook covers the "stop when they answer" rule without us writing reply detection.

For warmup it is not useful to us yet: a client with one or two mailboxes on our own box has nothing to warm against, and handing the credentials to their cloud contradicts the own-the-stack reason for self-hosting.

## Verdict

**Watch.** Warmbly is a credible sending rail for campaign mechanics, caps, tracking and reply-stop, and it takes our pre-rendered bodies per contact per step through REST; it is not the rail for warmup when self-hosted, and it has no idempotency key on the send path, so our handoff still needs its own dedupe.

**Action this week:** pilot one campaign of ten real leads on a single Google Workspace mailbox through `POST /contacts` → `POST /campaigns` → `PUT /campaigns/{id}/segments` → `PUT /campaigns/{id}/leads/{contactId}/emails/{stepId}`, keep our own 200-line SMTP sender as the fallback, and decide on the result of that pilot rather than on more reading.

## Evidence

Read-only audit of `https://github.com/warmbly/warmbly` at commit `3810a99014fcd16caeeb3ad11f326ed68f6e5dac`, dated `2026-12-26 18:43:58 +0000`, cloned with `git clone --depth 1` into `/tmp/warmbly-src` (373 MB). Nothing was installed, `install.sh` was not run, no mailbox was connected.

Commands run, in order:

- `git log -1 --format='%H %ci'` → the SHA above
- `jq -r '.paths|keys|length' docs/public/openapi.json` → `533`
- `jq -r '.info.license' docs/public/openapi.json` → `Proprietary`
- `jq ... .paths["/campaigns/{id}/leads/{contactId}/emails/{stepId}"].put.requestBody...` → `body_html`, `body_plain`, `anyOf`
- `jq -r '.components.schemas.MailboxSendRequest.properties'` → `send_mode` `["instant","smart","scheduled"]`, `scheduled_at`
- `grep -c "WebhookEventType = " internal/models/webhook.go` → `68`
- `grep -rn "Idempotency-Key" docs/public/openapi.json` and a Python pass over the same file → one documented header parameter, on `POST /templates/analyze`
- `sed -n '160,170p' internal/models/campaign_send_plan.go` → the five cap clamps
- `sed -n '507,525p' internal/app/integration/dispatch.go` → underscore keys stripped from customer webhook bodies
- `sed -n '1915,1942p' internal/app/advanced/service.go` → reply payload fields, `_body_text` internal only
- `grep -m1 -n "Personal Gmail accounts connect" docs/content/docs/guides/mailboxes.mdx` → line 213
- `grep -m1 -n "self-hosted instance warms" docs/content/docs/guides/warmup.mdx` → line 47
- `grep -n "When a provider pauses sending" -A 12 docs/content/docs/guides/mailboxes.mdx` → the pause table, lines 768-779
- `sed -n '73,75p' docs/content/docs/development/install.mdx` → `~2 GB disk`, `4 GB RAM`, idle near 300 MB
- `awk` over `docker-compose.yml` for services → `16`; `grep -c "image:"` shows only `ghcr.io/warmbly/warmbly/*` plus postgres, redis, nats, mailpit, dovecot
- `ls internal/infrastructure/db/migrations/*.up.sql | wc -l` → `481`; distinct `CREATE TABLE` names → `352`; `wc -w < AGENTS.md` → `18757`

Not run, and why: no install, so the RAM figure and the 300 MB idle claim are quoted from `install.mdx`, not measured; no mailbox connected, so the cap behaviour, provider pause and reply-stop are read from the send plan, the routing SQL and the docs rather than observed on live traffic; no webhook endpoint was registered, so signature verification and retry counts are from `docs/content/docs/guides/webhooks.mdx`. The Gmail OAuth scope line is from the brokered-token comment, since the actual consent screen URL needs a live OAuth client.

Assumed: our `growth.draft` holds one pre-rendered body per lead per step per pack version, as the task body states; the sync table above follows from that and was not checked against the real schema.
