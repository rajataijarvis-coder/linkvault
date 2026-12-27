#!/usr/bin/env node
/**
 * Links → research queue, automatically.
 *
 * Any link saved in public/links/*.md as an unchecked task becomes a research card on the
 * `learning` board, without a human asking. Bounded so it cannot flood the board:
 *
 *   - only link files from the last WINDOW_DAYS days (new shares; the old backlog stays curated)
 *   - at most MAX_PER_RUN new cards per tick
 *   - skipped when a byte already exists for that URL (comparing normalised URLs)
 *   - skipped when a card for that URL is already on the board, in any state
 *
 *   node scripts/links-queue.mjs [--dry]
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const LINKS = path.resolve('public/links')
const BYTES = path.resolve('public/bytes')
const BOARD = 'learning'
const WINDOW_DAYS = 7
const MAX_PER_RUN = 3
const DRY = process.argv.includes('--dry')

const norm = (u) => u.replace(/^https?:\/\//, '').replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase()

const run = (args) => execFileSync('hermes', args, { encoding: 'utf8' })

/* ---------------------------------------------------------------- what is already known */

const byteUrls = new Set()
if (fs.existsSync(BYTES)) {
  for (const f of fs.readdirSync(BYTES).filter((x) => x.endsWith('.md'))) {
    const raw = fs.readFileSync(path.join(BYTES, f), 'utf8')
    const m = raw.match(/^url:\s*(.+)$/m)
    if (m) byteUrls.add(norm(m[1].trim().replace(/^["']|["']$/g, '')))
  }
}

let tasks = []
try { tasks = JSON.parse(run(['kanban', '--board', BOARD, 'ls', '--json'])) } catch { tasks = [] }
const knownUrls = new Set()
for (const t of tasks) {
  const hay = `${t.title || ''}\n${t.body || ''}`
  for (const m of hay.matchAll(/https?:\/\/[^\s)"']+/g)) knownUrls.add(norm(m[0]))
}

/* ------------------------------------------------------------------------- the links */

const cutoff = Date.now() - WINDOW_DAYS * 86400_000
const files = fs.existsSync(LINKS)
  ? fs.readdirSync(LINKS).filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f)).sort().reverse()
  : []

const candidates = []
for (const file of files) {
  const day = file.replace('.md', '')
  if (new Date(`${day}T12:00:00`).getTime() < cutoff) continue
  const raw = fs.readFileSync(path.join(LINKS, file), 'utf8')
  for (const line of raw.split('\n')) {
    const m = line.match(/^- \[ \] \[([^\]]+)\]\(([^)]+)\)(?:\s*-\s*(.*))?$/)
    if (!m) continue
    const [, title, url, desc = ''] = m
    const key = norm(url)
    if (byteUrls.has(key) || knownUrls.has(key)) continue
    candidates.push({ title: title.trim(), url: url.trim(), desc: desc.trim(), day })
  }
}

if (!candidates.length) process.exit(0)

const batch = candidates.slice(0, MAX_PER_RUN)

/* ------------------------------------------------------------------------ the briefs */

function briefFor({ title, url, desc }) {
  const isRepo = /github\.com|gitlab\.com/i.test(url)
  const isVideo = /youtube\.com|youtu\.be|vimeo\.com/i.test(url)
  const slug = url
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/github\.com\//i, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 48)

  const kind = isRepo ? 'repository' : isVideo ? 'video' : 'article'

  return `SOURCE: ${url}
TITLE: ${title}
SLUG: ${slug}
WHAT WE WERE TOLD: ${desc || '(no description saved)'}

This link was queued automatically from LinkVault, so nobody has written a bespoke brief. That is
your job first: work out what this ${kind} actually is from the source itself, then research it to
the standing standard.

READ FIRST
- The primary source in full${isVideo ? ' — get the transcript, do not rely on the title or the description' : ''}${isRepo ? ' — README, docs, and the actual code, not just the landing page' : ''}.
- /Users/rajatjarvis/.hermes/profiles/research-scout/SOUL.md — the ten-section tutorial template.

WHAT A GOOD NOTE LOOKS LIKE FOR THIS ${kind.toUpperCase()}
${isRepo
    ? '- Establish what it is, what it needs, and whether it runs: clone it, install it, and run the smallest real thing it offers. Capture commands and output.\n- Judge it against what Rajat already runs (Hermes agents, Next.js products, Docker, VPS deployments). Say whether it helps, and what it would replace.'
    : isVideo
      ? '- Extract the actual claims and the demonstrations, with timestamps. Distinguish what the speaker proved from what they asserted.\n- Rebuild the smallest demonstrated thing yourself if the video shows one; otherwise say plainly that it was watched, not run.'
      : '- Separate the argument from the evidence. Note who the author is and what they are selling, if anything.\n- Turn the useful part into something Rajat can do in under an hour, with a real check that it worked.'}

THEN
- Write the byte to /Users/rajatjarvis/Downloads/projects/linkvault/public/bytes/${slug}.md in the ten-section format.
- "Where we'd use it" must name a real product of his (JobLine, FrankMate, ggt-fleet, the academy) or say plainly that it is not relevant.
- Be willing to conclude skip. Not everything shared deserves adoption.

MANDATORY before completing:
  node /Users/rajatjarvis/Downloads/projects/linkvault/scripts/check-byte.mjs /Users/rajatjarvis/Downloads/projects/linkvault/public/bytes/${slug}.md
Must print PASS.`
}

/* -------------------------------------------------------------------------- create */

let created = 0
for (const c of batch) {
  const body = briefFor(c)
  if (DRY) {
    console.log(`links-queue: [dry] would queue "${c.title}" (${c.url})`)
    created++
    continue
  }
  try {
    const res = run([
      'kanban', '--board', BOARD, 'create',
      `RESEARCH: ${c.title.slice(0, 80)}`,
      '--assignee', 'research-scout',
      '--workspace', `dir:${path.resolve('/Users/rajatjarvis/Downloads/projects/learning-lab')}`,
      '--body', body,
    ])
    console.log(`links-queue: queued "${c.title.slice(0, 60)}" → ${res.trim().split('\n').pop()}`)
    created++
  } catch (err) {
    console.error(`links-queue: could not queue "${c.title}": ${err.message}`)
  }
}

if (created) console.log(`links-queue: ${created} new research card(s)`)
