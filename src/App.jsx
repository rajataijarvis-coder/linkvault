import { useState, useEffect, useMemo } from 'react'
import './App.css'

/* ------------------------------------------------------------------ markdown */

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function inline(text) {
  return escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
}

function renderMarkdown(md) {
  const lines = md.split('\n')
  const out = []
  let list = null
  let para = []
  let code = null
  let codeLang = 'text'

  const flushPara = () => {
    if (para.length) {
      out.push(`<p>${inline(para.join(' ').trim())}</p>`)
      para = []
    }
  }
  const flushList = () => {
    if (list) {
      const tag = list.ordered ? 'ol' : 'ul'
      out.push(`<${tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${tag}>`)
      list = null
    }
  }
  const flushAll = () => {
    flushPara()
    flushList()
  }

  for (const raw of lines) {
    const line = raw.replace(/\s+$/, '')

    // fenced code
    if (/^```/.test(line)) {
      if (code === null) {
        flushAll()
        code = []
        codeLang = (line.match(/^```(\w+)/) || [])[1] || 'text'
      } else {
        out.push(`<pre data-lang="${codeLang || 'text'}"><code>${escapeHtml(code.join('\n'))}</code></pre>`)
        code = null
      }
      continue
    }
    if (code !== null) {
      code.push(raw)
      continue
    }

    if (!line.trim()) { flushAll(); continue }

    const heading = line.match(/^(#{1,6})\s+(.*)$/)
    if (heading) {
      flushAll()
      const level = Math.min(heading[1].length + 1, 4) // # -> h2, ## -> h3, ### -> h4
      const text = heading[2].replace(/\*\*/g, '')
      out.push(`<h${level} id="${slugify(text)}">${inline(heading[2])}</h${level}>`)
      continue
    }

    // tables: | a | b |  with a | --- | --- | separator
    if (/^\|.*\|\s*$/.test(line)) {
      flushAll()
      const rows = []
      let i = lines.indexOf(raw)
      for (let j = i; j < lines.length; j++) {
        const l = lines[j].trim()
        if (!/^\|.*\|$/.test(l)) break
        rows.push(l)
      }
      const cells = (r) => r.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
      const isSep = (r) => cells(r).every((c) => /^:?-{2,}:?$/.test(c))
      const head = rows.length && !isSep(rows[0]) && cells(rows[0]).some((c) => c) ? cells(rows[0]) : null
      const bodyRows = rows.filter((r) => !isSep(r)).slice(head ? 1 : 0)
      const html =
        (head ? `<thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead>` : '') +
        `<tbody>${bodyRows.map((r) => `<tr>${cells(r).map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody>`
      out.push(`<table>${html}</table>`)
      // consume every line of the table so it cannot render twice
      for (let k = 0; k < rows.length; k++) lines[i + k] = ''
      continue
    }

    if (/^>/.test(line)) {
      flushAll()
      out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`)
      continue
    }

    if (/^\s*(-|\*)\s+/.test(line)) {
      flushPara()
      if (!list || list.ordered) { flushList(); list = { ordered: false, items: [] } }
      list.items.push(line.replace(/^\s*(-|\*)\s+/, ''))
      continue
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      flushPara()
      if (!list || !list.ordered) { flushList(); list = { ordered: true, items: [] } }
      list.items.push(line.replace(/^\s*\d+\.\s+/, ''))
      continue
    }

    // plain text; a new paragraph starts after a blank line (already flushed)
    if (list) flushList()
    para.push(line.trim())
  }
  flushAll()
  return out.join('\n')
}

/* -------------------------------------------------------------------- helpers */

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

function prettyDate(iso) {
  try {
    return new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return iso
  }
}

const VERDICT_CLASS = { adopt: 'v-adopt', watch: 'v-watch', skip: 'v-skip' }

/* ------------------------------------------------------------------------ app */

function App() {
  const [links, setLinks] = useState([])
  const [bytes, setBytes] = useState([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState('library')
  const [search, setSearch] = useState('')
  const [activeTag, setActiveTag] = useState(null)
  const [openByte, setOpenByte] = useState(null)
  const [byteBody, setByteBody] = useState('')

  useEffect(() => {
    loadAll()
  }, [])

  useEffect(() => {
    function onKey(e) {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault()
        document.getElementById('lv-search')?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  async function loadAll() {
    await Promise.all([loadLinks(), loadBytes()])
    setLoading(false)
  }

  async function loadLinks() {
    try {
      const res = await fetch('/links/manifest.json')
      if (!res.ok) throw new Error('no manifest')
      const files = await res.json()
      const results = await Promise.all(
        files.map(async (file) => {
          try {
            const r = await fetch(`/links/${file}`)
            if (!r.ok) return []
            const text = await r.text()
            const date = file.replace('.md', '')
            return parseMarkdownLinks(text, date).map((l) => ({ ...l, date }))
          } catch {
            return []
          }
        })
      )
      const all = results.flat().sort((a, b) => (a.date < b.date ? 1 : -1))
      setLinks(all)
    } catch {
      setLinks([])
    }
  }

  async function loadBytes() {
    try {
      const res = await fetch('/bytes/manifest.json')
      if (!res.ok) throw new Error('no bytes yet')
      const list = await res.json()
      setBytes(list)
    } catch {
      setBytes([])
    }
  }

  function parseMarkdownLinks(text, date) {
    const out = []
    for (const line of text.split('\n')) {
      const m = line.match(/^-\s*\[[\sx]\]\s*\[([^\]]+)\]\(([^)]+)\)(?:\s+-\s+(.+))?$/i)
        || line.match(/^-\s*\[([^\]]+)\]\(([^)]+)\)(?:\s+-\s+(.+))?$/i)
      if (m) {
        out.push({ title: m[1].trim(), url: m[2].trim(), desc: m[3] ? m[3].trim() : '', done: /\[x\]/i.test(line) })
      }
    }
    return out
  }

  useEffect(() => {
    if (!byteBody) return
    const pres = document.querySelectorAll('.prose pre')
    pres.forEach((pre) => {
      if (pre.querySelector('.copybtn')) return
      const btn = document.createElement('button')
      btn.className = 'copybtn'
      btn.type = 'button'
      btn.textContent = 'Copy'
      btn.addEventListener('click', async () => {
        const code = pre.querySelector('code')
        try {
          await navigator.clipboard.writeText(code ? code.innerText : '')
          btn.textContent = 'Copied'
          setTimeout(() => (btn.textContent = 'Copy'), 1400)
        } catch {
          btn.textContent = 'Select'
        }
      })
      pre.appendChild(btn)
    })

    document.querySelectorAll('.prose table').forEach((table) => {
      if (table.parentElement?.classList.contains('tablewrap')) return
      const wrap = document.createElement('div')
      wrap.className = 'tablewrap'
      table.parentNode.insertBefore(wrap, table)
      wrap.appendChild(table)
    })
  }, [byteBody])

  async function openByteDetail(byte) {
    setOpenByte(byte)
    setByteBody('')
    try {
      const res = await fetch(`/bytes/${byte.file}`)
      const text = await res.text()
      setByteBody(text.replace(/^---[\s\S]*?---\s*/, ''))
    } catch {
      setByteBody('_Could not load this note._')
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const allTags = useMemo(() => {
    const set = new Set()
    bytes.forEach((b) => (b.tags || []).forEach((t) => set.add(t)))
    return [...set].sort()
  }, [bytes])

  const filteredLinks = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return links
    return links.filter(
      (l) =>
        l.title.toLowerCase().includes(q) ||
        l.desc.toLowerCase().includes(q) ||
        domainOf(l.url).toLowerCase().includes(q)
    )
  }, [links, search])

  const groupedLinks = useMemo(() => {
    const map = new Map()
    filteredLinks.forEach((l) => {
      if (!map.has(l.date)) map.set(l.date, [])
      map.get(l.date).push(l)
    })
    return [...map.entries()]
  }, [filteredLinks])

  const filteredBytes = useMemo(() => {
    let list = bytes
    if (activeTag) list = list.filter((b) => (b.tags || []).includes(activeTag))
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          (b.summary || '').toLowerCase().includes(q) ||
          (b.tags || []).join(' ').toLowerCase().includes(q)
      )
    }
    return list
  }, [bytes, activeTag, search])

  const stats = useMemo(() => {
    const domains = new Set(links.map((l) => domainOf(l.url)))
    return {
      links: links.length,
      domains: domains.size,
      bytes: bytes.length,
      tried: bytes.filter((b) => b.hands_on).length,
    }
  }, [links, bytes])

  /* -------------------------------------------------------------------- views */

  function Header() {
    return (
      <header className="topbar">
        <div className="shell topbar-inner">
          <div className="brand">
            <span className="mark" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16">
                <path d="M6 4h9l3 3v13H6z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
                <path d="M9 9h6M9 12.5h6M9 16h4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </span>
            <span className="brand-name">LinkVault</span>
            <span className="brand-sep">/</span>
            <span className="brand-sub">learning library</span>
          </div>
          <nav className="tabs">
            <button className={tab === 'library' ? 'tab on' : 'tab'} onClick={() => { setTab('library'); setOpenByte(null) }}>
              Library <span className="count">{stats.links}</span>
            </button>
            <button className={tab === 'research' ? 'tab on' : 'tab'} onClick={() => { setTab('research'); setOpenByte(null) }}>
              Research <span className="count">{stats.bytes}</span>
            </button>
          </nav>
        </div>
      </header>
    )
  }

  function Hero() {
    return (
      <section className="hero">
        <div className="shell">
          <div className="eyebrow">Everything worth keeping, in one place</div>
          <h1>
            Links go in.
            <br />
            <span className="muted">Research comes out.</span>
          </h1>
          <p className="lede">
            Every link is a bookmark. The ones worth understanding get read, run locally, written up as a note, and only
            then handed to you as something you can follow.
          </p>
          <div className="statrow">
            <div className="stat"><b>{stats.links}</b><span>links saved</span></div>
            <div className="stat"><b>{stats.domains}</b><span>sources</span></div>
            <div className={stats.bytes ? 'stat' : 'stat zero'}><b>{stats.bytes}</b><span>research notes</span></div>
            <div className={stats.tried ? 'stat' : 'stat zero'}><b>{stats.tried}</b><span>actually run</span></div>
          </div>
        </div>
      </section>
    )
  }

  function SearchBar() {
    return (
      <div className="shell toolbar">
        <div className="searchwrap">
          <svg className="searchicon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <path d="M10.4 10.4L14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          <input
            id="lv-search"
            className="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'library' ? 'Search links, descriptions, domains…' : 'Search notes and tags…'}
          />
          <kbd className="kbd">/</kbd>
        </div>
        {tab === 'research' && allTags.length > 0 && (
          <div className="chips">
            <button className={!activeTag ? 'chip on' : 'chip'} onClick={() => setActiveTag(null)}>All</button>
            {allTags.map((t) => (
              <button key={t} className={activeTag === t ? 'chip on' : 'chip'} onClick={() => setActiveTag(activeTag === t ? null : t)}>
                {t}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  function Library() {
    if (loading) return <div className="shell empty">Loading the library…</div>
    if (!filteredLinks.length) return <div className="shell empty">Nothing matches that search.</div>

    return (
      <div className="shell">
        {groupedLinks.map(([date, items]) => (
          <section key={date} className="dayblock">
            <div className="dayhead">
              <span className="day">{prettyDate(date)}</span>
              <span className="daycount">{items.length} {items.length === 1 ? 'link' : 'links'}</span>
            </div>
            <div className="cards">
              {items.map((l) => (
                <article key={l.url + l.title} className="card link">
                  <div className="card-main">
                    <a className="card-title" href={l.url} target="_blank" rel="noreferrer">{l.title}</a>
                    {l.desc && <p className="card-desc">{l.desc}</p>}
                  </div>
                  <div className="card-foot">
                    <span className="pill">{domainOf(l.url)}</span>
                    {l.done ? <span className="pill done">read</span> : <span className="pill queued">queued</span>}
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    )
  }

  function Research() {
    if (openByte) return <ByteReader />

    if (loading) return <div className="shell empty">Loading notes…</div>
    if (!bytes.length) {
      return (
        <div className="shell empty">
          <b>No research notes yet.</b>
          <p>The research agent writes them here as it finishes each one. Send a link and it gets queued.</p>
        </div>
      )
    }
    if (!filteredBytes.length) return <div className="shell empty">No note matches that filter.</div>

    return (
      <div className="shell">
        <div className="cards research-grid">
          {filteredBytes.map((b) => (
            <article key={b.file} className="card note" onClick={() => openByteDetail(b)}>
              <div className="note-top">
                <span className={`verdict ${VERDICT_CLASS[b.verdict] || 'v-watch'}`}>{b.verdict || 'note'}</span>
                {b.hands_on ? <span className="pill run">run locally</span> : <span className="pill">read only</span>}
              </div>
              <h3>{b.title}</h3>
              {b.summary && <p className="card-desc">{b.summary}</p>}
              <div className="card-foot">
                <span className="pill">{b.type || 'note'}</span>
                {(b.tags || []).slice(0, 3).map((t) => (
                  <span key={t} className="pill ghost">#{t}</span>
                ))}
                <span className="readmore">Read →</span>
              </div>
            </article>
          ))}
        </div>
      </div>
    )
  }

  function ByteReader() {
    const toc = byteBody
      ? [...byteBody.matchAll(/^(##|###)\s+(.+)$/gm)]
          .filter((m) => !/^##\s+Step/gi.test(m[0]) || true)
          .map((m) => ({ level: m[1].length, text: m[2].replace(/\*\*/g, '').trim() }))
      : []

    return (
      <div className="shell">
        <button className="back" onClick={() => { setOpenByte(null); setByteBody('') }}>← Back to research</button>
        <div className="reader-layout">
        <aside className="toc">
          <div className="toc-label">On this page</div>
          {toc.map((h) => (
            <a key={h.text} className={h.level === 3 ? 'toc-link sub' : 'toc-link'} href={`#${slugify(h.text)}`}>
              {h.text}
            </a>
          ))}
        </aside>
        <article className="reader">
          <div className="note-top">
            <span className={`verdict ${VERDICT_CLASS[openByte.verdict] || 'v-watch'}`}>{openByte.verdict || 'note'}</span>
            {openByte.hands_on ? <span className="pill run">run locally</span> : <span className="pill">read only</span>}
            {openByte.date && <span className="pill ghost">{prettyDate(openByte.date)}</span>}
          </div>
          <h1>{openByte.title}</h1>
          <div className="reader-meta">
            {(openByte.tags || []).map((t) => (
              <span key={t} className="pill ghost">#{t}</span>
            ))}
            {openByte.url && (
              <a className="pill src" href={openByte.url} target="_blank" rel="noreferrer">
                {domainOf(openByte.url)} ↗
              </a>
            )}
          </div>
          {byteBody ? (
            <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(byteBody) }} />
          ) : (
            <p className="empty">Loading…</p>
          )}
        </article>
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <Header />
      {!openByte && <Hero />}
      {!openByte && <SearchBar />}
      <main>{tab === 'library' ? <Library /> : <Research />}</main>
      <footer className="foot">
        <div className="shell foot-inner">
          <span>LinkVault — a Green Groove tool</span>
          <span className="foot-meta">{stats.links} links · {stats.bytes} notes · nothing here is deleted by accident</span>
        </div>
      </footer>
    </div>
  )
}

export default App
