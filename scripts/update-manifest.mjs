import fs from 'fs';
import path from 'path';

/* Two manifests:
   1. links/manifest.json  — the dated link files
   2. bytes/manifest.json  — the research notes, with their frontmatter parsed
      so the app can list them without fetching every file. */

const linksDir = path.resolve('public/links');
const linksManifest = path.join(linksDir, 'manifest.json');

const files = fs
  .readdirSync(linksDir)
  .filter((f) => /^\d{4}-\d{2}-\d{2}\.md$/.test(f))
  .sort();

fs.writeFileSync(linksManifest, JSON.stringify(files, null, 0));
console.log(`Links manifest: ${files.length} date files.`);

/* ------------------------------------------------------------------- bytes */

const bytesDir = path.resolve('public/bytes');

function parseFrontmatter(text) {
  const m = text.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  const data = {};
  if (!m) return { data, body: text };
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^([a-zA-Z_]+):\s*(.*)$/);
    if (!kv) continue;
    let [, key, value] = kv;
    value = value.trim();
    if (/^\[.*\]$/.test(value)) {
      value = value
        .slice(1, -1)
        .split(',')
        .map((v) => v.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    } else {
      value = value.replace(/^["']|["']$/g, '');
      if (value === 'true') value = true;
      else if (value === 'false') value = false;
    }
    data[key] = value;
  }
  return { data, body: text.slice(m[0].length) };
}

function summarise(body) {
  const plain = body
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#{1,6}\s.*$/gm, ' ')
    .replace(/[*_`>]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const sentence = plain.split(/(?<=\.)\s/)[0] || plain;
  return sentence.length > 190 ? sentence.slice(0, 187).trimEnd() + '…' : sentence;
}

if (fs.existsSync(bytesDir)) {
  const notes = fs
    .readdirSync(bytesDir)
    .filter((f) => f.endsWith('.md'))
    .map((file) => {
      const text = fs.readFileSync(path.join(bytesDir, file), 'utf8');
      const { data, body } = parseFrontmatter(text);
      return {
        file,
        slug: file.replace(/\.md$/, ''),
        title: data.title || file.replace(/\.md$/, ''),
        url: data.url || '',
        type: data.type || 'note',
        tags: Array.isArray(data.tags) ? data.tags : data.tags ? [data.tags] : [],
        status: data.status || 'read-only',
        verdict: data.verdict || 'watch',
        date: data.date || '',
        hands_on: data.hands_on === true,
        summary: summarise(body),
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  fs.writeFileSync(path.join(bytesDir, 'manifest.json'), JSON.stringify(notes, null, 0));
  console.log(`Bytes manifest: ${notes.length} research notes.`);
} else {
  console.log('Bytes manifest: no public/bytes directory yet.');
}
