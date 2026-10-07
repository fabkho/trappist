// A scoring sketch for "matching" between members (docs/matching/scoring.md).
//
// Pure functions, no dependencies, so the same code could later move into the app's data
// layer (web/app/data/) or a Postgres function. Run it to see how it spreads on the fake
// community (fake-members.json, fictional) and to rebuild the prototypes' data:
//
//   node docs/matching/score.mjs              → the report on stdout
//   node docs/matching/score.mjs --write      → also writes prototypes/data.js
//
// The idea in one paragraph: every profile field gives a similarity between 0 and 1, but only
// when BOTH members filled it in (an empty field is "unknown", not "different"). The fields
// are weighted (books and weekends count most), rare things count more than common ones
// ("Lyrik" says more than "Literarische Fiktion"), and the weighted mean is pulled towards the
// community average by a prior, so two half-empty profiles cannot reach the top on one lucky
// overlap. Every point that counts also produces a sentence, so the result can be explained
// without a number.

// ------------------------------------------------------------------ labels (app/copy)

export const GENRE_LABELS = {
  'literarische-fiktion': 'Literarische Fiktion', klassiker: 'Klassiker', 'krimi-thriller': 'Krimi & Thriller',
  'fantasy-sf': 'Fantasy & Science-Fiction', romance: 'Romance', 'historischer-roman': 'Historischer Roman',
  sachbuch: 'Sachbuch', 'biografie-memoir': 'Biografie & Memoir', lyrik: 'Lyrik', 'young-adult': 'Young Adult', andere: 'Andere',
}
export const DRINK_LABELS = { kaffee: 'Kaffee', matcha: 'Matcha', tee: 'Tee', 'red-bull': 'Red Bull', andere: 'Andere' }
export const HOBBY_LABELS = {
  laufen: 'Laufen', yoga: 'Yoga', wandern: 'Wandern', radfahren: 'Radfahren', schwimmen: 'Schwimmen', kochen: 'Kochen',
  backen: 'Backen', reisen: 'Reisen', handarbeit: 'Handarbeit', musik: 'Musik', fotografie: 'Fotografie', garten: 'Garten',
  malen: 'Malen', tanzen: 'Tanzen', andere: 'Andere',
}
export const LANGUAGE_LABELS = { de: 'Deutsch', en: 'Englisch', mixed: 'Gemischt' }

// ------------------------------------------------------------------ the knobs

export const WEIGHTS = {
  books: 5, // Top 3, incl. same author and "her favourite is on your SuB"
  weekends: 3, // they met in person
  genres: 3,
  hate: 2, // "Nicht meins": a shared dislike is a great first message
  sub: 1.5, // the same SuB-Leiche: a buddy read waiting to happen
  screens: 1.5,
  hobbies: 1.25,
  language: 1,
  distance: 1.5,
  drinks: 0.5,
  emojis: 0.5,
  age: 0.5,
}
/** Pseudo-weight of the prior: how much "unknown" pulls a sparse pair towards the average. */
export const PRIOR_WEIGHT = 4
/** Where an unknown pair sits; roughly the community's mean raw score. */
export const PRIOR = 0.18
/** Distance at which nearness has fallen to 1/e (km). */
export const DISTANCE_SCALE = 150

// ------------------------------------------------------------------ helpers

/** A title as two members might type it: case, quotes, punctuation, articles and umlauts folded. */
export function normTitle(t) {
  return String(t ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[„“"'’‚‘«»:;,.!?()\-–—&]/g, ' ')
    .replace(/\b(der|die|das|the|a|an|ein|eine)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
const normAuthor = (a) => normTitle(a).split(' ').pop() // last name is enough for a sketch

export function km(a, b) {
  const R = 6371
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

const saturate = (evidence, k = 1.4) => 1 - Math.exp(-k * evidence)
const quote = (t) => `„${t}“`
const andList = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} und ${items.at(-1)}`)

/** Genre / hobby / drink keys, "andere" replaced by her own word so two "andere" only meet on the same word. */
const keys = (list, other) => (list ?? []).map((k) => (k === 'andere' ? `andere:${normTitle(other)}` : k))
const keyLabel = (k, labels) => (k.startsWith('andere:') ? k.slice(7).replace(/^./, (c) => c.toUpperCase()) : labels[k])

// ------------------------------------------------------------------ context (rarity)

/**
 * How often each thing occurs in the community. Rarity r = ln(N/df) / ln(N): 1 for something
 * only two members share, ~0.4 for something a fifth of everyone has.
 */
export function buildContext(members) {
  const N = members.length
  const df = new Map()
  const bump = (k) => df.set(k, (df.get(k) ?? 0) + 1)
  for (const m of members) {
    new Set(keys(m.genres, m.genreOther).map((k) => `g:${k}`)).forEach(bump)
    new Set(keys(m.hobbies, m.hobbyOther).map((k) => `h:${k}`)).forEach(bump)
    new Set(m.top.map((b) => `b:${normTitle(b.title)}`)).forEach(bump)
    new Set(m.weekends.map((w) => `w:${w}`)).forEach(bump)
  }
  const rarity = (k) => {
    const n = Math.max(2, df.get(k) ?? 2)
    return Math.max(0.15, Math.log(N / n) / Math.log(N / 2))
  }
  return { N, df, rarity }
}

// ------------------------------------------------------------------ the comparison

/**
 * Compare two members from `me`'s side. Returns the score (0..1), the parts that made it,
 * and the reasons as sentences for her ("du" = me, "sie" = the other), strongest first.
 */
export function compare(me, other, ctx, opts = {}) {
  const W = { ...WEIGHTS, ...(opts.weights ?? {}) }
  const parts = [] // { field, s, w }
  const reasons = [] // { field, text, strength }
  const add = (field, s, extra = 1) => parts.push({ field, s: Math.max(0, Math.min(1, s)), w: W[field] * extra })
  const say = (field, text, strength) => reasons.push({ field, text, strength })

  // --- Top 3 books (always there: one is required)
  {
    const mine = new Map(me.top.map((b) => [normTitle(b.title), b]))
    const hers = new Map(other.top.map((b) => [normTitle(b.title), b]))
    const shared = [...mine.keys()].filter((t) => hers.has(t))
    let e = 0
    for (const t of shared) e += 0.6 + 0.4 * ctx.rarity(`b:${t}`)
    // Same author, different book.
    const myAuthors = new Map(me.top.filter((b) => b.author && !shared.includes(normTitle(b.title))).map((b) => [normAuthor(b.author), b.author]))
    const sameAuthors = [...new Set(other.top.filter((b) => b.author && !shared.includes(normTitle(b.title))).map((b) => normAuthor(b.author)))]
      .filter((a) => myAuthors.has(a))
      .map((a) => myAuthors.get(a))
    e += 0.35 * sameAuthors.length
    // Her favourite lies on my SuB, or mine on hers.
    const mySub = new Set((me.subBooks ?? []).map((b) => normTitle(b.title)))
    const herSub = new Set((other.subBooks ?? []).map((b) => normTitle(b.title)))
    const hersOnMySub = other.top.filter((b) => mySub.has(normTitle(b.title)))
    const mineOnHerSub = me.top.filter((b) => herSub.has(normTitle(b.title)))
    e += 0.25 * (hersOnMySub.length + mineOnHerSub.length)
    add('books', saturate(e))
    if (shared.length) {
      const titles = shared.map((t) => quote(mine.get(t).title))
      say('books', `Ihr liebt beide ${andList(titles)}.`, 1 + shared.length)
    }
    if (sameAuthors.length) say('books', `Ihr mögt beide Bücher von ${andList(sameAuthors)}.`, 0.6)
    for (const b of hersOnMySub) say('books', `${quote(b.title)} ist eins ihrer Lieblingsbücher, und es liegt auf deinem SuB.`, 0.5)
    for (const b of mineOnHerSub) say('books', `${quote(b.title)} liegt auf ihrem SuB, und du liebst es.`, 0.5)

    // Zündstoff: one loves what the other could not stand. No points either way; a good talk.
    const myHate = new Set((me.hate ?? []).map((b) => normTitle(b.title)))
    const herHate = new Set((other.hate ?? []).map((b) => normTitle(b.title)))
    for (const b of other.top) if (myHate.has(normTitle(b.title))) say('spark', `Gesprächsstoff: Sie liebt ${quote(b.title)}, du konntest nichts damit anfangen.`, 0.3)
    for (const b of me.top) if (herHate.has(normTitle(b.title))) say('spark', `Gesprächsstoff: Du liebst ${quote(b.title)}, sie konnte nichts damit anfangen.`, 0.3)
  }

  // --- Weekends (only when both have one)
  if (me.weekends.length && other.weekends.length) {
    const shared = me.weekends.filter((w) => other.weekends.includes(w))
    add('weekends', shared.length === 0 ? 0 : shared.length === 1 ? 0.8 : 1)
    if (shared.length) say('weekends', `Ihr wart beide bei ${andList(shared.map(quote))}.`, 1.6 + 0.3 * shared.length)
  }

  // --- Genres: rarity-weighted Dice
  {
    const a = keys(me.genres, me.genreOther)
    const b = keys(other.genres, other.genreOther)
    const w = (k) => 0.4 + ctx.rarity(`g:${k}`)
    const shared = a.filter((k) => b.includes(k))
    const s = (2 * shared.reduce((sum, k) => sum + w(k), 0)) / (a.reduce((sum, k) => sum + w(k), 0) + b.reduce((sum, k) => sum + w(k), 0) || 1)
    add('genres', s)
    if (shared.length) {
      const labels = shared.map((k) => keyLabel(k, GENRE_LABELS))
      say('genres', `Ihr lest beide gern ${andList(labels)}.`, 0.4 + 0.4 * Math.max(...shared.map((k) => ctx.rarity(`g:${k}`))))
    }
  }

  // --- Nicht meins (only when both named one)
  if (me.hate?.length && other.hate?.length) {
    const mine = new Map(me.hate.map((b) => [normTitle(b.title), b]))
    const shared = other.hate.filter((b) => mine.has(normTitle(b.title)))
    add('hate', saturate(shared.length, 1.6))
    if (shared.length) say('hate', `Ihr konntet beide nichts mit ${andList(shared.map((b) => quote(b.title)))} anfangen.`, 1.1)
  }

  // --- SuB-Leichen (only when both named one)
  if (me.subBooks?.length && other.subBooks?.length) {
    const mine = new Map(me.subBooks.map((b) => [normTitle(b.title), b]))
    const shared = other.subBooks.filter((b) => mine.has(normTitle(b.title)))
    add('sub', saturate(shared.length, 1.6))
    if (shared.length) say('sub', `${andList(shared.map((b) => quote(b.title)))} liegt bei euch beiden ungelesen. Zusammen lesen?`, 0.9)
  }

  // --- Serien & Filme
  if (me.screens?.length && other.screens?.length) {
    const mine = new Map(me.screens.map((t) => [normTitle(t), t]))
    const shared = other.screens.filter((t) => mine.has(normTitle(t)))
    add('screens', saturate(shared.length))
    if (shared.length) say('screens', `Ihr schaut beide gern ${andList(shared.map(quote))}.`, 0.5)
  }

  // --- Hobbys: rarity-weighted Dice
  if (me.hobbies?.length && other.hobbies?.length) {
    const a = keys(me.hobbies, me.hobbyOther)
    const b = keys(other.hobbies, other.hobbyOther)
    const w = (k) => 0.4 + ctx.rarity(`h:${k}`)
    const shared = a.filter((k) => b.includes(k))
    add('hobbies', (2 * shared.reduce((s, k) => s + w(k), 0)) / (a.reduce((s, k) => s + w(k), 0) + b.reduce((s, k) => s + w(k), 0)))
    if (shared.length) say('hobbies', `Ihr mögt beide ${andList(shared.map((k) => keyLabel(k, HOBBY_LABELS)))}.`, 0.35)
  }

  // --- Lesesprache
  if (me.readingLanguage && other.readingLanguage) {
    const a = me.readingLanguage
    const b = other.readingLanguage
    add('language', a === b ? 1 : a === 'mixed' || b === 'mixed' ? 0.5 : 0)
    if (a === b && a !== 'de') say('language', a === 'en' ? 'Ihr lest beide am liebsten auf Englisch.' : 'Ihr lest beide mal auf Deutsch, mal auf Englisch.', 0.25)
  }

  // --- Drinks, emojis: small, but they make good sentences
  if (me.drinks?.length && other.drinks?.length) {
    const a = keys(me.drinks, me.drinkOther)
    const b = keys(other.drinks, other.drinkOther)
    const shared = a.filter((k) => b.includes(k))
    add('drinks', (2 * shared.length) / (a.length + b.length))
    if (shared.length) say('drinks', `Beim Lesen trinkt ihr beide am liebsten ${andList(shared.map((k) => keyLabel(k, DRINK_LABELS)))}.`, 0.2)
  }
  if (me.emojis?.length && other.emojis?.length) {
    const shared = me.emojis.filter((e) => other.emojis.includes(e))
    add('emojis', (2 * shared.length) / (me.emojis.length + other.emojis.length))
    if (shared.length) say('emojis', `Gleiche Lieblings-Emojis: ${shared.join(' ')}`, 0.15)
  }

  // --- Distance (always known: the city is required)
  {
    const d = km(me, other)
    add('distance', Math.exp(-d / DISTANCE_SCALE))
    if (me.city === other.city) say('distance', `Ihr wohnt beide in ${me.city}.`, 0.9)
    else if (d < 60) say('distance', `Ihr wohnt nur etwa ${Math.max(5, Math.round(d / 5) * 5)} km auseinander.`, 0.6)
  }

  // --- Age (always known). Never a reason: nobody wants "ihr seid gleich alt" as a pitch.
  if (W.age > 0) add('age', Math.max(0, 1 - Math.abs(me.age - other.age) / 25))

  const sumW = parts.reduce((s, p) => s + p.w, 0)
  const sumWS = parts.reduce((s, p) => s + p.w * p.s, 0)
  const priorW = opts.priorWeight ?? PRIOR_WEIGHT
  const score = (sumWS + priorW * (opts.prior ?? PRIOR)) / (sumW + priorW)
  reasons.sort((x, y) => y.strength - x.strength)
  return { score, raw: sumW ? sumWS / sumW : 0, coverage: sumW, parts, reasons }
}

/**
 * The naive version, for comparison: plain Jaccard per field, equal weights, an empty field
 * counts as "nothing in common". This is what "compare all fields, give a %" does by default.
 */
export function compareNaive(me, other) {
  const jac = (a, b) => {
    const A = new Set(a)
    const B = new Set(b)
    const inter = [...A].filter((x) => B.has(x)).length
    const uni = new Set([...A, ...B]).size
    return uni ? inter / uni : 0
  }
  const t = (list) => (list ?? []).map((b) => normTitle(b.title ?? b))
  const fields = [
    jac(me.genres, other.genres),
    jac(t(me.top), t(other.top)),
    jac(t(me.hate), t(other.hate)),
    jac(t(me.subBooks), t(other.subBooks)),
    jac(t(me.screens), t(other.screens)),
    jac(me.weekends, other.weekends),
    jac(me.drinks, other.drinks),
    jac(me.hobbies, other.hobbies),
    jac(me.emojis, other.emojis),
    me.readingLanguage && me.readingLanguage === other.readingLanguage ? 1 : 0,
    Math.exp(-km(me, other) / DISTANCE_SCALE),
    Math.max(0, 1 - Math.abs(me.age - other.age) / 25),
  ]
  return fields.reduce((s, x) => s + x, 0) / fields.length
}

// ------------------------------------------------------------------ for the whole community

/** Every ordered pair, scored. */
export function scoreAll(members, opts) {
  const ctx = buildContext(members)
  const pairs = new Map()
  for (const a of members) for (const b of members) if (a !== b) pairs.set(`${a.id}|${b.id}`, compare(a, b, ctx, opts))
  return { ctx, pairs }
}

/**
 * Turn a score into what a member might see. Three options, compared in scoring.md:
 *  - "raw":        the score as a percentage (honest, but low and bunched)
 *  - "stretched":  scaled so the community's best pair is ~95 % and the median ~50 %
 *  - "tier":       no number, a word, from how much evidence there is
 */
export function displayFor(result, stats) {
  const raw = Math.round(result.score * 100)
  const t = (result.score - stats.median) / (stats.max - stats.median)
  const stretched = Math.round(Math.max(5, Math.min(97, 50 + 45 * (result.score >= stats.median ? t : (result.score - stats.median) / (stats.median - stats.min)))))
  const strong = result.reasons.filter((r) => r.field !== 'spark' && r.strength >= 0.9).length
  const all = result.reasons.filter((r) => r.field !== 'spark').length
  const tier = strong >= 2 || (strong >= 1 && all >= 3) ? 'viel' : strong >= 1 || all >= 2 ? 'einiges' : all >= 1 ? 'etwas' : 'noch-offen'
  return { raw, stretched, tier }
}
export const TIER_LABELS = { viel: 'Viel gemeinsam', einiges: 'Einiges gemeinsam', etwas: 'Etwas gemeinsam', 'noch-offen': 'Noch nicht viel bekannt' }

export function stats(values) {
  const v = [...values].sort((a, b) => a - b)
  const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))]
  const mean = v.reduce((s, x) => s + x, 0) / v.length
  const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length)
  return { n: v.length, min: v[0], p10: q(0.1), p25: q(0.25), median: q(0.5), p75: q(0.75), p90: q(0.9), max: v.at(-1), mean, sd }
}

/**
 * Lesezirkel: small groups around one book. A title three to six members love or have lying
 * on their SuB is a ready-made reading circle; the more of them already share a weekend, the
 * better.
 */
export function circles(members) {
  const byBook = new Map()
  for (const m of members) {
    for (const b of m.top) {
      const k = normTitle(b.title)
      if (!byBook.has(k)) byBook.set(k, { title: b.title, author: b.author, love: new Set(), sub: new Set() })
      byBook.get(k).love.add(m.id)
      if (b.author) byBook.get(k).author ??= b.author
    }
    for (const b of m.subBooks ?? []) {
      const k = normTitle(b.title)
      if (!byBook.has(k)) byBook.set(k, { title: b.title, author: b.author, love: new Set(), sub: new Set() })
      byBook.get(k).sub.add(m.id)
      if (b.author) byBook.get(k).author ??= b.author
    }
  }
  return [...byBook.values()]
    .map((c) => ({ ...c, love: [...c.love], sub: [...c.sub], size: c.love.size + c.sub.size }))
    .filter((c) => c.size >= 3)
    .sort((a, b) => b.size - a.size || a.title.localeCompare(b.title))
}

// ------------------------------------------------------------------ the CLI

const isMain = typeof process !== 'undefined' && process.argv?.[1] && import.meta.url === (await import('node:url')).pathToFileURL(process.argv[1]).href

if (isMain) {
  const { readFileSync, writeFileSync } = await import('node:fs')
  const members = JSON.parse(readFileSync(new URL('./fake-members.json', import.meta.url), 'utf8'))
  const { ctx, pairs } = scoreAll(members)

  const hist = (values, { from = 0, to = 1, bins = 20, width = 50, fmt = (x) => `${Math.round(x * 100)}`.padStart(3) } = {}) => {
    const counts = Array(bins).fill(0)
    for (const v of values) counts[Math.min(bins - 1, Math.max(0, Math.floor(((v - from) / (to - from)) * bins)))]++
    const max = Math.max(...counts)
    return counts
      .map((c, i) => `${fmt(from + (i * (to - from)) / bins)}–${fmt(from + ((i + 1) * (to - from)) / bins)} ${'█'.repeat(Math.round((c / max) * width)).padEnd(width)} ${c}`)
      .join('\n')
  }
  const pct = (x) => `${(x * 100).toFixed(0)} %`
  const fmtStats = (s) => `min ${pct(s.min)} · p10 ${pct(s.p10)} · p25 ${pct(s.p25)} · median ${pct(s.median)} · p75 ${pct(s.p75)} · p90 ${pct(s.p90)} · max ${pct(s.max)} · sd ${(s.sd * 100).toFixed(1)}`

  // Unordered pairs for the distribution (a|b and b|a are the same score).
  const uniq = []
  for (const a of members) for (const b of members) if (a.id < b.id) uniq.push([a, b])
  const naive = uniq.map(([a, b]) => compareNaive(a, b))
  const v1 = uniq.map(([a, b]) => pairs.get(`${a.id}|${b.id}`).score)
  const noPrior = uniq.map(([a, b]) => pairs.get(`${a.id}|${b.id}`).raw)
  const sNaive = stats(naive)
  const sV1 = stats(v1)
  const sNoPrior = stats(noPrior)

  const out = []
  const log = (...x) => out.push(x.join(' '))
  log(`# ${members.length} fictional members, ${uniq.length} pairs`)
  log('')
  log('## A. Naive: Jaccard per field, equal weights, empty = different')
  log(fmtStats(sNaive))
  log(hist(naive, { to: 0.6, bins: 12 }))
  log('')
  log('## B. Weighted, rarity, empty = unknown, no prior')
  log(fmtStats(sNoPrior))
  log(hist(noPrior, { to: 1, bins: 20 }))
  log('')
  log('## C. B + prior (the proposal)')
  log(fmtStats(sV1))
  log(hist(v1, { to: 0.8, bins: 16 }))
  log('')

  const displays = uniq.map(([a, b]) => displayFor(pairs.get(`${a.id}|${b.id}`), sV1))
  log('## C shown as "stretched" percentage (median → 50 %, best → ~95 %)')
  log(hist(displays.map((d) => d.stretched / 100), { to: 1, bins: 10 }))
  log('')
  const tiers = displays.reduce((acc, d) => ((acc[d.tier] = (acc[d.tier] ?? 0) + 1), acc), {})
  log('## C shown as words (tiers), share of pairs')
  for (const [k, label] of Object.entries(TIER_LABELS)) log(`${label.padEnd(26)} ${String(tiers[k] ?? 0).padStart(5)}  ${pct((tiers[k] ?? 0) / uniq.length)}`)
  log('')

  // Per member: does she have a clear best? Is her best any good?
  log('## Per member: best, 5th best, median of her list (C), and how many with ≥1 strong reason')
  const rows = members.map((m) => {
    const list = members.filter((o) => o !== m).map((o) => pairs.get(`${m.id}|${o.id}`)).sort((x, y) => y.score - x.score)
    const strongCount = list.filter((r) => r.reasons.some((x) => x.field !== 'spark' && x.strength >= 0.9)).length
    return { m, best: list[0].score, fifth: list[4].score, med: list[Math.floor(list.length / 2)].score, strongCount, coverage: list[0].coverage }
  })
  rows.sort((a, b) => b.best - a.best)
  for (const r of rows) {
    log(`${r.m.name.padEnd(22)} ${r.m.tier.padEnd(8)} ${r.m.persona.padEnd(10)} best ${pct(r.best).padStart(5)}  5th ${pct(r.fifth).padStart(5)}  median ${pct(r.med).padStart(5)}  strong ${String(r.strongCount).padStart(2)}`)
  }
  log('')
  const byTier = {}
  for (const r of rows) (byTier[r.m.tier] ??= []).push(r)
  log('## Cold start: by how much she filled in')
  for (const [tier, rs] of Object.entries(byTier)) {
    const avg = (f) => rs.reduce((s, r) => s + f(r), 0) / rs.length
    log(`${tier.padEnd(8)} n=${String(rs.length).padStart(2)}  avg best ${pct(avg((r) => r.best))}  avg median ${pct(avg((r) => r.med))}  avg members with a strong reason ${avg((r) => r.strongCount).toFixed(1)}`)
  }
  log('')

  // Personas: do members of the same reading taste find each other? (Sanity check only.)
  let same = 0
  for (const m of members) {
    const best = members.filter((o) => o !== m).sort((x, y) => pairs.get(`${m.id}|${y.id}`).score - pairs.get(`${m.id}|${x.id}`).score).slice(0, 3)
    same += best.filter((o) => o.persona === m.persona).length
  }
  log(`## Sanity: ${pct(same / (members.length * 3))} of everyone's top 3 share her (hidden) reading persona; chance would be ~${pct(members.reduce((s, m) => s + (members.filter((o) => o !== m && o.persona === m.persona).length / (members.length - 1)), 0) / members.length)}.`)
  log('')

  // Which reasons carry it?
  const reasonCount = {}
  for (const [, r] of pairs) for (const x of r.reasons) reasonCount[x.field] = (reasonCount[x.field] ?? 0) + 1
  log('## How often each kind of reason appears (ordered pairs)')
  for (const [k, c] of Object.entries(reasonCount).sort((a, b) => b[1] - a[1])) log(`${k.padEnd(10)} ${String(c).padStart(5)}  ${pct(c / pairs.size)}`)
  log('')

  // A worked example: the best pair and why.
  const best = [...pairs.entries()].sort((a, b) => b[1].score - a[1].score)[0]
  const [ai, bi] = best[0].split('|')
  const A = members.find((m) => m.id === ai)
  const B = members.find((m) => m.id === bi)
  log(`## Best pair: ${A.name} → ${B.name}, ${pct(best[1].score)}`)
  for (const p of best[1].parts) log(`  ${p.field.padEnd(9)} s=${p.s.toFixed(2)} w=${p.w}`)
  for (const r of best[1].reasons) log(`  ✦ ${r.text}`)
  log('')

  const cs = circles(members)
  log(`## Lesezirkel candidates (a book ≥3 members love or have on their SuB): ${cs.length}`)
  for (const c of cs.slice(0, 10)) log(`  ${c.title.padEnd(40)} ${c.love.length} lieben es, ${c.sub.length} auf dem SuB`)

  console.log(out.join('\n'))

  if (process.argv.includes('--write')) {
    // Everything the prototypes need, precomputed so they open from disk (file://) without a server.
    const compact = {}
    for (const a of members) {
      compact[a.id] = {}
      for (const b of members) {
        if (a === b) continue
        const r = pairs.get(`${a.id}|${b.id}`)
        compact[a.id][b.id] = {
          s: +r.score.toFixed(3),
          d: displayFor(r, sV1),
          r: r.reasons.slice(0, 6).map((x) => [x.field, x.text, +x.strength.toFixed(2)]),
        }
      }
    }
    const data = { generated: 'docs/matching/score.mjs --write', stats: sV1, members, pairs: compact, circles: cs, tierLabels: TIER_LABELS, genreLabels: GENRE_LABELS, hobbyLabels: HOBBY_LABELS, drinkLabels: DRINK_LABELS, languageLabels: LANGUAGE_LABELS }
    const file = new URL('./prototypes/data.js', import.meta.url)
    writeFileSync(file, `// Generated by docs/matching/score.mjs --write from fake-members.json (fictional). Do not edit.\nwindow.MATCHING = ${JSON.stringify(data)}\n`)
    writeFileSync(new URL('./report.txt', import.meta.url), out.join('\n') + '\n')
    console.error(`\nwrote prototypes/data.js and report.txt`)
  }
}
