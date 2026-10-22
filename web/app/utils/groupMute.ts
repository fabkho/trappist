// A group's mute (docs/plans/groups.md, D12): „8 Stunden“, „1 Woche“, „Immer“, „Ton an“. The database keeps one time on her
// membership row: null = sound on, 'infinity' = always, else the time it runs until (`set_group_mute`, `group_info.muted_until`).
// Pure, so the sheet's choices and the sentence under the row are tested without a browser.

export type MuteChoice = 'hours8' | 'week' | 'always' | 'off'

export const MUTE_CHOICES: readonly MuteChoice[] = ['hours8', 'week', 'always', 'off']

const HOUR = 3_600_000

/** The time a choice runs until, as the database takes it: an ISO time, 'infinity' or null (sound on). */
export function muteUntil(choice: MuteChoice, now: Date = new Date()): string | null {
  if (choice === 'off') return null
  if (choice === 'always') return 'infinity'
  return new Date(now.getTime() + (choice === 'hours8' ? 8 * HOUR : 7 * 24 * HOUR)).toISOString()
}

/** Whether a stored mute still holds: 'infinity', or a time that has not come. A mute that has run out is none. */
export function isMuted(until: string | null | undefined, now: Date = new Date()): boolean {
  if (!until) return false
  if (until === 'infinity') return true
  const time = Date.parse(until)
  return Number.isFinite(time) && time > now.getTime()
}

/** Which choice a stored mute is, when it is one that has no time („Ton an“, „Immer“); a running timer has none. */
export function muteChoiceOf(until: string | null | undefined, now: Date = new Date()): MuteChoice | null {
  if (!isMuted(until, now)) return 'off'
  return until === 'infinity' ? 'always' : null
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** The row's value: „Ton an“, „Immer stumm“, „Stumm bis 18:30“ (today) or „Stumm bis 03.11.“ (later). */
export function muteSummary(until: string | null | undefined, now: Date = new Date()): string {
  if (!isMuted(until, now)) return 'Ton an'
  if (until === 'infinity') return 'Immer stumm'
  const at = new Date(until as string)
  if (sameDay(at, now)) return `Stumm bis ${at.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}`
  return `Stumm bis ${at.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })}`
}
