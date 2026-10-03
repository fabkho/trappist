import type { Component } from 'vue'
import type { Device } from './-variant'
import uebersicht from './screens/uebersicht'
import tableiste from './screens/tableiste'
import geburtstage from './screens/geburtstage'
import wochenenden from './screens/wochenenden'
import einladungen from './screens/einladungen'
import mitglieder from './screens/mitglieder'
import meldungen from './screens/meldungen'
import protokoll from './screens/protokoll'

/**
 * Every frame of the prototype, grouped by section; each group lives in its own
 * folder under `screens/` with an `index.ts`. A screen is one component that
 * reads the frame's variant, so the same entry renders in A, B and C and the
 * Vergleich view can line them up.
 */
export type Screen = {
  key: string
  title: string
  /** What this frame shows, e.g. "Sperren bestätigen". */
  state?: string
  component: Component
  props?: Record<string, unknown>
  device?: Device
}
export type Group = { key: string; title: string; note?: string; screens: Screen[] }

export const GROUPS: Group[] = [uebersicht, tableiste, geburtstage, wochenenden, einladungen, mitglieder, meldungen, protokoll]

export const FLAT = GROUPS.flatMap((group) =>
  group.screens.map((screen) => ({ ...screen, id: `${group.key}.${screen.key}`, groupTitle: group.title })),
)
