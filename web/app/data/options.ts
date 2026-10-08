import type { SupabaseClient } from '@supabase/supabase-js'
import { done, failed, loaded, refusedWith, type Done, type Loaded } from './result'
import { translateAdminError } from './admin'

/**
 * The profile's choices (owner's test round 2): the genres, drinks and hobbies a member picks
 * from, kept by the Orga in the database (`profile_options`,
 * supabase/migrations/20270217120000_profile_options.sql) instead of fixed lists in the app.
 *
 * An option has a stable `key` (what profiles store, never changed), a `label` (what every screen
 * shows; the Orga may rename it) and a place in its list. A retired option is no longer offered,
 * but stays on the profiles that have it, with its label, and matching keeps counting it.
 * "andere" (her own word) is no option: it is always offered, last.
 *
 * Everyone signed in reads the lists (`list`); the Orga writes them (`admin*`), each write a line
 * in the Protokoll. The pure helpers below answer what a screen needs: what to offer, what a key
 * reads as. Framework-free like the rest of `app/data/`, so Vitest drives it in Node.
 */

// ===================================================================== types

export const OPTION_KINDS = ['genre', 'drink', 'hobby'] as const
export type OptionKind = (typeof OPTION_KINDS)[number]

/** Her own word: always offered, last, with a text field (genre_other, drink_other, hobby_other). */
export const OTHER_KEY = 'andere'

export type ProfileOption = {
  id: string
  kind: OptionKind
  /** What profiles store; never changes. */
  key: string
  /** What every screen shows. */
  label: string
  /** The order offered, within its kind. */
  position: number
  /** Removed by the Orga: no longer offered, still on the profiles that have it. */
  retired: boolean
}

/** An option as the Orga sees it: with how many profiles have it. */
export type AdminOption = ProfileOption & { members: number }

/** What a label may be (`profile_options_label_len`). */
export const OPTION_LABEL_MAX = 40

// ============================================================== pure helpers

const byPosition = (a: ProfileOption, b: ProfileOption) => a.position - b.position || a.label.localeCompare(b.label, 'de')

/** The options of a kind that are offered, in their order ("andere" not included). */
export function offeredOptions<T extends ProfileOption>(options: readonly T[], kind: OptionKind): T[] {
  return options.filter((o) => o.kind === kind && !o.retired).sort(byPosition)
}

/** The retired options of a kind. */
export function retiredOptions<T extends ProfileOption>(options: readonly T[], kind: OptionKind): T[] {
  return options.filter((o) => o.kind === kind && o.retired).sort(byPosition)
}

/**
 * The chips a form shows: the offered options, then the retired ones she still has (so they stand
 * as chosen and she can let them go; nobody else is offered them). "andere" not included.
 */
export function choiceOptions(options: readonly ProfileOption[], kind: OptionKind, picked: readonly string[]): ProfileOption[] {
  const kept = retiredOptions(options, kind).filter((o) => picked.includes(o.key))
  return [...offeredOptions(options, kind), ...kept]
}

/** A key nobody knows (the list is not loaded yet): readable all the same, "red-bull" → "Red bull". */
export function keyAsLabel(key: string): string {
  const words = key.replace(/-+/g, ' ').trim()
  return words ? words[0]!.toUpperCase() + words.slice(1) : key
}

/** What a key reads as: its option's label, retired or not. */
export function optionLabel(options: readonly ProfileOption[], kind: OptionKind, key: string): string {
  return options.find((o) => o.kind === kind && o.key === key)?.label ?? keyAsLabel(key)
}

/**
 * A list of keys as it reads, in her order: each option's label, and for "andere" her own word
 * (`otherLabel`, the plain "Andere", while she has not written one).
 */
export function optionNames(
  options: readonly ProfileOption[],
  kind: OptionKind,
  keys: readonly string[],
  other: string | null | undefined,
  otherLabel: string,
): string[] {
  return keys.map((key) => (key === OTHER_KEY ? other || otherLabel : optionLabel(options, kind, key)))
}

/** Tidies a label as the database stores it: trimmed, inner blanks as one. */
export function tidyLabel(label: string): string {
  return label.replace(/\s+/g, ' ').trim()
}

/** A list moved one place: `id` swaps with its neighbour among the offered ones of its kind (none at an edge). */
export function moveOption<T extends ProfileOption>(options: readonly T[], id: string, step: -1 | 1): T[] {
  const row = options.find((o) => o.id === id)
  if (!row || row.retired) return [...options]
  const list = offeredOptions(options, row.kind)
  const at = list.findIndex((o) => o.id === id)
  const to = at + step
  if (to < 0 || to >= list.length) return [...options]
  const order = [...list]
  ;[order[at], order[to]] = [order[to]!, order[at]!]
  const place = new Map(order.map((o, i) => [o.id, i + 1]))
  return options.map((o) => (place.has(o.id) ? { ...o, position: place.get(o.id)! } : o))
}

// ===================================================================== cache

/** The lists as last read, on this device: screens have their labels before the first answer. */
export const OPTIONS_CACHE_KEY = 'trappist.profileOptions'

/** The slice of Storage the cache needs; `window.localStorage` fits. */
export type OptionsStorage = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export function readCachedOptions(storage: OptionsStorage | null | undefined): ProfileOption[] {
  try {
    const raw = storage?.getItem(OPTIONS_CACHE_KEY)
    const list: unknown = raw ? JSON.parse(raw) : []
    if (!Array.isArray(list)) return []
    return list.filter(
      (o): o is ProfileOption =>
        !!o &&
        typeof o.id === 'string' &&
        (OPTION_KINDS as readonly string[]).includes(o.kind) &&
        typeof o.key === 'string' &&
        typeof o.label === 'string' &&
        typeof o.position === 'number' &&
        typeof o.retired === 'boolean',
    )
  } catch {
    return []
  }
}

export function writeCachedOptions(storage: OptionsStorage | null | undefined, options: readonly ProfileOption[]): void {
  try {
    storage?.setItem(
      OPTIONS_CACHE_KEY,
      JSON.stringify(options.map(({ id, kind, key, label, position, retired }) => ({ id, kind, key, label, position, retired }))),
    )
  } catch {
    // Full or blocked storage: the lists come from the network next time.
  }
}

// ============================================================== German errors

/** Every refusal of the option functions, keyed by the database's exception. */
const RULES: Array<{ match: string; sentence: string }> = [
  { match: 'option_label_missing', sentence: 'Bitte gib eine Bezeichnung ein.' },
  { match: 'option_label_too_long', sentence: `Die Bezeichnung darf höchstens ${OPTION_LABEL_MAX} Zeichen lang sein.` },
  { match: 'option_label_taken', sentence: 'Das gibt es in dieser Liste schon.' },
  { match: 'option_not_found', sentence: 'Das gibt es nicht mehr. Lade die Liste neu.' },
  { match: 'option_retired', sentence: 'Das ist entfernt und hat keinen Platz in der Liste.' },
  { match: 'option_kind_unknown', sentence: 'Diese Liste gibt es nicht.' },
  { match: 'option_step_invalid', sentence: 'Das geht nur um einen Platz.' },
]

/** German sentence for a refusal of the option functions (else the Orga's, else the profile's). */
export function translateOptionError(message: string): string {
  const m = message.toLowerCase()
  return RULES.find((r) => m.includes(r.match))?.sentence ?? translateAdminError(message)
}

/** The keys `translateOptionError` knows, for tests. */
export const OPTION_ERROR_KEYS = RULES.map((r) => r.match)

// ============================================================== the calls

type OptionRow = {
  id: string
  kind: OptionKind
  key: string
  label: string
  position: number
  retired_at: string | null
}

const fromRow = (r: OptionRow): ProfileOption => ({
  id: r.id,
  kind: r.kind,
  key: r.key,
  label: r.label,
  position: r.position,
  retired: r.retired_at !== null,
})

export function createOptions(client: SupabaseClient) {
  async function act(fn: string, args: Record<string, unknown>): Promise<Done> {
    const { error } = await client.rpc(fn, args)
    return error ? refusedWith(translateOptionError(error.message)) : done()
  }

  return {
    /** Every option, retired ones too (a profile may have one). For anyone signed in. */
    async list(): Promise<Loaded<ProfileOption[]>> {
      const { data, error } = await client
        .from('profile_options')
        .select('id, kind, key, label, position, retired_at')
        .order('kind')
        .order('position')
      if (error) return failed(translateOptionError(error.message))
      return loaded((data as OptionRow[]).map(fromRow))
    },

    /** Every option with how many profiles have it. The Orga only. */
    async adminList(): Promise<Loaded<AdminOption[]>> {
      const { data, error } = await client.rpc('admin_profile_options')
      if (error) return failed(translateOptionError(error.message))
      return loaded((data as Array<OptionRow & { members: number }>).map((r) => ({ ...fromRow(r), members: r.members })))
    },

    /** A new option at the end of its list; resolves to its id. Its key is made from the label. */
    async add(kind: OptionKind, label: string): Promise<Loaded<string>> {
      const { data, error } = await client.rpc('admin_add_profile_option', { p_kind: kind, p_label: label })
      if (error) return failed(translateOptionError(error.message))
      return loaded(data as string)
    },

    /** A new label; the key stays, every profile that has it reads the new one. */
    rename(id: string, label: string): Promise<Done> {
      return act('admin_rename_profile_option', { p_id: id, p_label: label })
    },

    /** One place up (-1) or down (1) among the offered ones of its kind. */
    move(id: string, step: -1 | 1): Promise<Done> {
      return act('admin_move_profile_option', { p_id: id, p_step: step })
    },

    /** No longer offered; stays on the profiles that have it. */
    retire(id: string): Promise<Done> {
      return act('admin_retire_profile_option', { p_id: id })
    },

    /** Offered again, at the end of its list. */
    restore(id: string): Promise<Done> {
      return act('admin_restore_profile_option', { p_id: id })
    },
  }
}

export type OptionsApi = ReturnType<typeof createOptions>
