import type { ScreenGroup } from '../../registry'
import Gesperrt from './Gesperrt.vue'
import Karte from './Karte.vue'
import Melden from './Melden.vue'
import ProfilSheet from './ProfilSheet.vue'
import Verbindungsstatus from './Verbindungsstatus.vue'

/**
 * Karte — the map of Germany with avatar markers, filter chips and the profile
 * sheet (SPEC.md §4.3), plus the two states that hang off it: the profile gate
 * of §4.1 U5 and the block/report sheet of §4.4.
 */
export const group: ScreenGroup = {
  key: 'karte',
  title: 'Karte',
  screens: [
    { key: 'karte', title: 'Karte', state: 'acht Mitglieder, ein Cluster', component: Karte },
    { key: 'gesperrt', title: 'Karte gesperrt', state: 'Profil noch nicht vollständig', component: Gesperrt },
    { key: 'profil-sheet', title: 'Profil-Sheet', state: 'große Rastung über der Karte', component: ProfilSheet },
    {
      key: 'verbindungsstatus',
      title: 'Verbindungsstatus',
      state: 'alle vier Zustände',
      component: Verbindungsstatus,
    },
    { key: 'melden', title: 'Melden und blockieren', state: '⋯ im Profil-Sheet', component: Melden },
  ],
}

export default group
