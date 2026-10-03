import { MONTHS, attendees, type Weekend } from '../../-data'

/**
 * Small helpers the three Wochenenden screens share. Everything that is real
 * mock data lives in `-data.ts`; this is only formatting for narrow rows.
 */

/** "Schwarzwald, Baden-Württemberg" → "Schwarzwald": the long form only fits a head. */
export const shortPlace = (w: Weekend) => w.location.split(',')[0]!.trim()

export const headcount = (w: Weekend) => attendees(w.id).length
export const faces = (w: Weekend, n = 4) => attendees(w.id).slice(0, n)

/** The date block of a row's lead: "JUN" over "14". */
export const monthOf = (w: Weekend) => MONTHS[new Date(w.starts).getMonth()]!.slice(0, 3)
export const dayOf = (w: Weekend) => new Date(w.starts).getDate()
