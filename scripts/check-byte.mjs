#!/usr/bin/env node
/**
 * Byte validator. A research note is not "done" unless this passes.
 *
 * The research-scout profile must run this before completing a task:
 *   node scripts/check-byte.mjs public/bytes/<slug>.md
 *
 * Exit 0 = PASS, exit 1 = failures listed. Deliberately strict: the output is meant
 * to be a tutorial a stranger can follow, and these checks are the difference
 * between a tutorial and a pile of notes.
 */

import fs from 'node:fs'

const file = process.argv[2]
if (!file) {
  console.error('usage: node scripts/check-byte.mjs public/bytes/<slug>.md')
  process.exit(1)
}
if (!fs.existsSync(file)) {
  console.error(`✗ no such file: ${file}`)
  process.exit(1)
}

const raw = fs.readFileSync(file, 'utf8')
const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n?/)
const front = fmMatch ? fmMatch[1] : ''
const body = fmMatch ? raw.slice(fmMatch[0].length) : raw

const fail = []
const warn = []

/* ---------------------------------------------------------------- frontmatter */

const REQUIRED_FM = ['title', 'url', 'type', 'tags', 'status', 'verdict', 'date', 'hands_on']
for (const key of REQUIRED_FM) {
  if (!new RegExp(`^${key}:`, 'm').test(front)) fail.push(`frontmatter missing "${key}"`)
}

const verdict = (front.match(/^verdict:\s*(\S+)/m) || [])[1]
if (verdict && !['adopt', 'watch', 'skip'].includes(verdict)) {
  fail.push(`verdict must be adopt | watch | skip (got "${verdict}")`)
}

/* -------------------------------------------------------------------- sections */

const REQUIRED_SECTIONS = [
  'At a glance',
  'What it is',
  'Why it exists',
  'Before you start',
  'Checkpoint',
  'When it goes wrong',
  'Limits',
  "Where we'd use it",
  'Verdict',
  'Evidence',
]

const headings = [...body.matchAll(/^##\s+(.+)$/gm)].map((m) => m[1].trim())
for (const section of REQUIRED_SECTIONS) {
  if (!headings.some((h) => h.toLowerCase() === section.toLowerCase())) {
    fail.push(`missing section "## ${section}"`)
  }
}

/* ----------------------------------------------------------------------- steps */

const steps = [...body.matchAll(/^##\s+Step\s+(\d+)\s*[—:-]\s*(.+)$/gm)]
if (steps.length < 2) {
  fail.push(`needs at least 2 numbered steps ("## Step 1 — ..."), found ${steps.length}`)
}

// split body into step blocks and check each one
const positions = [...body.matchAll(/^##\s+/gm)].map((m) => m.index)
for (const m of steps) {
  const start = m.index
  const nextHeading = positions.find((p) => p > start)
  const block = body.slice(start, nextHeading === undefined ? body.length : nextHeading)

  if (!/```\w+/.test(block)) fail.push(`Step ${m[1]} ("${m[2].slice(0, 40)}") has no fenced code block`)
  if (!/Worked if/i.test(block)) fail.push(`Step ${m[1]} ("${m[2].slice(0, 40)}") has no "Worked if:" line`)
}

/* ------------------------------------------------------------------- evidence */

const evidenceBlock = body.split(/^##\s+Evidence\s*$/m)[1] || ''
if (evidenceBlock && !/`/.test(evidenceBlock)) {
  fail.push('Evidence section has no commands or versions in backticks')
}

/* --------------------------------------------------------------------- hygiene */

const codeBlocks = [...body.matchAll(/```(\w*)\n([\s\S]*?)```/g)]
const unlabelled = codeBlocks.filter((m) => !m[1]).length
if (unlabelled > 0) fail.push(`${unlabelled} code block(s) with no language tag`)

const prose = body
  .replace(/```[\s\S]*?```/g, '')
  .split(/\n{2,}/)
  .map((p) => p.trim())
  .filter((p) => p && !p.startsWith('#') && !p.startsWith('|') && !p.startsWith('-') && !p.startsWith('*'))
const longProse = prose.filter((p) => p.split('\n').length > 6)
if (longProse.length) warn.push(`${longProse.length} prose block(s) longer than 6 lines`)

const banned = ['simply', 'just ', 'obviously', 'seamless', 'powerful']
for (const word of banned) {
  const re = new RegExp(`\\b${word.trim()}\\b`, 'gi')
  const hits = (body.match(re) || []).length
  if (hits) warn.push(`uses "${word.trim()}" ${hits}× — cut it`)
}

if (/[\u{1F300}-\u{1FAFF}\u{2700}-\u{27BF}]/u.test(body)) fail.push('contains emoji')

/* ---------------------------------------------------------------------- report */

const words = body.split(/\s+/).length
console.log(`\nbyte: ${file}`)
console.log(`sections: ${headings.length} · steps: ${steps.length} · code blocks: ${codeBlocks.length} · ~${words} words\n`)

for (const w of warn) console.log(`  ! ${w}`)

if (fail.length) {
  console.log('')
  for (const f of fail) console.log(`  ✗ ${f}`)
  console.log(`\nFAIL — ${fail.length} problem(s). Fix and re-run.\n`)
  process.exit(1)
}

console.log('PASS — this note is a tutorial.\n')
