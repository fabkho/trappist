// The shell every Bookretreats email shares: page, wordmark, card, footer, the colours and the dark-mode
// block. An email (magic_link.mjs) only says what goes into the card; this file decides how it looks.
// Libellus' shell.mjs (commit 40471856), adapted: one email, German, two rooms from Blau (see below).
//
// Mail clients are not browsers: Gmail strips or ignores <style> in places, Outlook's Word engine
// ignores most CSS, web fonts do not load. So the layout is tables, every colour and size is inlined
// from design/tokens.json, and the one <style> block only adds the dark scheme for the clients that
// read it (Apple Mail, iOS Mail, Outlook for Mac, Gmail's apps in part, Outlook.com via [data-ogs*]).
// Light is the inlined default. Nothing is fetched: no images, no fonts, no tracking.
//
// The two rooms. Light is Blau, the app's default theme, read from tokens.json. Dark is the mail's
// own: the app has no dark theme (docs/DESIGN.md §11), but a mail opened in a dark client must not
// show a white card. So the dark room is Blau read the other way round, every value taken from a
// Blau token (see darkRoom below). Colours are flattened onto the surface they sit on, since
// `rgb(… / 0.74)` is not safe in mail. Every text colour is checked for 4.5:1 against its surface,
// in both rooms, at build time (docs/DESIGN.md §10: contrast ≥ 4.5:1 for text).
import { contrast, flatten, withAlpha } from './color.mjs'

const px = (n) => `${Number(n.toFixed(2))}px`

/** The theme whose values are the light room: the app's default (web/app/utils/theme.ts). */
const LIGHT_THEME = 'blau'

/**
 * Mail has no web fonts, so each token stack gets safe system fallbacks inserted before its generic
 * family: whoever has Geist/Newsreader installed sees them, everyone else the nearest system face.
 */
const FALLBACKS = {
  sans: ['BlinkMacSystemFont', "'Segoe UI'", 'Roboto', 'Helvetica', 'Arial'],
  mono: ["'SF Mono'", 'SFMono-Regular', 'Menlo', 'Consolas', "'Liberation Mono'", "'Courier New'"],
  serif: ["'Times New Roman'"],
}
const quote = (name) => (/\s/.test(name) && !/^['"]/.test(name) ? `'${name}'` : name)

/** What a text colour role sits on, for the contrast check. Only the roles the mail sets as text. */
const TEXT_ON = { ink: 'card', muted: 'card', 'muted-page': 'page' }

export function createKit(tokens) {
  /** A colour token's value in the light room. */
  const blau = (name) => {
    const v = tokens.color[name].$value
    return v && typeof v === 'object' ? v[LIGHT_THEME] : v
  }

  // ---- rooms: one set of plain hex colours per scheme
  /**
   * Light: Blau, from tokens.json. Quiet text is `inkMuted`, not `inkFaint`: the mail keeps
   * its quiet text at the stronger step. Blau's inkFaint (the app's faintest ink, lightened to WCAG AA in
   * fix(a11y)) is 5.6:1 on the card, but the mail's text stays on inkMuted (6.9:1), the step this file reads.
   */
  const lightRoom = () => {
    const page = blau('surface')
    const card = blau('surfaceRaised')
    return {
      page,
      card,
      fill: flatten(blau('fill'), card),
      hair: flatten(blau('hairline'), card),
      ink: blau('ink'),
      muted: flatten(blau('inkMuted'), card),
      'muted-page': flatten(blau('inkMuted'), page),
      accent: blau('accent'),
    }
  }
  /**
   * Dark: Blau read the other way round. `surfaceStage` (the room the app steps back into under a
   * sheet) is the page, `ink` the card above it, and the paper colour (`surface`) the text. The lamp
   * rule takes `accentSoft`, the one Blau colour light enough for a dark ground. The washes and the
   * quiet text are the paper colour at a set alpha, flattened, as the light room's are the ink's.
   */
  const darkRoom = () => {
    const page = blau('surfaceStage')
    const card = blau('ink')
    const paper = blau('surface')
    return {
      page,
      card,
      fill: flatten('rgb(255 255 255 / 0.06)', card),
      hair: flatten('rgb(255 255 255 / 0.16)', card),
      ink: paper,
      muted: flatten(withAlpha(paper, 0.74), card),
      'muted-page': flatten(withAlpha(paper, 0.74), page),
      accent: blau('accentSoft'),
    }
  }
  const palette = { light: lightRoom(), dark: darkRoom() }

  for (const scheme of ['light', 'dark']) {
    for (const [role, surface] of Object.entries(TEXT_ON)) {
      const ratio = contrast(palette[scheme][role], palette[scheme][surface])
      if (ratio < 4.5) throw new Error(`Email text "${role}" on "${surface}" is ${ratio.toFixed(2)}:1 in ${scheme}; it needs 4.5:1.`)
    }
    // The code is read off the lamp-tinted fill, not the card.
    const onFill = contrast(palette[scheme].ink, palette[scheme].fill)
    if (onFill < 4.5) throw new Error(`Email code on its fill is ${onFill.toFixed(2)}:1 in ${scheme}; it needs 4.5:1.`)
  }

  // ---- paint: a class carries one colour role; the light value is inlined, the dark one is in <style>
  const PAINT = {
    'bg-page': ['background-color', 'page'],
    'bg-card': ['background-color', 'card'],
    'bg-fill': ['background-color', 'fill'],
    'bc-hair': ['border-color', 'hair'],
    'bg-accent': ['background-color', 'accent'],
    'c-ink': ['color', 'ink'],
    'c-muted': ['color', 'muted'],
    'c-muted-page': ['color', 'muted-page'],
  }
  const used = new Set()

  /** `class="…" style="…"` for an element: the paint classes' light values, then `style`. */
  const x = (classes = '', style = '') => {
    const names = classes.split(/\s+/).filter(Boolean)
    for (const name of names) {
      if (!PAINT[name]) throw new Error(`Unknown paint class "${name}".`)
      used.add(name)
    }
    const paint = names.map((name) => `${PAINT[name][0]}:${palette.light[PAINT[name][1]]}`)
    const css = [style.replace(/;$/, ''), ...paint].filter(Boolean).join(';')
    return `${names.length ? `class="${names.join(' ')}" ` : ''}style="${css}"`
  }

  // ---- type: sizes, line heights and tracking from the token scale, as px (Outlook reads px best)
  const families = Object.fromEntries(
    ['sans', 'mono', 'serif'].map((key) => {
      const list = tokens.fontFamily[key].$value.map(quote)
      const generic = list.pop()
      return [key, [...list, ...FALLBACKS[key], generic].join(',')]
    }),
  )
  /** `font-…` CSS for a step of the type scale in one family. */
  const type = (step, family = 'sans', override = {}) => {
    const t = { ...tokens.text[step].$value, ...override }
    const parts = [
      `font-family:${families[family]}`,
      `font-size:${px(t.fontSize)}`,
      `line-height:${px(t.lineHeight)}`,
      `font-weight:${t.fontWeight ?? 400}`,
    ]
    if (t.letterSpacing) parts.push(`letter-spacing:${px(t.letterSpacing * t.fontSize)}`)
    return parts.join(';')
  }
  const space = (name) => tokens.space[name].$value
  const radius = (name) => tokens.radius[name].$value

  // ---- components: what an email's card is made of
  /** The small uppercase label (the app's eyebrow), as the card's h1: the app's screen titles are eyebrows too. */
  const eyebrow = (text) =>
    `<h1 ${x('c-muted', `margin:0 0 ${px(space('ms'))};${type('eyebrow', 'mono')};text-transform:uppercase`)}>${text}</h1>`

  /** A paragraph of copy: `tone` is `muted` (default) or `muted-page`, `step` a step of the type scale. */
  const paragraph = (html, { tone = 'muted', step = 'subhead', style = '' } = {}) =>
    `<p ${x(`c-${tone}`, `margin:0;${type(step)};text-wrap:balance;${style}`)}>${html}</p>`

  /**
   * A code the member copies by hand: the app's code cell (a fill, a hairline ring, `md` corners, mono
   * figures) with the lamp's short rule under it, where the app marks the cell being typed into. One piece of
   * text, not six cells, so it selects with a triple tap and reads as one number. `text` is the code
   * or the template variable that stands for it. `size` and `tracking` (px) default to the six digits.
   */
  const code = (text, { size = 36, tracking = 9 } = {}) => {
    return (
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:separate"><tr>` +
      `<td align="center" ${x('bg-fill bc-hair', `border:1px solid;border-radius:${px(radius('md'))};padding:${px(space('lg'))} ${px(space('ms'))}`)}>` +
      // Letter-spacing trails the last digit; the same padding on the left keeps the six centred.
      `<div ${x('c-ink', `margin:0;font-family:${families.mono};font-size:${px(size)};line-height:${px(size + 8)};font-weight:500;letter-spacing:${px(tracking)};padding-left:${px(tracking)};white-space:nowrap;-webkit-user-select:all;user-select:all`)}>${text}</div>` +
      // The lamp rule: the focused field's 2 px line, short and centred under the digits.
      `<div ${x('bg-accent', `width:${px(size)};height:${px(tokens.stroke.focus.$value)};line-height:${px(tokens.stroke.focus.$value)};font-size:1px;margin:${px(space('ms'))} auto 0;border-radius:${px(radius('pill'))}`)}>&nbsp;</div>` +
      `</td></tr></table>`
    )
  }

  // ---- the document
  const darkRules = () => {
    const rules = (select) =>
      Object.entries(PAINT)
        .filter(([name]) => used.has(name))
        .map(([name, [prop, role]]) => `${select(name)}{${prop}:${palette.dark[role]}!important}`)
    const outlook = (attr) => rules((name) => `[${attr}] .${name}`)
    return [
      '@media (prefers-color-scheme:dark){',
      ...rules((name) => `.${name}`),
      '}',
      // Outlook.com's own dark mode rewrites colours unless it finds these attribute selectors.
      ...outlook('data-ogsc').filter((r) => !r.includes('background-color')),
      ...outlook('data-ogsb').filter((r) => r.includes('background-color')),
    ].join('\n')
  }

  /**
   * The whole document. `content` is the card's inside (eyebrow, paragraphs, a code), `footer` the
   * small line under the card, `preheader` the inbox preview text (hidden in the mail itself).
   * The wordmark is text, not the brand's SVG: "Bookretreats" in the serif italic, "with Nina" under
   * it, as the way-in screens set them (AuthFrame).
   */
  const render = ({ lang = 'de', title, preheader, content, footer = '' }) => {
    const maxWidth = tokens.size.maxContent.$value
    const wordmark = type('wordmark', 'serif')
    const body =
      `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${palette.light.page};opacity:0">${preheader}${'&zwnj;&nbsp;'.repeat(40)}</div>\n` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${palette.light.page}" ${x('bg-page', 'width:100%')}><tr>` +
      `<td align="center" style="padding:${px(space('xxl'))} ${px(space('screen'))}">\n` +
      `<!--[if mso]><table role="presentation" width="${maxWidth}" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->\n` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:${maxWidth}px">\n` +
      // header: the wordmark and the tagline, as on the way-in screens
      `<tr><td align="center" style="padding:0 0 ${px(space('xl'))}">` +
      `<p ${x('c-ink', `margin:0;${wordmark};font-style:italic`)}>Bookretreats</p>` +
      `<p ${x('c-muted-page', `margin:${px(space('sm'))} 0 0;${type('body')}`)}>with Nina</p>` +
      `</td></tr>\n` +
      // card
      `<tr><td ${x('bg-card bc-hair', `border:1px solid;border-radius:${px(radius('lg'))};padding:${px(space('lg'))}`)} bgcolor="${palette.light.card}">\n${content}\n</td></tr>\n` +
      // footer
      (footer
        ? `<tr><td align="center" ${x('c-muted-page', `padding:${px(space('lg'))} ${px(space('md'))} 0;${type('footnote')}`)}>${footer}</td></tr>\n`
        : '') +
      `</table>\n` +
      `<!--[if mso]></td></tr></table><![endif]-->\n` +
      `</td></tr></table>`

    return [
      '<!doctype html>',
      `<html lang="${lang}" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office">`,
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width,initial-scale=1">',
      '<meta http-equiv="X-UA-Compatible" content="IE=edge">',
      '<meta name="x-apple-disable-message-reformatting">',
      '<meta name="format-detection" content="telephone=no,date=no,address=no,email=no">',
      '<meta name="color-scheme" content="light dark">',
      '<meta name="supported-color-schemes" content="light dark">',
      `<title>${title}</title>`,
      '<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->',
      '<!-- Generated by design/emails.mjs from design/emails/ and design/tokens.json. Do not edit; see docs/DESIGN.md §10 and README "Mail". -->',
      `<style>\n:root{color-scheme:light dark;supported-color-schemes:light dark}\nbody{margin:0;padding:0;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}\n${darkRules()}\n</style>`,
      '</head>',
      `<body ${x('bg-page', 'margin:0;padding:0')}>`,
      `<div role="article" aria-roledescription="email" aria-label="${title}" lang="${lang}">`,
      body,
      '</div>',
      '</body>',
      '</html>',
      '',
    ].join('\n')
  }

  return { x, px, type, space, radius, eyebrow, paragraph, code, render, palette }
}
