#!/usr/bin/env node
/**
 * Learning pipeline supervisor — the same shape as spec-loop, for research.
 *
 *   link shared → research task (research-scout) → byte written
 *                                                   ├─ fails validator → one FIX task, then stop
 *                                                   └─ passes         → PUBLISH (deterministic)
 *
 * Publishing is not an agent and not a cron guess: it is the last stage of the pipeline, run
 * here, every tick, only for notes that validate and are not yet stamped `published: true`.
 *
 *   node scripts/learning-loop.mjs [--dry]
 *
 * Kill switch: .learning-loop-pause in this repo.
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const BYTES = path.resolve('public/bytes')
const STATE = path.resolve('state/learning-loop.json')
const BOARD = 'learning'
const MAX_FIXES = 1
const DRY = process.argv.includes('--dry')

if (fs.existsSync(path.resolve('.learning-loop-pause'))) {
  console.log('learning-loop: paused')
  process.exit(0)
}

const run = (args, opts = {}) => execFileSync('hermes', args, { encoding: 'utf8', ...opts })
const say = (m) => console.log(m)

const loadState = () => {
  try { return JSON.parse(fs.readFileSync(STATE, 'utf8')) } catch { return {} }
}
const state = loadState()
const entry = (slug) => (state[slug] = { fixes: 0, ...(state[slug] || {}) })

let tasks = []
try { tasks = JSON.parse(run(['kanban', '--board', BOARD, 'ls', '--json'])) } catch { tasks = [] }
const OPEN = new Set(['ready', 'running', 'todo', 'triage', 'review', 'scheduled', 'blocked'])
const openFor = (slug) =>
  tasks.filter((t) => OPEN.has(t.status) && new RegExp(`\\b${slug}\\b`, 'i').test(`${t.title}\n${t.body || ''}`))

const notes = fs.existsSync(BYTES)
  ? fs.readdirSync(BYTES).filter((f) => f.endsWith('.md') && !f.endsWith('.findings.md'))
  : []

const read = (file) => {
  const raw = fs.readFileSync(path.join(BYTES, file), 'utf8')
  const fm = (raw.match(/^---\n([\s\S]*?)\n---/) || [, ''])[1]
  const get = (k) => (fm.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1]?.trim()
  return { slug: file.replace(/\.md$/, ''), file: path.join(BYTES, file), published: get('published'), title: get('title') }
}

let acted = 0
const publishable = []

for (const file of notes) {
  const note = read(file)
  if (note.published === 'true') continue
  if (openFor(note.slug).length) continue // research or a fix is still in flight

  let valid = true
  try {
    execFileSync('node', ['scripts/check-byte.mjs', note.file], { stdio: 'pipe' })
  } catch {
    valid = false
  }

  if (valid) {
    publishable.push(note.slug)
    continue
  }

  const st = entry(note.slug)
  if (st.fixes >= MAX_FIXES) {
    say(`${note.slug}: still failing its validator after one fix → needs a human`)
    continue
  }
  st.fixes += 1
  say(`${note.slug}: fails check-byte → one fix task`)
  if (!DRY) {
    try {
      const res = run([
        'kanban', '--board', BOARD, 'create',
        `FIX BYTE: ${note.slug}`,
        '--assignee', 'research-scout',
        '--workspace', `dir:${path.resolve('.')}`,
        '--body', `SLUG: ${note.slug}\nNOTE: ${note.file}\n\nYour byte fails the validator. Run:\n  node scripts/check-byte.mjs ${note.file}\nFix every reported problem, keeping the content and the research intact. Do not shorten it to pass. Re-run until PASS.`,
      ])
      say(`  + ${res.trim().split('\n').pop()}`)
    } catch (err) {
      console.error(`  ! could not create fix task: ${err.message}`)
    }
  }
  acted++
}

if (publishable.length) {
  say(`publish: ${publishable.length} validated note(s) not yet live → publishing`)
  if (!DRY) {
    try {
      const out = execFileSync('node', ['scripts/publish-notes.mjs'], { encoding: 'utf8' })
      say(out.trim())
    } catch (err) {
      const code = err.status
      say(`publish: stopped (${code}) — ${(err.stdout || err.message || '').toString().trim().slice(0, 160)}`)
    }
  }
  acted++
}

if (!DRY) {
  fs.mkdirSync(path.dirname(STATE), { recursive: true })
  fs.writeFileSync(STATE, JSON.stringify(state, null, 2))
}
if (acted) say(`learning-loop: ${acted} action(s)`)
