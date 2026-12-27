---
title: Sellbird — teardown of an AGPL outbound platform we may borrow three parts from
url: https://github.com/thepwizard/sellbird
type: repo
tags: [cold-email, outbound, email-verification, prospecting, sending, agpl]
status: read-only
verdict: watch
date: 2026-12-27
hands_on: false
summary: "Read-only read of thepwizard/sellbird at b9787e4 (v0.5.0). The verifier is pattern-first with four honest states and a paid check is effectively mandatory before anything can send. The 29 signals are regex over three free HTTP requests plus one optional job-board feed, with no model call. Sending discipline is the strongest part and there is no open or click tracking at all. SQLite, single user, AGPL-3.0-only from 0.4.0."
time_to_complete: "~35 min (reading only)"
cost: "free to read; roughly $15-40 a month to run"
os: "macOS · Linux"
licence: "AGPL-3.0-only"
---

## At a glance

Sellbird (formerly Harvey) is a self-hosted Python outbound platform: it finds local businesses, reads their websites, finds the owner, grades one email address, writes and sends cold email, and handles the replies.

The one thing that matters for us: its send discipline and its email-state model are worth copying line for line, its prospecting is not, and AGPL plus a single-user SQLite design means it is a reference implementation rather than a rail we host.

| | |
|---|---|
| Time to complete | ~35 min, reading only |
| Cost | free to read; ~$15-40/month to run (subscription plus mailbox) |
| Runs on | macOS, Linux, Windows; Docker on Linux |
| Needs admin rights | no, but needs port 25-free outbound and a mailbox |
| Version tested | v0.5.0, commit b9787e4 (2026-12-11) |

## What it is

A Python 3.11 application that runs on your own machine, drives the Claude Code or Codex CLI as its brain, and does the whole outbound job: find businesses, profile their sites, find the owner, verify an address, write a sequence, send it from your mailbox, read replies, honour opt-outs.

It ships with a loopback-only dashboard, an MCP server so a coding agent can read and draft, and an SQLite database. Nothing leaves the machine except the email itself and the API calls to the services you configure.

## Why it exists

The author's argument is cost and control: a list tool plus a sending tool plus a CRM costs hundreds a month, needs API keys billed per token, and hides its reasoning. Sellbird runs the model through a subscription you already pay for, reads the prospect's own website instead of buying contact data, and makes every claim traceable to a URL.

It is built for one operator selling one offer to local businesses. That scope is visible everywhere in the code and it is the reason the sending rules are tight.

## Before you start

Reading it needs one tool. Nothing is installed or executed in this note.

| Need | Install | Prove it |
|---|---|---|
| git | `brew install git` | `git --version` |
| a shell with grep and sed | already present | `grep --version` |
| Python 3.11+ (only if you later run it) | `brew install python@3.13` | `python3 --version` |
| Claude Pro or Max, or a ChatGPT plan (run only) | `claude login` | `claude --version` |

Expect roughly 25 MB of checkout and 235 Python files.

## Step 1 — Get the exact revision this note describes

Reading the wrong revision is the usual way a teardown goes wrong; the project renamed itself mid-history and the licence changed with the rename.

```bash
git clone --depth 1 https://github.com/thepwizard/sellbird.git /tmp/sellbird-read
cd /tmp/sellbird-read && git rev-parse --short HEAD
git log -1 --format='%ci'
grep -n '^version' pyproject.toml
```

What you should see:

```text
b9787e4
2026-12-11 02:23:39 -0500
7:version = "0.5.0"
```

**Worked if:** the short hash is `b9787e4` and `pyproject.toml` says `0.5.0`; anything else and the line numbers in this note will drift.

## Step 2 — Read the four email states where they are assigned

This is the heart of the verifier: one function maps every provider's verdict vocabulary onto the four states, and anything it does not recognise stays inconclusive instead of becoming a pass.

```bash
cd /tmp/sellbird-read
grep -n 'def _status_from_verdict' -A 12 sellbird/integrations/email_finder.py
```

What you should see:

```text
654:def _status_from_verdict(verdict: dict) -> Optional[str]:
655:    """Map a provider verdict dict to our status, or None if inconclusive."""
656-    if verdict.get("catch_all"):
657-        return "risky"
658-    status = verdict.get("status", "")
659-    if status in ("valid", "deliverable", "safe"):
660-        return "verified"
661-    if status in ("invalid", "undeliverable", "disabled", "disposable", "spamtrap"):
662-        return "invalid"
663-    if status in ("catch_all", "catch-all", "accept_all"):
664-        return "risky"
665-    return None  # unknown / risky-unknown — inconclusive
```

**Worked if:** `return None` is the last line. That `None` is turned into `guess` by the caller at line 844, which is the whole design in one line.

## Step 3 — Count the signals, then count the ones that have a collector

The catalog is a list of dicts and the collectors are `add("CODE")` calls, so counting both shows what is marketing copy and what is implemented.

```bash
cd /tmp/sellbird-read
grep -c '"code":' sellbird/signals.py
grep -rhoE 'add\("[A-Z_]+"' sellbird/collectors/*.py sellbird/agents/*.py | sort -u | wc -l
```

What you should see:

```text
29
      25
```

**Worked if:** 29 catalog entries against 25 emitted codes. The gap is real, not a counting artifact: `LIKELY_OWNER` is written from `sellbird/agents/scout.py:1723` rather than through an `add()` call, and `EMAIL_PATTERN`, `EMAIL_STATUS` and `REGISTRY_VERIFIED` have no observation writer anywhere in the tree.

## Step 4 — Read the send limits as configured, not as documented

The docs describe a 50-a-day cap; the code shows what that number actually governs, and what the per-inbox cap and the jitter are.

```bash
cd /tmp/sellbird-read
grep -n 'max_daily_sends: int\|per_inbox_daily_cap: int\|send_to_risky\|max_bounce_rate: float\|require_approval: bool' sellbird/config.py
grep -n 'MAX_SENDS_PER_CYCLE = \|SEND_JITTER_SECONDS = ' sellbird/agents/sender.py
```

What you should see:

```text
263:    max_daily_sends: int = 50
268:    per_inbox_daily_cap: int = 30
272:    send_to_risky: bool = False
281:    require_approval: bool = True
291:    max_bounce_rate: float = 0.05
52:MAX_SENDS_PER_CYCLE = 8
55:SEND_JITTER_SECONDS = (4, 15)
```

**Worked if:** all seven lines print. `max_daily_sends` is a ceiling on everything sent, cold and replies; `cold_daily_cap` layers the warmup ramp underneath it.

## Step 5 — Prove the absence of open and click tracking

Absence is the claim most likely to be wrong, so count the hits rather than reading prose.

```bash
cd /tmp/sellbird-read
grep -rn 'open_rate\|track_open\|tracking pixel\|click_track' --include=*.py sellbird | wc -l
```

What you should see:

```text
       0
```

**Worked if:** zero. A tracking pixel would be a `track_open` or an image endpoint in the mail provider modules; there is none, and the Numbers page counts found, sent, replied and meetings only.

## Step 6 — Find the import path and the export columns

Question four is whether this can be a rail for leads we already own, and the answer lives in two files: the CSV importer and the CSV exporter.

```bash
cd /tmp/sellbird-read
sed -n '20,26p' sellbird/export.py
grep -n 'add_parser("import"' sellbird/cli.py
```

What you should see:

```text
CSV_COLUMNS = [
    "email", "first_name", "last_name", "company_name", "title",
    "website", "linkedin_url", "industry", "personalization",
    "email_status", "score", "seniority", "source", "status", "created_at",
]

DEFAULT_EMAIL_STATUSES = ["verified", "risky"]
1539:    sub = subparsers.add_parser("import", help="Bring your own list in from a CSV (emails nobody)")
```

**Worked if:** `email` is the first export column and the CLI has an `import` subcommand. The importer accepts `email`, `first_name`, `last_name` or `name`, `title`, `company`, `phone`, `linkedin_url`, caps at 20,000 rows, and never emails anyone.

## Step 7 — Confirm where the data lives and how big the schema is

Storage decides the sync cost with our growth schema, so count the tables and read the path.

```bash
cd /tmp/sellbird-read
grep -c 'CREATE TABLE IF NOT EXISTS' sellbird/state.py
grep -n 'DB_PATH = ' sellbird/state.py
```

What you should see:

```text
31
29:DB_PATH = PROJECT_ROOT / "data" / "sellbird.db"
```

**Worked if:** 31 tables and a relative `data/sellbird.db` path. There is no Postgres, no server database, no migration service.

## How the four email states are actually assigned

The pipeline is pattern-first and verify-once, not brute force. `sellbird/integrations/email_finder.py` is 847 lines and the logic is in this order.

| Stage | Function | What happens |
|---|---|---|
| MX lookup | `get_mx_host`, `classify_mx` (lines 134-168) | Real DNS `MX` query, cached per domain, bucketed `google` / `microsoft` / `gateway` / `other` / `none`. No MX means `invalid` immediately, before any pattern is built. |
| Pattern | `derive_pattern` (466-523) | A named person's published address on the site (0.9) first, then the cache unless the cache only holds a default, then Hunter `domain-search` once per domain (0.7-0.95), then a guess read off the site's untied addresses (0.55-0.7), then `{f}.{l}` at 0.3, or `{f}` when something says the company is small. |
| One candidate | `build_email` (105-119) | Ten named patterns render to a single address. Six guesses collapse to one, which is the point of the design. |
| Channel | `_verify_candidate` (668-729) | Google, Microsoft and gateway domains: ZeroBounce, then Reoon, then Hunter, and no SMTP at all. Small self-hosted hosts: Reoon, then a port-25 `RCPT` probe plus a fake-address catch-all probe, then Hunter. |
| Grade | `_status_from_verdict` (654-665) | Catch-all always wins and becomes `risky`. Recognised deliverable becomes `verified`, recognised dead becomes `invalid`, everything else returns `None` and the caller stores `guess`. |

What `guess` means, precisely: an address that was built by inference and that no verifier confirmed, either because no verifier is configured, because the check was inconclusive, or because `find_email(verify=False)` was called. A published address is graded like any other, so a catch-all verdict on the company's own `info@` stays `risky`.

Three details worth stealing:

- `_belongs_to_someone_else` (751-761) refuses to guess or verify an address another named person at the company could own, because a verifier would confirm that other person's mailbox.
- `site_email_evidence` (249-299) requires the pattern to be backed by an address tied to a named person before it counts as evidence, and treats a dotless `kmorrow@` as ambiguous unless the site lists a name that explains it.
- The `sendable` property returns true only for `verified`. `risky` is opt-in through `send_to_risky: false` by default, and the send gate refuses any sequence email whose prospect status is not in the allowed set.

Provider requirement, in practice rather than on paper:

| Situation | What happens |
|---|---|
| Reoon key set | Free tier is 600 checks a month (20 daily credits, 100 instant at signup). Addresses get real states. |
| Reoon plus ZeroBounce | The Microsoft 365 and Google Workspace catch-all problem gets a real answer; ZeroBounce runs first for those two mailbox types. |
| No verifier at all | Every found address stays `guess`, and `guess` is never sent. Discovery produces a list you cannot email. |
| Importing your own list with no verifier | Same outcome: `import_people(check=None)` labels every row `guess`, so nothing is sendable. |
| Hunter only | 25 domain searches a month free, and its `email-verifier` endpoint is used as a third fallback. |

Price per 1,000, from the vendors' own pages rather than the repo:

| Service | Free tier | Then |
|---|---|---|
| Reoon | 600 a month | Instant credits: $11.90 per 10,000 ($1.19 per 1,000), $116.40 per 100,000 ($1.16), $972 per 1,000,000 ($0.97). Or $9/month for 500 a day. |
| ZeroBounce | 100 a month | $0.0138 per verification ($13.80 per 1,000), minimum purchase 2,000 credits at $39 |
| Hunter | 25 domain searches a month | paid plans, key capped by `HUNTER_MONTHLY_SEARCHES` |

## The 29 signals and how each one is detected

Every signal is an observation row, never a column: `observations(company_id, prospect_id, collector, signal_code, value_num, value_text, confidence, evidence_url, observed_at, run_id)`, with a database-level gate that rejects a code not in `signal_codes`. Re-observing on a schedule turns the same signal into a time series, which is how "they dropped their agency" becomes visible.

The three HTTP requests per company are exactly `homepage`, `/robots.txt` and `/sitemap.xml` (`sellbird/collectors/profile.py:1244-1293`). Two more requests happen only when the pages exist: the team page for names, and the careers page or the ATS board the site links to. `profile.py` fetches through `public_http.public_http_client`, which rejects private, link-local and metadata addresses and ignores environment proxies. No model is involved anywhere in this stage.

| Discovery signal | Detected by | Cost |
|---|---|---|
| `SERP_RANK` | Paid SERP API, organic position for "service city" from the city centre | ~$0.006 per depth-30 search |
| `IN_LOCAL_PACK` | The same SERP response, map slots 1-3 | included above |
| `MAPS_RANK` | Maps API, position up to 100 results | ~$0.002 per search |
| `FOUND_IN_SERP` | The provider name that returned the business (`discover.py:1998`) | included |
| `NO_WEBSITE` | Absent from the listing payload | included in listing lookup |
| `UNCLAIMED_LISTING` | Listing's claimed flag | included |
| `REVIEW_RATING` | Listing payload | included |
| `REVIEW_COUNT` | Listing payload | included |

| Profile signal | Detected by | Cost |
|---|---|---|
| `INCUMBENT_AGENCY` | Footer credit regex; "Powered by" and "Website by" score 0.9, a descriptive link 0.75, an unlabelled link 0.35 and is not recorded | free, homepage |
| `RUNNING_GOOGLE_ADS` | Ad tag regex in HTML | free, homepage |
| `RUNNING_META_ADS` | `connect.facebook.net/...fbevents.js` or `fbq('init'` | free, homepage |
| `TECH_STACK` | Signature table in `integrations/tech_detect.py` | free, homepage |
| `NO_SCHEMA_MARKUP` | No JSON-LD block in the HTML | free, homepage |
| `NO_ONLINE_BOOKING` | No booking or scheduling widget signature | free, homepage |
| `SITE_PAGE_COUNT` | Count of `<loc>` entries in `sitemap.xml` | free, one request |
| `BLOG_STALE` | Latest dates in the sitemap | free, same request |
| `BLOCKS_AI_CRAWLERS` | `robots.txt` user-agent rules | free, one request |
| `YC_BACKED` | Company's own site says so: a batch token, a badge, or a link to its YC page | free, homepage and About |
| `ACCELERATOR` | Same technique against a fixed list of programs, with the cohort when stated | free |
| `FUNDING_ROUND` | "we raised" style clause, or the publish date of its own press post; loans and awards excluded | free, press page |
| `HIRING_ROLE` | The careers page, or the public Greenhouse, Lever, Ashby or Workable feed the site links to; roles matched against `icp.hiring_signals` | free, one request |
| `OPEN_ROLES` | Count from the same board feed; zero is recorded so a closed role stops counting | free, same request |

| People and verification signal | Detected by | Cost |
|---|---|---|
| `CONTACT_FOUND` | Name plus title from team, about, staff or contact pages, six pages at most | free |
| `DECISION_MAKER_TITLE` | Whole-word title match against the ICP; Proprietor, Principal, Managing Partner, Founder and CEO count as owner | free |
| `LIKELY_OWNER` | Owner or founder title, "owned and operated by", or schema.org `founder`; recorded in `agents/scout.py:1723` | free |
| `REGISTRY_VERIFIED` | Catalog entry only; no collector emits it anywhere in the tree | free in theory |
| `EMAIL_PATTERN` | Derived and cached in the `email_patterns` table; no observation writer | free or one lookup credit |
| `EMAIL_STATUS` | The verifier verdict, stored on the prospect row; no observation writer | 1 credit |
| `CONTACT_FORM_URL` | A form on the site, which matters because roughly half of domains cannot be verified | free |

Which ones are worth having for a trade firm with a brochure site: `NO_ONLINE_BOOKING`, `INCUMBENT_AGENCY`, `RUNNING_GOOGLE_ADS`, `NO_SCHEMA_MARKUP`, `TECH_STACK` and `CONTACT_FORM_URL` all cost one HTTP request, are checkable by a human in 30 seconds, and give a specific true sentence for the first line of an email. `SITE_PAGE_COUNT` and `BLOG_STALE` are free but weak on a five-page site. The discovery signals need a paid SERP key, and the free default source is thin for trades: the docs state that OpenStreetMap holds under 2,000 roofers and under 2,300 plumbers in the entire US.

## Sending discipline

The rules are enforced at four different places, which is why they hold even when a human has already approved an email.

| Rule | Where | How it is enforced |
|---|---|---|
| Daily cap | `config.py:263`, `sender.py:914-930` | `max_daily_sends` ceilings everything; each cycle computes `budget = min(per_cycle, max_daily - sent_today)` from `count_outbox_sent_today()`. Cold email has a second, lower cap from the warmup ramp. |
| Per-mailbox cap | `config.py:268`, `mailboxes.py:489-515` | Each extra inbox carries `per_inbox_daily_cap` (30); `Inbox.sent_today` is read per mailbox from `store.sent_since(...)` and `cold_left` gates the queue per inbox. |
| Warmup ramp | `config.py:89-156` | No cold email for `min_days` (14) after `warmup.start_date`, then `start_sends` (5) plus `daily_increase` (3) a day up to the ceiling. Replies are never held by it. |
| Pacing | `sender.py:52-55` | At most 8 sends per inbox per cycle, with a 4-15 second random gap, so a cap is not spent in one minute. |
| Office hours | `config.py:159-207`, `send_window.py` | 08:00-17:00, weekdays, in the recipient's own time zone, resolved from company location, cached coordinates, Precleared's country or `prospect_country`, falling back to `usage.quiet_hours.timezone`. Follow-ups keep their delay and slide into the window. |
| Pre-send gate | `gate.py:170-241` | Deterministic, no model: recipient syntax, do-not-contact match, recipient-versus-record mismatch, deliverability status, subject over 90 characters, body over 220 words, unrendered merge tags, banned phrases, more than one link, missing postal address on cold mail, any HTML in the body. |
| Kill switch | `sellbird sending pause`, `sending_mode.py` | Stops everything mid-flight. Autopilot-approved emails that have not gone out come back to the Outbox. |
| Bounce | `agents/handler.py:1335-1380` | A bounce marks the prospect invalid, suppresses the address with reason `bounced`, cancels that prospect's queued sends, increments `bounce_count`, and trips the kill switch when the rate passes `max_bounce_rate` (0.05) over at least a handful of sends. |
| Complaint | no feedback-loop parsing | There is no ARF or FBL reader. `complaint` exists as a suppression reason, and a reply that complains or threatens legal action is opted out and escalated to the human in the same pass (`handler.py:886-892`). |
| Opt-out | `handler.py:66-483`, `state.py:532-560` | Phrase rules first, in English, Hebrew, Spanish and French, then the model for anything else. Any hit is immediate and permanent: suppression row, queued sends cancelled, colleagues' sequence emails cancelled, no reply sent, and the message kept in a closed conversation for a human. |
| One-click unsubscribe | not built in | There is no `List-Unsubscribe` header in the product. It is reachable only through the extension hook in `send_hooks.py`, and `docs/extensions.md:65` shows the two lines needed. Opt-out is reply-based plus the footer line. |
| Stop on reply | `state.py:2279-2323`, `handler.py:776-810` | `cancel_pending_outbox_for_prospect` flips every `pending_review` and `approved` row for that prospect to `cancelled` with reason `stop_on_reply`. `stop_company` then cancels the queued sequence emails for that company's other people, but not replies owed to a colleague who wrote in. A booked meeting cancels both as well (`state.py:1697`). |

## Using it as a rail only

Yes, technically, and the seam is clean: discovery is a separate command (`sellbird discover`) that nothing else calls implicitly, so a rail run is "import, campaign, send, read replies".

| Need | What exists | File |
|---|---|---|
| Import our leads | `sellbird import people.csv`, header row with `email` required, other columns by common spellings, 20,000 rows per file, duplicates collapsed, suppressed addresses skipped, every row graded on arrival and labelled `guess` if no verifier | `sellbird/importer.py`, `cli.py:1539` |
| Import without discovery | Nothing else is required; imported people land in People with source `import` and wait for a campaign | `importer.py:110-118` |
| Tracking | None. No open pixel, no click redirect, no per-link counts. The Numbers page counts found, sent, replied and meetings over 7, 30 or 90 days | `docs/dashboard.md:29` |
| Reply handling | The mailbox is polled (Gmail API, Microsoft Graph, IMAP); replies are matched, classified, opted out or drafted. Nothing has to be pushed in | `agents/handler.py:1165-1340` |
| Event out | Signed POST to each endpoint under `webhooks:`, for four types: `lead.created`, `reply.received`, `meeting.booked`, `stage.changed`; `Sellbird-Signature: t=...,v1=<hmac>` over the raw body; retries at 1, 5, 30, 120, 360, 720 and 1440 minutes | `sellbird/events.py:1-60` |
| API | Loopback HTTP API on the dashboard, bearer token from `data/dashboard-token`; and an MCP server (`sellbird mcp`) that uses a separate `agent-token` and refuses every approval, key, purchase and resume | `sellbird/mcp_server.py`, `agent_policy.py` |
| Export back out | `sellbird export`, 15 columns, defaults to verified plus risky, always excludes opted-out people | `sellbird/export.py:18-30` |

The honest caveat on the rail: the database is the integration point. There is no inbound REST endpoint to create a lead, so our factory would either write rows into SQLite or drive the dashboard API with a bearer token. Both are supported by the design, and neither is a documented contract.

## Where the data lives, and what syncing costs

SQLite at `data/sellbird.db`, one file, 31 tables, `aiosqlite` with a busy timeout. The shape that matters:

| Table | Holds |
|---|---|
| `companies` | One row per business, with location, domain and fit score |
| `prospects` | One row per person: names, email, `email_status`, title, source, status, score |
| `observations` | Every signal as a row, with confidence and `evidence_url` |
| `signal_codes` | The governed vocabulary; the observations foreign key rejects unknown codes |
| `campaigns` | The sequence definition per cohort |
| `outbox` | One row per email: `kind` (`sequence` or reply), `step`, `status` (`pending_review`, `approved`, `sent`, `cancelled`, `failed`), `send_at`, `sent_at`, `message_id`, `thread_ref`, `in_reply_to`, `mailbox_id`, `provider`, `error` |
| `conversations` | Threads, intents and stages |
| `suppressions` | `address` or `domain`, reason `opted_out`, `bounced`, `complaint`, `manual`, `imported`; a suppressed domain covers its subdomains |
| `email_patterns` | Per-domain pattern, source, confidence, catch-all flag |
| `mailboxes` | Each sending inbox with its provider and cap |
| `events`, `event_deliveries` | Webhook outbox and per-endpoint retry state |

Realistic sync cost with our growth schema: mapping `growth.lead` to `prospects` plus `companies` and reading sends back from `outbox` is a day of work for a one-way export. The expensive part is the return path: `suppressions` has to flow into our gate as a hard block, and replies plus `conversations` would need a second mapping if the factory wants to reason about them. Two-way sync against a single-writer SQLite file with no HTTP contract is where this turns into a week.

## AGPL-3.0

| Situation | Obligation |
|---|---|
| Read the code (what this note did) | none |
| Run it unmodified, for yourself, and nobody else uses it | none. Keep the notices; there is no distribution |
| Run it unmodified and let colleagues use the dashboard over the network | Source of the version you run must be offered; since it is unmodified that is the upstream repo, which is a link in a footer |
| Modify it and let colleagues use it over the network | AGPL section 13: you must offer those users the modified source |
| Modify it and host it for clients as a service | Same, for those clients, and the whole modified work is AGPL |
| Link our own code into its process as one program | Our code becomes part of the combined work and must be AGPL |
| Talk to it from a separate service over HTTP or MCP | The usual boundary argument applies: an arm's-length separate program is not a derivative, but shipping it inside our product crosses the line |

Two facts that soften this. The NOTICE file records that versions up to and including 0.3.x were released under MIT, and that earlier code keeps its MIT notice, so the 0.3.x tree is a legal fork if we ever wanted the shapes without the copyleft. It also means 0.3.x predates the current sender, the MCP server and the outbox rework, so the escape hatch buys less than it looks.

## Cost: required against recommended

| Item | Required? | What it costs |
|---|---|---|
| Claude Pro or Max, or a ChatGPT plan with Codex | Required. The brain is the CLI, there is no API key and no per-token bill | your existing subscription |
| A mailbox to send from, ideally Google Workspace on a separate sending domain | Required | about $7 a month per mailbox |
| A verifier (Reoon) | Required in practice: without one every address stays `guess` and nothing sends | free to 600 a month, then $1.19 per 1,000 |
| ZeroBounce | Required for Microsoft 365 and Google Workspace domains that accept everything, if you want those to send | 100 free, then $13.80 per 1,000 |
| TrulyInbox (warmup) | Recommended, and API access starts on its paid Starter plan; `sellbird warmup` can only call a mailbox ready by reading it | paid plan, affiliate link in the repo |
| Precleared (per-recipient legal check) | Optional, 10 checks a day with no key; a free key gives 100 a day for 14 days then 25. For UK sole traders and Germany it is the difference between defensible and not | paid beyond the free allowance |
| DataForSEO or Serper (discovery) | Only if you want more businesses than OpenStreetMap holds | $0.372 per 1,000 listings, $1 free credit |
| Hunter | Optional pattern and people lookup | 25 domain searches a month free |
| Apollo, ZoomInfo, Clearbit, Clay | not used at all | n/a |

There is one more cost that is not a bill: it wants a real browser session's worth of setup (OAuth for Gmail or Microsoft 365, SPF, DKIM, DMARC on a dedicated domain, 14 days of warmup) before the first cold email is legal to send.

## Checkpoint

One command that reproduces the three load-bearing facts of this teardown: schema size, signal count, and the absence of tracking.

```bash
cd /tmp/sellbird-read
printf 'tables=%s signals=%s tracking=%s\n' \
  "$(grep -c 'CREATE TABLE IF NOT EXISTS' sellbird/state.py)" \
  "$(grep -c '"code":' sellbird/signals.py)" \
  "$(grep -rn 'open_rate\|track_open\|tracking pixel\|click_track' --include=*.py sellbird | wc -l | tr -d ' ')"
```

What you should see:

```text
tables=31 signals=29 tracking=0
```

A broken read looks like `signals=28` (wrong revision, or `FOUND_IN_SERP` missing) or a tracking count above zero (you are reading a different project or a fork that added a pixel).

## When it goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| `fatal: repository not found` on the clone | Older links point at `ethanplusai/sellbird`, which now redirects, or at the pre-rename `harvey` name | Use the URL from the README badge target: `github.com/thepwizard/sellbird` |
| Docs say 29 signals but the table lists 28 | The prose table omits `FOUND_IN_SERP`, which is in the catalog and emitted by the discover collector | Trust `signals.py`, not the doc table |
| `python3 --version` says 3.9 on macOS | System Python | `brew install python@3.13`, then use that interpreter |
| `sellbird run` starts but nothing ever sends | No verifier key, so every address is `guess`, and `guess` is never sendable | Set `REOON_API_KEY`, then re-verify; the Outbox shows why each email is held |
| Addresses come back `risky` in bulk | Catch-all domains, mostly Microsoft 365 and Google Workspace small business tenants | Add `ZEROBOUNCE_API_KEY`; or accept `risky` deliberately with `send_to_risky: true`, which is a reputation risk |
| Nothing sends between 18:00 and 08:00 | `send_window` is applied in the recipient's time zone and `weekdays_only` is on by default | Adjust `channels.email.send_window`; replies are never held by it |
| Bounces spike and the queue stops | `max_bounce_rate` tripped the kill switch | `sellbird sending resume` after fixing the list, and read `sellbird warmup` for the readiness verdict |
| An opt-out email keeps coming back in exports | It should not: opted-out prospects are excluded from `sellbird export` unless `include_all` is used | Check you are not using `include_all`, and check the suppressions list for a manual removal |
| Lookup of Gmail credentials fails in `quota.py` | It reads the undocumented OAuth usage endpoint and the macOS keychain item `Claude Code-credentials` | Any failure degrades to internal counting; the gauge is cosmetic |

## Limits

- Single operator by design. One SQLite file, one dashboard bound to 127.0.0.1, no tenancy, no roles, no queue. It is not a service to host for clients without a rewrite.
- No open or click tracking. If our factory's playbook needs engagement signals, this rail cannot provide them.
- No built-in `List-Unsubscribe`. For anything resembling bulk mail that is a deliverability and a legal gap, and it is a five-line extension to add.
- Discovery is weak where our customers are. The free source maps premises, so trades that work from a van are thin; the paid listing API fixes coverage at about $0.37 per 1,000.
- Model use is unbounded in cost terms but bounded in time: it queues behind the operator's own CLI usage and throttles at `usage.max_daily_claude_percent` (80) of the subscription's 5-hour window, so throughput depends on a personal plan's limits.
- Three of the 29 signals are catalog-only. `REGISTRY_VERIFIED` has no implementation at all, which is a fair reading of the marketing claim.
- `EMAIL_PATTERN` and `EMAIL_STATUS` never become observations, so the "every fact is a row" promise does not cover the two facts the verifier produces.
- Reply classification, writing and the out-of-office handling are model calls; a wrong classification is possible, which is why opt-out phrase rules run before the model and win.
- Warmup is not included. It reads a third-party warmup service's verdict and nothing more.
- The licence. AGPL-3.0-only from 0.4.0 is a real constraint on any hosted or modified use.

## Where we'd use it

- **The marketing factory (growth.lead, growth.playbook, growth.draft).** The missing piece is the sender, and `gate.py` plus `send_window.py` plus the warmup ramp is the specification for it. Copy the rules, not the process.
- **jobline-lead-desk.** The verifier states and the `_belongs_to_someone_else` rule belong in our gate before a single email leaves: a `guess` that gets sent is the fastest way to burn the sending domain.
- **ggt-agent-desk.** GGT sells a £499 build plus £99 a month, so the per-company stop and the colleague cancellation matter more than the daily cap: one "no" from an owner must silence the whole firm, and it does here.
- **ggt-fleet.** This is where AGPL bites. A staff console that hosts a modified Sellbird for clients means publishing our modifications. Keep it internal and unmodified, or do not use it.
- **Academy.** The one honest teaching artifact here is the send gate: 90-character subjects, 220-word bodies, one link, plain text, postal address, deliverability status checked against the record. That is a lesson with code behind it.

## Verdict

Watch. Borrow the rules, do not adopt the application.

- **(a) Is the verifier worth re-implementing in our gate?** Yes, the policy, which is about 250 lines: MX classification, one pattern, one candidate, four states, never send a guess, never guess an address a colleague could own. The API calls it makes are the same Reoon and ZeroBounce calls we would make anyway, at $1.19 per 1,000 and $13.80 per 1,000.
- **(b) Are the signals worth re-implementing?** Partly. The six free ones that read one homepage (`NO_ONLINE_BOOKING`, `INCUMBENT_AGENCY`, `RUNNING_GOOGLE_ADS`, `NO_SCHEMA_MARKUP`, `TECH_STACK`, `CONTACT_FORM_URL`) are worth a day. The discovery signals are not: they need a paid SERP key, and our trade firms are exactly the cohort OpenStreetMap misses.
- **(c) Use it as our sender rail or keep planning our own?** Keep planning our own. No tracking, no unsubscribe header, single-user SQLite, AGPL, and the reply path only works by owning the mailbox. Its discipline is the value; hosting it as our rail would put a copyleft application inside a commercial product for a sender we can build in a week.
- **(d) Does AGPL rule it out for ggt-fleet?** For a hosted or modified client-facing version, yes. For an internal, unmodified, single-tenant instance that GGT's own desk emails from, no, with the notice kept and the source link visible.

**This week:** write the four-state verifier rules and the pre-send gate into the factory as our own code, and leave Sellbird as a reference checkout at `b9787e4` rather than a dependency.

## Evidence

Read-only. No install, no `pip install`, no `sellbird` command, no mailbox connected, no Claude or ChatGPT credentials entered. The repository was cloned to `/tmp/sellbird-src-67291` purely to read and grep it, which runs no project code.

- `git clone --depth 1 https://github.com/thepwizard/sellbird.git` then `git rev-parse --short HEAD` returned `b9787e4`
- `git log -1 --format='%ci'` returned `2026-12-11 02:23:39 -0500`; `grep -n '^version' pyproject.toml` returned `7:version = "0.5.0"`
- `wc -l` on the key files: `state.py` 3663, `email_finder.py` 847, `gate.py` 529, `config.py` 1313, `profile.py` 1387, `sender.py` 1315, `handler.py` 1716, `signals.py` 424, `importer.py` 121, `export.py` 156, `events.py` (events and webhooks), `mailboxes.py` 682, `send_window.py` 632
- `find . -name '*.py' | wc -l` returned 235
- Files read in full or in the relevant part: `README.md`, `NOTICE`, `LICENSE` (header), `CHANGELOG.md` (to `0.5.0`, dated 2026-11-24), `docs/signals-and-pipeline.md`, `docs/approval-and-sending.md`, `docs/dashboard.md`, `docs/deliverability.md`, `docs/docker.md`, `docs/precleared.md` (excerpt), `sellbird/signals.py`, `sellbird/integrations/email_finder.py`, `sellbird/integrations/quota.py`, `sellbird/importer.py`, `sellbird/export.py`, `sellbird/recommended.py`, `sellbird/deliverability.py` (head), `sellbird/gate.py` (`pre_send_check`), `sellbird/collectors/profile.py` (head and fetch section), `sellbird/agents/sender.py` (limit and drain sections), `sellbird/agents/handler.py` (opt-out, bounce, stop sections), `sellbird/state.py` (schema, suppressions, cancel and stop functions), `sellbird/config.py` (warmup, send window, email and compliance), `sellbird/mailboxes.py` (Inbox), `sellbird/send_window.py` (head), `sellbird/mcp_server.py` (head), `sellbird/events.py` (head), `docker-compose.yml`
- Counted outputs quoted above: `29` catalog codes, `25` distinct emitted codes, `31` CREATE TABLE statements, `0` tracking hits
- Vendor pricing read from `reoon.com/email-verifier` and `zerobounce.net/pricing` on 2026-12-27, not from the repo: Reoon 600 free a month, then $11.90 per 10,000 credits and $9 a month for 500 a day; ZeroBounce $0.0138 per credit, 100 free a month, minimum 2,000 credits at $39
- **NOT RUN:** the application itself. No `sellbird` command, no setup wizard, no dashboard, no discovery run, no send. The task required read-only, so every claim about behaviour is read from source, not observed at runtime.
- **NOT VERIFIED:** real verification accuracy against a live Reoon key, real deliverability of its send window in a mailbox, and whether the Precleared free tier behaves as the docs describe. All three need an account and a mailbox.
- Assumed: a UK sender (Rajat), so PECR rather than CAN-SPAM is the binding rule, and the sending domain would be a new one rather than jobline's or GGT's.
- Machine: macOS 26.7.3, Mac mini, git via Homebrew. Date of reading: 2026-12-27.
