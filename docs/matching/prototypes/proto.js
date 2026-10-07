/* Shared bits of the matching prototypes: the fake community (data.js), the viewer and the
   display mode from the URL, avatars, the tab bar, the profile sheet and the notes panel.
   Plain script (no modules), so every page opens from disk. */
;(function () {
  const M = window.MATCHING
  const byId = Object.fromEntries(M.members.map((m) => [m.id, m]))
  const q = new URLSearchParams(location.search)
  const embed = q.has('embed')
  if (embed) document.documentElement.classList.add('embed')

  const preferred = M.members.find((m) => m.name === 'Hannah Haas') ?? M.members.find((m) => m.tier === 'full')
  const state = { me: byId[q.get('me')] ? q.get('me') : preferred.id, zahl: q.get('zahl') ?? 'keine' }
  const me = () => byId[state.me]

  // ------------------------------------------------------------ small helpers
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const hash = (s) => [...s].reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), 2166136261)
  const norm = (t) => String(t ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ß ]/g, ' ').replace(/\b(der|die|das|the|a|an|ein|eine)\b/g, ' ').replace(/\s+/g, ' ').trim()
  const first = (m) => m.name.split(' ')[0]
  const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild }

  const AV = ['#D4ADA1', '#E1C299', '#A0BAB7', '#CFC5B8', '#E7BDB1', '#C9B8A8']
  function avatar(m, size = 40, cls = '') {
    const initials = m.name.split(' ').map((p) => p[0]).slice(0, 2).join('')
    return `<span class="avatar ${cls}" style="width:${size}px;height:${size}px;background:${AV[hash(m.id) % 6]};font-size:${Math.round(size * 0.4)}px" aria-hidden="true">${esc(initials)}</span>`
  }

  const pair = (a, b) => M.pairs[a][b]
  /** Everyone but her, best first. */
  function others(id = state.me) {
    return M.members.filter((m) => m.id !== id).map((m) => ({ m, p: pair(id, m.id) })).sort((x, y) => y.p.s - x.p.s)
  }
  /** What the chosen display mode shows for a pair: '' when no number/word. */
  function fit(p, mode = state.zahl) {
    if (mode === 'prozent') return `${p.d.raw} %`
    if (mode === 'gestreckt') return `${p.d.stretched} %`
    if (mode === 'worte') return M.tierLabels[p.d.tier]
    return ''
  }
  const reasons = (p, n = 3, withSpark = false) => p.r.filter(([f]) => withSpark || f !== 'spark').slice(0, n).map(([, t]) => t)
  const spark = (p) => p.r.filter(([f]) => f === 'spark').map(([, t]) => t)[0]

  /** A fixed, believable set of connections for whoever is viewing. */
  function connection(a, b) {
    const k = hash([a, b].sort().join('|')) % 19
    if (k < 2) return 'connected'
    if (k === 2) return a < b ? 'incoming' : 'requested'
    if (k === 3) return a < b ? 'requested' : 'incoming'
    return 'none'
  }

  // ------------------------------------------------------------ icons
  const ICON = {
    map: '<path d="M9 4 3.5 6.2v13.3L9 17.3l6 2.5 5.5-2.3V4.2L15 6.5 9 4Z"/><path d="M9 4v13.3M15 6.5v13.3"/>',
    inbox: '<path d="M3.5 13.5h4l1.4 2.6h6.2l1.4-2.6h4"/><path d="M6.2 5.5h11.6l2.7 8v3.6a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2v-3.6l2.7-8Z"/>',
    person: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c1.3-3.6 3.9-5.4 7.2-5.4s5.9 1.8 7.2 5.4"/>',
    people: '<circle cx="9" cy="8.6" r="3.2"/><path d="M3.4 19.4c1-3 3.1-4.6 5.6-4.6s4.6 1.6 5.6 4.6"/><circle cx="16.6" cy="9.4" r="2.5"/><path d="M15.7 14.6c2.3 0 4 1.3 4.9 3.9"/>',
    book: '<path d="M4.6 5.6a2.1 2.1 0 0 1 2.1-2.1h12.7v15H6.7a2.1 2.1 0 0 0-2.1 2.1V5.6Z"/><path d="M4.6 18.4h14.8"/>',
    chevronRight: '<path d="m9.5 5 7 7-7 7"/>',
    chevronLeft: '<path d="m14.5 5-7 7 7 7"/>',
    close: '<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>',
    eyeOff: '<path d="M4 4l16 16"/><path d="M9.9 5.3A9.6 9.6 0 0 1 12 5c5 0 8.5 5 8.5 7 0 .9-.7 2.4-2 3.8M6.2 7.2C4.4 8.6 3.5 10.6 3.5 12c0 2 3.5 7 8.5 7 1.4 0 2.7-.4 3.8-1"/>',
  }
  const icon = (name, size = 24, stroke = 1.6) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`

  // ------------------------------------------------------------ the phone
  function tabBar(items, active) {
    return `<nav class="tabbar">${items.map((t) => `<a class="tab ${t.key === active ? 'on' : ''}" ${t.href ? `href="${t.href}${location.search}"` : ''}>${icon(t.icon, 24, t.key === active ? 1.8 : 1.5)}${t.dot ? '<span class="dot"></span>' : ''}<span>${t.label}</span></a>`).join('')}</nav>`
  }
  const TABS = {
    classic: [{ key: 'karte', icon: 'map', label: 'Karte' }, { key: 'inbox', icon: 'inbox', label: 'Inbox', dot: true }, { key: 'profil', icon: 'person', label: 'Profil' }],
    four: [{ key: 'karte', icon: 'map', label: 'Karte' }, { key: 'leserinnen', icon: 'people', label: 'Leserinnen' }, { key: 'inbox', icon: 'inbox', label: 'Inbox', dot: true }, { key: 'profil', icon: 'person', label: 'Profil' }],
  }

  const statusbar = `<div class="statusbar"><span>9:41</span><span class="island"></span><span class="icons">
    <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="#262A3A"/><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="#262A3A"/><rect x="10" y="3" width="3" height="9" rx="1" fill="#262A3A"/><rect x="15" y="0" width="3" height="12" rx="1" fill="#262A3A"/></svg>
    <svg width="25" height="12" viewBox="0 0 25 12"><rect x=".5" y=".5" width="21" height="11" rx="3.5" fill="none" stroke="#262A3A" opacity=".4"/><rect x="2" y="2" width="16" height="8" rx="2" fill="#262A3A"/><rect x="23" y="4" width="1.5" height="4" rx=".75" fill="#262A3A" opacity=".4"/></svg></span></div>`

  /**
   * Build the page: the phone (status bar, a screen, the tab bar, the sheet) and, unless
   * embedded in the overview, the notes panel with the viewer and the display switch.
   */
  function mount({ notes, tabs = TABS.classic, active, controls = ['me', 'zahl'], extraControls = '', render }) {
    document.title = `${notes.title} — Matching-Prototyp`
    const stage = h(`<div class="stage"></div>`)
    const phone = h(`<div class="phone">${statusbar}<div class="screen"></div>${tabs ? tabBar(tabs, active) : ''}<div class="homebar"></div><div class="dim"></div><div class="sheet" role="dialog"><div class="grabber"></div><button class="close" aria-label="Schließen">${icon('close', 18)}</button><div class="content"></div><div class="footer"></div></div></div>`)
    stage.append(phone)
    if (!embed) stage.append(h(`<aside class="notes">${notesHtml(notes, controls, extraControls)}</aside>`))
    document.body.append(stage)
    phone.querySelector('.dim').onclick = closeSheet
    phone.querySelector('.close').onclick = closeSheet
    if (!embed) wireControls(stage)
    render(phone.querySelector('.screen'), phone)
    if (q.get('open')) openSheet(byId[q.get('open')] ?? others()[0].m, sheetDefaults)
  }

  function notesHtml(notes, controls, extra) {
    const opts = M.members.map((m) => `<option value="${m.id}" ${m.id === state.me ? 'selected' : ''}>${esc(m.name)} — ${esc(m.city)} (${{ full: 'volles Profil', some: 'halbes Profil', minimal: 'nur Pflichtfelder' }[m.tier]})</option>`).join('')
    const zahl = [['keine', 'Keine Zahl'], ['worte', 'Worte'], ['prozent', 'Prozent (roh)'], ['gestreckt', 'Prozent (gestreckt)']]
    return `<div class="kicker">${esc(notes.kicker)}</div><h1>${esc(notes.title)}</h1>${notes.html}
      ${controls.includes('me') ? `<label for="me">Ansehen als</label><select id="me">${opts}</select>` : ''}
      ${controls.includes('zahl') ? `<label>Anzeige</label><div class="seg" data-param="zahl">${zahl.map(([k, l]) => `<button aria-pressed="${state.zahl === k}" data-v="${k}">${l}</button>`).join('')}</div>` : ''}
      ${extra}
      <div class="nav"><a href="index.html">← Alle Prototypen</a><a href="../ideas.md">Ideen</a></div>`
  }
  function wireControls(root) {
    root.querySelector('#me')?.addEventListener('change', (e) => setParam('me', e.target.value))
    root.querySelectorAll('.seg[data-param] button').forEach((b) => (b.onclick = () => setParam(b.parentElement.dataset.param, b.dataset.v)))
  }
  function setParam(k, v) {
    q.set(k, v)
    q.delete('open')
    location.search = q.toString()
  }

  // ------------------------------------------------------------ the profile sheet
  let sheetDefaults = { fit: 'tile' }
  function shared(a, b) {
    const set = (xs) => new Set(xs.map(norm))
    const inter = (x, y) => new Set([...set(x)].filter((v) => set(y).has(v)))
    return {
      weekends: inter(a.weekends, b.weekends),
      genres: new Set(a.genres.filter((g) => b.genres.includes(g) && g !== 'andere')),
      top: inter(a.top.map((x) => x.title), b.top.map((x) => x.title)),
      hate: inter((a.hate ?? []).map((x) => x.title), (b.hate ?? []).map((x) => x.title)),
      sub: inter((a.subBooks ?? []).map((x) => x.title), (b.subBooks ?? []).map((x) => x.title)),
      screens: inter(a.screens ?? [], b.screens ?? []),
      hobbies: new Set((a.hobbies ?? []).filter((x) => (b.hobbies ?? []).includes(x) && x !== 'andere')),
      drinks: new Set((a.drinks ?? []).filter((x) => (b.drinks ?? []).includes(x) && x !== 'andere')),
    }
  }

  /** The body of a profile, as "Kacheln" (docs/DESIGN.md §7), with shared things marked when asked. */
  function profileBody(m, { marks = false } = {}) {
    const s = marks ? shared(me(), m) : null
    const mk = (kind, value, html) => (s && s[kind].has(kind === 'genres' || kind === 'hobbies' || kind === 'drinks' ? value : norm(value)) ? `<span class="mark">${html}</span>` : html)
    const genreName = (g) => (g === 'andere' ? m.genreOther ?? 'Andere' : M.genreLabels[g])
    const tiles = []
    if (m.weekends.length) tiles.push(`<section class="tile"><div class="row"><h3 class="section grow">Wochenenden</h3><span class="caption faint tnum">${m.weekends.length}</span></div><ul class="sparkle body" style="margin-top:8px">${m.weekends.map((w) => `<li>${mk('weekends', w, esc(w))}</li>`).join('')}</ul></section>`)
    const hate = m.hate ?? []
    tiles.push(`<div style="display:grid;grid-template-columns:${hate.length ? '1fr 1fr' : '1fr'};gap:8px">
      <section class="tile"><h3 class="section">Lieblingsgenres</h3><ul class="sparkle label" style="margin-top:8px">${m.genres.map((g) => `<li>${mk('genres', g, esc(genreName(g)))}</li>`).join('')}</ul></section>
      ${hate.length ? `<section class="tile"><h3 class="section">Nicht meins</h3><ul style="list-style:none;padding:0;margin:8px 0 0" class="gap-sm">${hate.map((b) => `<li class="label muted">${mk('hate', b.title, esc(b.title))}${b.author ? `<span class="caption faint" style="display:block">${esc(b.author)}</span>` : ''}</li>`).join('')}</ul></section>` : ''}
    </div>`)
    tiles.push(`<section class="tile"><h3 class="section">Top 3</h3><ul class="sparkle body" style="margin-top:8px">${m.top.map((b) => `<li>${mk('top', b.title, `<span>${esc(b.title)}</span>`)}${b.author ? `<span class="muted"> — ${esc(b.author)}</span>` : ''}</li>`).join('')}</ul></section>`)
    if (m.bio) tiles.push(`<section class="tile"><h3 class="section">Über mich</h3><div class="callout quote" style="margin-top:8px">${esc(m.bio)}</div></section>`)
    const more = []
    if (m.screens?.length) more.push(`<section class="tile"><h3 class="section">Top 3 Serien &amp; Filme</h3><ul class="sparkle label" style="margin-top:8px">${m.screens.map((t) => `<li>${mk('screens', t, esc(t))}</li>`).join('')}</ul></section>`)
    if (m.subBooks?.length) more.push(`<section class="tile"><h3 class="section">SuB-Leichen</h3><ul class="sparkle label" style="margin-top:8px">${m.subBooks.map((b) => `<li>${mk('sub', b.title, esc(b.title))}${b.author ? `<span class="muted"> — ${esc(b.author)}</span>` : ''}</li>`).join('')}</ul></section>`)
    const small = []
    if (m.readingLanguage) small.push(`<section class="tile"><h3 class="section">Lesesprache</h3><p class="label" style="margin:8px 0 0">${M.languageLabels[m.readingLanguage]}</p></section>`)
    if (m.drinks?.length) small.push(`<section class="tile"><h3 class="section">Drink der Wahl</h3><p class="label" style="margin:8px 0 0">${m.drinks.map((d) => mk('drinks', d, esc(d === 'andere' ? m.drinkOther : M.drinkLabels[d]))).join(', ')}</p></section>`)
    if (m.emojis?.length) small.push(`<section class="tile"><h3 class="section">Lieblings-Emojis</h3><p style="margin:8px 0 0;font-size:22px">${m.emojis.join(' ')}</p></section>`)
    if (m.hobbies?.length) small.push(`<section class="tile"><h3 class="section">Hobbys</h3><p class="label" style="margin:8px 0 0">${m.hobbies.map((x) => mk('hobbies', x, esc(x === 'andere' ? m.hobbyOther : M.hobbyLabels[x]))).join(', ')}</p></section>`)
    if (small.length) more.push(`<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${small.join('')}</div>`)
    return `<div class="gap-sm">${tiles.join('')}${more.join('')}</div>`
  }

  /** "Was euch verbindet": the reasons as a ✦ list in a tile. */
  function connectsTile(p, { n = 4, title = 'Was euch verbindet' } = {}) {
    const rs = reasons(p, n)
    const sp = spark(p)
    const f = fit(p)
    if (!rs.length && !sp) return `<section class="tile quiet"><h3 class="section">${title}</h3><p class="caption muted" style="margin:6px 0 0">Noch nicht viel. Vielleicht findet ihr es im Gespräch heraus.</p></section>`
    return `<section class="tile accentTile"><div class="row"><h3 class="section grow" style="color:var(--onAccentSoft)">${title}</h3>${f ? `<span class="pill" style="background:var(--surfaceLowest)">${esc(f)}</span>` : ''}</div>
      <ul class="sparkle label" style="margin-top:10px">${rs.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      ${sp ? `<p class="caption" style="margin:10px 0 0;color:var(--inkMuted)">${esc(sp)}</p>` : ''}</section>`
  }

  function footerFor(m) {
    const c = connection(state.me, m.id)
    if (c === 'connected') return `<button class="btn primary block">Nachricht</button>`
    if (c === 'requested') return `<button class="btn secondary block">Angefragt</button><p class="caption muted" style="text-align:center;margin:8px 0 0">${esc(first(m))} hat deine Anfrage noch nicht beantwortet.</p>`
    if (c === 'incoming') return `<div style="display:flex;gap:8px"><button class="btn tertiary" style="flex:1">Ablehnen</button><button class="btn primary" style="flex:2">Annehmen</button></div>`
    return `<button class="btn primary block">Verbinden</button>`
  }

  /**
   * Open the profile sheet. `fit` says how matching shows on it:
   *  tile  → "Was euch verbindet" above the profile
   *  line  → one sentence under the name
   *  marks → nothing extra, the shared things are marked inside the profile
   *  none  → the sheet as it is today
   */
  function openSheet(m, opts = sheetDefaults) {
    const phone = document.querySelector('.phone')
    const p = pair(state.me, m.id)
    const f = fit(p)
    const firstReason = reasons(p, 1)[0]
    const more = reasons(p, 9).length - 1
    const head = `<header style="text-align:center;padding:8px 0 16px">${avatar(m, 96)}
        <h2 class="title" style="margin-top:12px">${esc(m.name)}</h2>
        <p class="caption muted tnum" style="margin:2px 0 0">${m.age} · ${esc(m.city)}</p>
        ${opts.fit === 'line' && firstReason ? `<p class="label" style="margin:12px auto 0;max-width:300px;color:var(--onAccentSoft)">${esc(firstReason)}${more > 0 ? `<br><span class="caption muted">und ${more} weitere Gemeinsamkeit${more === 1 ? '' : 'en'}</span>` : ''}</p>` : ''}
        ${opts.fit === 'line' && f ? `<span class="pill" style="margin-top:10px">${esc(f)}</span>` : ''}
      </header>`
    phone.querySelector('.sheet .content').innerHTML = `${head}${opts.fit === 'tile' ? `<div style="margin-bottom:8px">${connectsTile(p)}</div>` : ''}${profileBody(m, { marks: opts.fit === 'marks' || opts.marks })}`
    phone.querySelector('.sheet .content').scrollTop = 0
    phone.querySelector('.sheet .footer').innerHTML = footerFor(m)
    phone.querySelector('.sheet').classList.add('open')
    phone.querySelector('.dim').classList.add('open')
  }
  function closeSheet() {
    const phone = document.querySelector('.phone')
    phone.querySelector('.sheet').classList.remove('open')
    phone.querySelector('.dim').classList.remove('open')
  }

  window.P = {
    M, byId, q, embed, state, me, esc, hash, norm, first, h, avatar, pair, others, fit, reasons, spark, connection, icon, TABS,
    mount, openSheet, closeSheet, profileBody, connectsTile, shared,
    setSheetDefaults: (o) => (sheetDefaults = { ...sheetDefaults, ...o }),
    setParam,
  }
})()
