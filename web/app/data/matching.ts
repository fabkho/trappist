import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { translateProfileError, type Genre } from './profile'
import type { Drink, Hobby } from './more'

/**
 * What two members share: „Was euch verbindet“ on the profile sheet and in the
 * request cards, „Vielleicht passt ihr zusammen“ in Friends
 * (docs/matching/decision.md). The database computes it from the public
 * profile fields both may see (`shared_with()`, `member_suggestions()`,
 * supabase/migrations/20270202120000_matching.sql) and hands back reasons as
 * data; `app/copy/matching.ts` turns them into sentences. No number ever
 * arrives here: the score only orders the suggestions, server-side.
 *
 * Framework-free like the rest of `app/data/`, so Vitest drives it in Node.
 */

// -------------------------------------------------------------------- types

/** Who loves the book in a two-sided reason: `her` = the other member, `you` = the signed-in one. */
export type Lover = 'her' | 'you'

/**
 * One thing they share, from the signed-in member's side ("du" = her), titles
 * in her own spelling. Kinds come roughly strongest first; the database sends
 * at most four, plus at most one `spark` (Gesprächsstoff) at the end.
 */
export type Reason =
  /** Both have it among their Lieblingsbücher. */
  | { kind: 'book'; title: string; author: string | null }
  /** Both were at these Volumes (numbers, ascending): members never see a weekend's title. */
  /**
   * `names` is how each shared weekend reads („Volume 3“, „Weekend London“); `volumes` are the numbers of the
   * ones that are a Volume — a weekend with a title of its own is no entry there (it has no number).
   */
  | { kind: 'weekend'; names: string[]; volumes: number[] }
  /** Both could not stand it (Nicht meins). */
  | { kind: 'dislike'; title: string }
  /** It lies unread on both SuBs. */
  | { kind: 'sub'; title: string }
  /** Same city, as she spells it. */
  | { kind: 'city'; city: string }
  /** Both buy every book of this author unseen (Auto-Buy-Autor:innen), as she spells the name. */
  | { kind: 'autobuy'; name: string }
  /** Both love a book by this author, different books (the bridge across languages). */
  | { kind: 'author'; name: string }
  /** Under 60 km apart, in steps of 5 km. */
  | { kind: 'near'; km: number }
  /** One loves it, it lies on the other's SuB (`loves: 'her'` = her favourite, on your SuB). */
  | { kind: 'sub_love'; title: string; loves: Lover }
  /** Genres both read; `other` is the own word when `andere` is among them. */
  | { kind: 'genre'; keys: Genre[]; other: string | null }
  /** Serien & Filme. */
  | { kind: 'screen'; title: string }
  | { kind: 'hobby'; keys: Hobby[]; other: string | null }
  /** Both read in English, or both in both (never said for Deutsch). */
  | { kind: 'language'; language: 'en' | 'mixed' }
  | { kind: 'drink'; keys: Drink[]; other: string | null }
  | { kind: 'emoji'; emojis: string[] }
  /** Gesprächsstoff: one loves what the other could not stand. Never counts. */
  | { kind: 'spark'; title: string; loves: Lover }

export type ReasonKind = Reason['kind']

export const REASON_KINDS = [
  'book',
  'weekend',
  'dislike',
  'sub',
  'city',
  'autobuy',
  'author',
  'near',
  'sub_love',
  'genre',
  'screen',
  'hobby',
  'language',
  'drink',
  'emoji',
  'spark',
] as const satisfies readonly ReasonKind[]

/** One of her suggestions: who, and why (the same reasons the sheet shows). */
export type Suggestion = { memberId: string; reasons: Reason[] }

/** The most suggestions the database hands out. */
export const SUGGESTIONS_MAX = 6

// ------------------------------------------------------------------ parsing

const KNOWN = new Set<string>(REASON_KINDS)

/**
 * The database's JSON as reasons. A kind this app does not know yet (a newer
 * database) is dropped rather than shown wrong.
 */
export function toReasons(raw: unknown): Reason[] {
  if (!Array.isArray(raw)) return []
  return raw.filter((r): r is Reason => !!r && typeof r === 'object' && KNOWN.has((r as { kind?: string }).kind ?? ''))
}

/** The book a reason is about, for its cover; null for reasons that are not about one book. */
export function reasonBook(reason: Reason): { title: string; author: string | null } | null {
  switch (reason.kind) {
    case 'book':
      return { title: reason.title, author: reason.author }
    case 'dislike':
    case 'sub':
    case 'sub_love':
    case 'spark':
      return { title: reason.title, author: null }
    default:
      return null
  }
}

/** A title as two members may spell it: case, spaces and the quotes around it do not count. */
const foldTitle = (title: string) => title.toLocaleLowerCase('de-DE').replace(/[\s"'„“‚‘»«]+/g, ' ').trim()

/**
 * The stored cover of the book a reason is about: the first copy of it in the
 * given lists (hers, then the signed-in member's, say) that has one. Null when
 * none has: `UiCover` draws the cloth.
 */
export function coverFrom(
  title: string,
  ...lists: ReadonlyArray<ReadonlyArray<{ title: string; cover?: string | null }>>
): string | null {
  const wanted = foldTitle(title)
  for (const list of lists) {
    const hit = list.find((book) => book.cover && foldTitle(book.title) === wanted)
    if (hit?.cover) return hit.cover
  }
  return null
}

// ----------------------------------------------------------------- the calls

/**
 * Reasons and suggestions, and „In Vorschlägen erscheinen“ (Einstellungen).
 * Every rule (whom she may hear about, the host, blocks, requests, the
 * opt-out) is the database's.
 */
export function createMatching(client: SupabaseClient) {
  return {
    /**
     * „Was euch verbindet“ with one member: strongest first, at most four plus
     * one Gesprächsstoff. `[]` = nothing in common yet („Noch nicht viel …“);
     * `null` = nothing to say about her at all (she cannot be seen, she is the
     * host, or it is her own profile): show no tile.
     */
    async sharedWith(memberId: string): Promise<Loaded<Reason[] | null>> {
      const { data, error } = await client.rpc('shared_with', { p_id: memberId })
      if (error) return failed(translateProfileError(error.message))
      return loaded(data === null ? null : toReasons(data))
    },

    /**
     * „Vielleicht passt ihr zusammen“: up to six members, best first, with the
     * reasons for each. Only members she can see, not the host, nobody she is
     * connected with or has an open request with, nobody who opted out. Empty
     * while her profile is unfinished.
     */
    async suggestions(): Promise<Loaded<Suggestion[]>> {
      const { data, error } = await client.rpc('member_suggestions')
      if (error) return failed(translateProfileError(error.message))
      const rows = (data ?? []) as Array<{ member_id: string; reasons: unknown }>
      return loaded(rows.map((r) => ({ memberId: r.member_id, reasons: toReasons(r.reasons) })))
    },

    /** „In Vorschlägen erscheinen“: on unless she switched it off. Read from her own account row. */
    async getInSuggestions(): Promise<Loaded<boolean>> {
      const { data: auth } = await client.auth.getSession()
      const id = auth.session?.user.id
      if (!id) return failed(translateProfileError('not_signed_in'))
      const { data, error } = await client
        .from('accounts')
        .select('in_suggestions')
        .eq('id', id)
        .maybeSingle<{ in_suggestions: boolean }>()
      if (error) return failed(translateProfileError(error.message))
      return loaded(data?.in_suggestions !== false)
    },

    /**
     * Switches „In Vorschlägen erscheinen“. Off, she is in nobody's
     * suggestions; she still gets her own and still sees what she shares with
     * others on their sheets. Resolves to the flag as stored.
     */
    async setInSuggestions(on: boolean): Promise<Loaded<boolean>> {
      const { data, error } = await client.rpc('set_in_suggestions', { p_on: on })
      if (error || typeof data !== 'boolean') return failed(translateProfileError(error?.message ?? ''))
      return loaded(data)
    },
  }
}

export type MatchingRepository = ReturnType<typeof createMatching>
