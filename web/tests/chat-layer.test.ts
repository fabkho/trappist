import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The chat layer's guard (`web/layers/chat/`, docs/plans/groups.md, „Port to BetterReads“), like `ui-base.test.ts`
 * for the base: the layer is what BetterReads will take by a subtree split, so it never reaches into this app. Every
 * file under it imports only from itself, `vue`, the UI base (`#layers/ui/…`, `@fabkho/ui/pure/…`); it knows no app
 * alias (`~/`, `@/`, `~~/`, `#imports`), no Pinia and no Supabase; it uses no auto-import; and it says no word of
 * this app's domain. A new file is checked without a list to keep. No stack needed.
 */

const layer = fileURLToPath(new URL('../layers/chat/', import.meta.url))

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

const files = filesUnder(layer).filter((file) => /\.(ts|js|mjs|vue)$/.test(file))
const sourceOf = (file: string) => readFileSync(file, 'utf8')
const nameOf = (file: string) => relative(layer, file).split(sep).join('/')

/** Every module specifier a file imports, statically, dynamically or by `export … from`. */
function importsOf(source: string): string[] {
  const found: string[] = []
  const patterns = [/\b(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]/g, /\bimport\s*['"]([^'"]+)['"]/g, /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g]
  for (const pattern of patterns) for (const match of source.matchAll(pattern)) found.push(match[1]!)
  return found
}

/** What an import may be: the layer itself, Vue and the base's pure helpers. */
function allowed(file: string, specifier: string): boolean {
  if (specifier === 'vue') return true
  if (specifier.startsWith('#layers/ui/') || specifier.startsWith('@fabkho/ui/pure/')) return true
  // Inside the layer a file reaches another by a relative path: the `#layers/chat/` alias is the app's way in, and the package has none.
  if (specifier.startsWith('.')) {
    const target = resolve(dirname(file), specifier)
    return target === layer.replace(/\/$/, '') || target.startsWith(layer)
  }
  return false
}

// The domain words of this app: none of them in an identifier, a string or a comment of the layer.
const DOMAIN_WORDS = /\b(trappist|orga|verbind\w*|wochenend\w*|volume\w*|feed\w*|friends|gespräch\w*|inbox)\b/i

// German in a layer that goes public: an umlaut, the „ “ quotes of a German sentence, and the words of this app's own language that
// would be its book club's (`\b` keeps `Prologue` and `chat` out of it).
const GERMAN = /[äöüß„“]|\b(?:kapitel|prolog|buch|bücher|gruppe|gruppen|gastgeberin|nachricht|nachrichten|lesestand|stelle|davor|danach|zusammen|gelesen|neu|je)\b/i

// Nuxt would auto-import these; the layer imports them from `vue`.
const AUTO_IMPORTS = ['ref', 'computed', 'reactive', 'watch', 'watchEffect', 'toValue', 'toRef', 'onMounted', 'onBeforeUnmount', 'shallowRef', 'defineStore', 'useRoute', 'useRouter', 'navigateTo']

describe('the chat layer', () => {
  it('has files to guard', () => {
    expect(files.length).toBeGreaterThan(0)
    expect(existsSync(join(layer, 'nuxt.config.ts'))).toBe(true)
    // The layer's files, with the app's own parts left out (they were never the layer's: `inviteState` lives in the app since
    // the split's first step, `app/components/feed/inviteState.ts`). A later file is guarded without being named here.
    expect(files.map(nameOf)).toEqual(
      expect.arrayContaining([
        'app/types/adapter.ts',
        'app/utils/queue.ts',
        'app/utils/thread.ts',
        'app/utils/chapters.ts',
        'app/utils/veil.ts',
        'app/utils/photo.ts',
        'app/utils/klipy.ts',
        'app/utils/errors.ts',
        'app/composables/useThread.ts',
        'app/composables/useBuddyRead.ts',
      ]),
    )
    expect(files.map(nameOf)).not.toContain('app/utils/inviteState.ts')
  })

  it('imports only from itself (relative paths), Vue and the UI base', () => {
    const offenders = files.flatMap((file) =>
      importsOf(sourceOf(file))
        .filter((specifier) => !allowed(file, specifier))
        .map((specifier) => `${nameOf(file)} imports ${specifier}`),
    )
    expect(offenders).toEqual([])
  })

  it('knows no app alias, no Pinia, no Supabase', () => {
    const banned = /(?:^|['"`])(?:~\/|@\/|~~\/|@@\/|#imports|#app|pinia|@pinia|@supabase)/
    const offenders = files.flatMap((file) =>
      sourceOf(file)
        .split('\n')
        .map((line, index) => ({ line, index }))
        .filter(({ line }) => /\bfrom\s|import\(|require\(/.test(line) && banned.test(line))
        .map(({ index }) => `${nameOf(file)}:${index + 1}`),
    )
    expect(offenders).toEqual([])
  })

  it('the live channel takes its client as an injected `RealtimeLike` and imports no realtime-js', () => {
    const file = files.find((f) => nameOf(f) === 'app/utils/liveChannel.ts')
    expect(file).toBeDefined()
    const source = sourceOf(file!)
    expect(source).toContain('RealtimeLike')
    expect(importsOf(source).filter((specifier) => specifier.startsWith('@supabase'))).toEqual([])
    expect(source).not.toMatch(/supabase|realtime-js/i)
  })

  it('uses no auto-import', () => {
    const offenders = files.flatMap((file) => {
      const source = sourceOf(file)
      const imported = importsOf(source).length ? source : ''
      return AUTO_IMPORTS.filter((name) => new RegExp(`(?<![.\\w])${name}\\(`).test(source)).filter(
        (name) => !new RegExp(`import[^;]*\\b${name}\\b[^;]*from\\s*['"]vue['"]`, 's').test(imported) && !new RegExp(`\\bfunction ${name}\\b|\\bconst ${name}\\b`).test(source),
      ).map((name) => `${nameOf(file)} uses ${name}() without importing it`)
    })
    expect(offenders).toEqual([])
  })

  it('says no word of the app\'s domain', () => {
    const offenders = files
      .filter((file) => nameOf(file) !== 'nuxt.config.ts')
      .flatMap((file) =>
        sourceOf(file)
          .split('\n')
          .flatMap((line, index) => {
            const hit = DOMAIN_WORDS.exec(line)
            return hit ? [`${nameOf(file)}:${index + 1} says „${hit[0]}“`] : []
          }),
      )
    expect(offenders).toEqual([])
  })

  it('has no German in it, comments included', () => {
    const offenders = files.flatMap((file) =>
      sourceOf(file)
        .split('\n')
        .flatMap((line, index) => {
          const hit = GERMAN.exec(line)
          return hit ? [`${nameOf(file)}:${index + 1} has „${hit[0]}“`] : []
        }),
    )
    expect(offenders).toEqual([])
  })

  it('sees an offender when there is one (the checks are not blind)', () => {
    expect(allowed(join(layer, 'app/utils/x.ts'), '~/data/chat')).toBe(false)
    expect(allowed(join(layer, 'app/utils/x.ts'), 'pinia')).toBe(false)
    expect(allowed(join(layer, 'app/utils/x.ts'), '../../../../app/data/chat')).toBe(false)
    expect(allowed(join(layer, 'app/utils/x.ts'), '../types/adapter')).toBe(true)
    expect(allowed(join(layer, 'app/utils/x.ts'), '#layers/chat/app/types/adapter')).toBe(false)
    expect(allowed(join(layer, 'app/utils/x.ts'), '@fabkho/ui/pure/timeline')).toBe(true)
    expect(importsOf("import { a } from '~/x'\nexport * from '@supabase/supabase-js'\nconst m = await import('./y')")).toEqual([
      '~/x',
      '@supabase/supabase-js',
      './y',
    ])
    expect(DOMAIN_WORDS.test('the Orga hides a message')).toBe(true)
    expect(DOMAIN_WORDS.test('a message in a thread')).toBe(false)
    for (const german of ['Kapitel 7', 'a „quote“', 'Größe', 'Das ganze Buch', 'je 3 zusammen']) expect(GERMAN.test(german), german).toBe(true)
    for (const english of ['Chapter 7', 'the Prologue', 'a chat message', 'a new thread', 'a book, a group', 'the stellar view']) expect(GERMAN.test(english), english).toBe(false)
  })
})
