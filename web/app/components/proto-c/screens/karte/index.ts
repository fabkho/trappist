import type { ScreenGroup } from '../../registry'
import { withProps } from '../../registry'
import Gesperrt from './Gesperrt.vue'
import Karte from './Karte.vue'
import Melden from './Melden.vue'
import ProfilSheet from './ProfilSheet.vue'

/**
 * Karte — the map of Germany with avatar markers, filter chips and the profile
 * sheet (SPEC.md §4.3), plus the two states that hang off it: the profile gate
 * of §4.1 U5 and the block/report sheet of §4.4.
 *
 * The four connect states (docs/DESIGN.md §6) are four frames of the real
 * sheet, not a board of specimen buttons: the action is the pinned area at the
 * bottom of the sheet, so that is where it is shown.
 *
 * Since the decision the sheet carries the same body as "Mein Profil" (the
 * Kacheln); the last sheet frame shows the documented alternative "A Offen" in
 * the sheet's context — `layout="offen"`.
 */
export const group: ScreenGroup = {
  key: 'karte',
  title: 'Karte',
  screens: [
    { key: 'karte', title: 'Karte', state: 'acht Mitglieder, ein Cluster', component: Karte },
    { key: 'gesperrt', title: 'Karte gesperrt', state: 'Profil noch nicht vollständig', component: Gesperrt },
    { key: 'profil-sheet', title: 'Profil-Sheet', state: 'große Rastung, Verbinden', component: ProfilSheet },
    {
      key: 'profil-sheet-angefragt',
      title: 'Profil-Sheet',
      state: 'Anfrage gesendet',
      component: withProps(ProfilSheet, { connect: 'angefragt' }),
    },
    {
      key: 'profil-sheet-eingehend',
      title: 'Profil-Sheet',
      state: 'sie hat dich angefragt',
      component: withProps(ProfilSheet, { connect: 'eingehend' }),
    },
    {
      key: 'profil-sheet-verbunden',
      title: 'Profil-Sheet',
      state: 'verbunden',
      component: withProps(ProfilSheet, { connect: 'verbunden' }),
    },
    {
      key: 'profil-sheet-offen',
      title: 'Profil-Sheet · A Offen (Alternative)',
      state: 'Abschnitte statt Kacheln',
      component: withProps(ProfilSheet, { layout: 'offen' }),
    },
    { key: 'melden', title: 'Melden und blockieren', state: '⋯ im Profil-Sheet', component: Melden },
  ],
}

export default group
