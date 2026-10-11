// Design round r4 (throwaway): the contact sheet, A against B, and the public profile.
import { chromium } from '@playwright/test'
const DIR = `${process.env.HOME}/orca/specs/trappist/shots/fabkho-r4-profile-mocks`
const theme = process.argv[2] ?? 'blau'
const img = (n) => `file://${DIR}/${n}-${theme}.png`
const row = (label, sub, names) => `
  <section><header><h2>${label}</h2><p>${sub}</p></header>
  <div class="shots">${names.map(([n, c]) => `<figure><img src="${img(n)}"><figcaption>${c}</figcaption></figure>`).join('')}</div></section>`
const html = `<!doctype html><meta charset="utf-8"><style>
  body{margin:0;padding:48px 56px;background:${theme === 'papier' ? '#f4f0e9' : '#eef2f8'};font:15px/1.4 -apple-system,Helvetica,sans-serif;color:#262a3a}
  h1{font:600 30px/1.2 Georgia,serif;margin:0 0 6px} .lead{margin:0 0 36px;color:#545a6c}
  section{margin-bottom:40px} header{display:flex;gap:16px;align-items:baseline;margin-bottom:14px}
  h2{font:600 22px/1 Georgia,serif;margin:0} header p{margin:0;color:#545a6c}
  .shots{display:flex;gap:22px} figure{margin:0;width:300px}
  img{width:300px;height:649px;object-fit:cover;object-position:top;border-radius:28px;box-shadow:0 10px 30px rgba(30,34,50,.18);display:block}
  figcaption{margin-top:10px;font-size:13px;color:#545a6c;text-align:center}
</style>
<h1>Profil bearbeiten — Zeilen wie Libellus' Profil</h1>
<p class="lead">Testrunde 4 · ${theme === 'papier' ? 'Papier' : 'Blau'} · 390×844 · jedes Feld eine Zeile, eine Zeile öffnet ein kleines Sheet mit „Sichern“</p>
${row('Seite', 'Gruppen: Über dich · Lesen · Bücher · Mehr über dich · Externe Links', [['zeilen-oben', 'Oben'], ['zeilen-mitte', 'Lesen, Bücher, Mehr'], ['zeilen-links', 'Externe Links']])}
${row('Sheets', 'Nur das eine Feld; Geburtstag und Lesesprache direkt in der Zeile', [['sheet-beruf', 'Beruf (neu)'], ['sheet-lieblingsbuecher', 'Lieblingsbücher 3–10'], ['sheet-tiktok-chip', 'TikTok leer: Vorschlag-Chip']])}
${row('Profil', 'Wie andere sie sehen (verbunden)', [['profil-oben', 'Beruf, Geburtstag, Online'], ['profil-links-alle', 'Alle fünf Links']])}
`
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 2 })
const { writeFileSync } = await import('node:fs')
const file = `/tmp/r4-kontaktbogen-${theme}.html`
writeFileSync(file, html)
await page.goto(`file://${file}`, { waitUntil: 'load' })
await page.screenshot({ path: `${DIR}/kontaktbogen-${theme}.png`, fullPage: true })
await browser.close()
console.log(`${DIR}/kontaktbogen-${theme}.png`)
