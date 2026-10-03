import type { Group } from '../../-registry'
import ProtokollListe from './ProtokollListe.vue'

// Screens of the Protokoll section; each component reads the frame's variant (A, B, C).
export default {
  key: 'protokoll',
  title: 'Protokoll',
  note: 'optional',
  screens: [
    { key: 'liste', title: 'Protokoll', state: 'Acht Einträge, nach Monat', component: ProtokollListe },
    { key: 'liste-unten', title: 'Protokoll', state: 'Dasselbe, gescrollt: März und Februar', component: ProtokollListe, props: { scroll: 420 } },
  ],
} satisfies Group
