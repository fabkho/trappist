// Builds pinned-card-mock.html (self-contained: tokens + fonts inlined) from template.html.
// Run from web/: node ../docs/plans/pinned-card/build.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const web = join(here, '../../../web')
const font = (pkg, file, family, weight, style = 'normal') =>
  `@font-face{font-family:'${family}';font-style:${style};font-weight:${weight};src:url(data:font/woff2;base64,${readFileSync(join(web, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64')}) format('woff2')}`
const fonts = [
  font('geist', 'geist-latin-400-normal.woff2', 'Geist', 400),
  font('geist', 'geist-latin-500-normal.woff2', 'Geist', 500),
  font('geist-mono', 'geist-mono-latin-400-normal.woff2', 'Geist Mono', 400),
  font('geist-mono', 'geist-mono-latin-500-normal.woff2', 'Geist Mono', 500),
  font('newsreader', 'newsreader-latin-400-normal.woff2', 'Newsreader', 400),
  font('newsreader', 'newsreader-latin-500-normal.woff2', 'Newsreader', 500),
  font('newsreader', 'newsreader-latin-400-italic.woff2', 'Newsreader', 400, 'italic'),
  font('newsreader', 'newsreader-latin-500-italic.woff2', 'Newsreader', 500, 'italic'),
].join('\n')
// @theme blocks are Tailwind-only: turn `@theme static {` into `:root {` for plain CSS.
const tokens = readFileSync(join(web, 'app/assets/css/tokens.generated.css'), 'utf8')
  .replace(/@theme static \{/, ':root {')
  .replace(/^\s*--[\w*-]+:\s*initial;\n/gm, '')
const out = readFileSync(join(here, 'template.html'), 'utf8').replace('/*FONTS*/', () => fonts).replace('/*TOKENS*/', () => tokens)
writeFileSync(join(here, 'pinned-card-mock.html'), out)
console.log('ok', out.length)
