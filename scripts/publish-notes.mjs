#!/usr/bin/env node
/**
 * Publish step for research notes — deterministic, no agent involved.
 *
 * A research byte is not "done" when it is written; it is done when it is validated and live.
 * This is the stage that does it, so it is part of the pipeline rather than something a human
 * remembers to run:
 *
 *   byte written → validate (check-byte) → manifest → build → deploy → stamp `published`
 *
 * If a byte fails validation it is NOT published. The caller (learning-loop.mjs) decides what
 * happens next — that is the pipeline's job, not this script's.
 *
 *   node scripts/publish-notes.mjs [--dry] [--force]
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const BYTES = path.resolve('public/bytes')
const DRY = process.argv.includes('--dry')
const FORCE = process.argv.includes('--force')
const LIVE = 'https://linkvault-five-alpha.vercel.app'

const notes = fs.existsSync(BYTES)
  ? fs.readdirSync(BYTES).filter((f) => f.endsWith('.md') && !f.endsWith('.findings.md'))
  : []

if (!notes.length) process.exit(0)

const readFm = (file) => {
  const raw = fs.readFileSync(path.join(BYTES, file), 'utf8')
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n?/)
  const get = (k) => (fm ? (fm[1].match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) || [])[1]?.trim() : undefined)
  return { raw, published: get('published'), slug: file.replace(/\.md$/, ''), title: get('title') }
}

const unpublished = notes.map(readFm).filter((n) => FORCE || n.published !== 'true')
if (!unpublished.length) process.exit(0)

// never publish a note that fails its own validator
for (const note of unpublished) {
  try {
    execFileSync('node', ['scripts/check-byte.mjs', path.join('public/bytes', `${note.slug}.md`)], { stdio: 'pipe' })
  } catch {
    console.log(`publish: ${note.slug} fails check-byte — not published`)
    process.exit(2)
  }
}

if (DRY) {
  console.log(`publish: [dry] would publish ${unpublished.length}: ${unpublished.map((n) => n.slug).join(', ')}`)
  process.exit(0)
}

try {
  execFileSync('node', ['scripts/update-manifest.mjs'], { stdio: 'pipe' })
  execFileSync('npx', ['vite', 'build', '--logLevel', 'error'], { stdio: 'pipe' })
  const out = execFileSync('vercel', ['--prod', '--yes'], { encoding: 'utf8' })
  if (/limited|Error:/i.test(out)) {
    console.log('publish: deploy blocked by the provider — will retry')
    process.exit(3)
  }
} catch (err) {
  console.log(`publish: build or deploy failed — ${(err.stderr || err.message || '').toString().slice(0, 200)}`)
  process.exit(4)
}

// stamp the notes so the next tick knows they are live
const stamp = new Date().toISOString().slice(0, 10)
for (const note of unpublished) {
  const file = path.join(BYTES, `${note.slug}.md`)
  let raw = fs.readFileSync(file, 'utf8')
  if (/^published:/m.test(raw.split('\n---')[0])) {
    raw = raw.replace(/^published:.*$/m, 'published: true')
  } else {
    raw = raw.replace(/^---\n/, `---\npublished: true\npublished_at: ${stamp}\npublished_url: ${LIVE}\n`)
  }
  fs.writeFileSync(file, raw)
}

console.log(`publish: ${unpublished.length} note(s) live — ${unpublished.map((n) => n.slug).join(', ')}`)
