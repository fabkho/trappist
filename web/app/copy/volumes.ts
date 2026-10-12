/**
 * Volumes: every weekend is a numbered Volume, and members only ever see the number (owner's round r5);
 * the weekend's title stays with the Orga. One place for how a Volume reads, so a profile, Profil
 * bearbeiten, the map's filter and the matching sentence say it the same way.
 */
import { orga } from './orga'

const { monthsShort } = orga.time

/** „Volume 3“. */
export const volumeLabel = (volume: number) => `Volume ${volume}`

/** „Volume 1 · Volume 3“, ascending: the profile's row and the sheet. */
export const volumesLine = (volumes: readonly number[]) =>
  [...volumes].sort((a, b) => a - b).map(volumeLabel).join(' · ')

/** „Volume 3 · Okt. 2026“: a Volume in a list (Profil bearbeiten, the wizard) with when it was. `startsOn` is ISO. */
export function volumeWhen(volume: number, startsOn: string): string {
  const [year, month] = startsOn.slice(0, 10).split('-').map(Number)
  return `${volumeLabel(volume)} · ${monthsShort[(month ?? 1) - 1]} ${year}`
}

/** „Vol. 3“: the Orga's screens keep „Wochenenden“ and put the number before each title. */
export const volumeShort = (volume: number) => `Vol. ${volume}`

/** „Vol. 3 · Die Stille des Waldes“. */
export const volumeTitle = (volume: number, title: string) => `${volumeShort(volume)} · ${title}`
