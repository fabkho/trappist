/**
 * Volumes: a weekend is a numbered Volume („Volume 3“) or has a title of its own („Weekend London“,
 * owner's round r10). One place for how a weekend reads, so a profile, Profil bearbeiten, the map's
 * filter, the Orga's lists, the invite code it suggests and the matching sentence say it the same way.
 * The database keeps the same rule in `public.weekend_name()` and `public.weekend_code_base()`.
 */
import { orga } from './orga'

const { monthsShort } = orga.time

/** A weekend as far as its name goes: the title it has, else the number it has. */
export type WeekendName = { title?: string | null; volume?: number | null }

/** A weekend in a list: how it reads, and when it was (ISO `YYYY-MM-DD`) where the list knows. */
export type ListedWeekend = WeekendName & { startsOn?: string }

/** „Volume 3“. */
export const volumeLabel = (volume: number) => `Volume ${volume}`

/**
 * How a weekend reads, the one way: its own title when it has one, else „Volume N“. A stored weekend
 * always has one of the two (`weekends_volume_or_title`), so the empty string is only there for a row
 * that came in half.
 */
export function weekendLabel(weekend: WeekendName): string {
  const title = weekend.title?.trim()
  if (title) return title
  return weekend.volume != null ? volumeLabel(weekend.volume) : ''
}

/**
 * The order a list of weekends reads in: the Volumes first, ascending by their number (as the profile
 * and its sheet always listed them), then the weekends with a title of their own, newest first.
 */
export function byWeekend(a: ListedWeekend, b: ListedWeekend): number {
  if (a.volume != null && b.volume != null) return a.volume - b.volume
  if (a.volume != null) return -1
  if (b.volume != null) return 1
  return (b.startsOn ?? '').localeCompare(a.startsOn ?? '')
}

/** „Volume 1 · Volume 3 · Weekend London“: the profile's row and the member sheet. */
export function weekendsLine(weekends: readonly ListedWeekend[]): string {
  return [...weekends].sort(byWeekend).map(weekendLabel).join(' · ')
}

/** „Volume 3 · Okt. 2026“, „Weekend London · Okt. 2026“: a weekend in a list with when it was. */
export function weekendWhen(weekend: ListedWeekend & { startsOn: string }): string {
  const [year, month] = weekend.startsOn.slice(0, 10).split('-').map(Number)
  return `${weekendLabel(weekend)} · ${monthsShort[(month ?? 1) - 1]} ${year}`
}

/**
 * The code the Orga's form suggests for a weekend (`public.weekend_code_base()`): VOLUME3 for a Volume,
 * and for a weekend with a title of its own that title, upper-cased, its umlauts transliterated
 * (ä → AE) and everything dropped that is not A–Z or 0–9 — „Weekend London“ → WEEKENDLONDON. At most 27
 * characters, so the „-2“ of a taken code still fits, and WEEKEND when fewer than four are left (a code
 * is 4–32 characters: `admin_invite_code_invalid`).
 */
export function weekendCodeBase(weekend: WeekendName): string {
  if (weekend.volume != null) return `VOLUME${weekend.volume}`
  const title = (weekend.title ?? '')
    .replace(/ä/gi, 'AE')
    .replace(/ö/gi, 'OE')
    .replace(/ü/gi, 'UE')
    .replace(/ß/g, 'SS')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
  // A code is 4–32 characters (`admin_invite_code_invalid`): too little left is no code at all.
  if (title.length < 4) return 'WEEKEND'
  return title.slice(0, 27)
}
