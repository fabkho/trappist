import type { Group } from '../../-registry'
import Liste from './Liste.vue'
import Neu from './Neu.vue'
import Detail from './Detail.vue'
import Widerrufen from './Widerrufen.vue'

// Screens of the Einladungen section; each component reads the frame's variant (A, B, C).
export default {
  key: 'einladungen',
  title: 'Einladungen',
  screens: [
    { key: 'liste', title: 'Codes', state: 'Aktive Codes, dann die beendeten', component: Liste },
    { key: 'liste-unten', title: 'Codes', state: 'Gescrollt: die beendeten Codes', component: Liste, props: { scroll: 380 } },
    { key: 'neu', title: 'Neuer Code', state: 'Blatt über der Liste', component: Neu },
    { key: 'detail', title: 'Code STILLE26', state: 'QR-Code für „Die Stille des Waldes“', component: Detail },
    { key: 'detail-unten', title: 'Code STILLE26', state: 'Gescrollt: wer dazugekommen ist, widerrufen', component: Detail, props: { scroll: 520 } },
    { key: 'widerrufen', title: 'Widerrufen', state: 'Die Frage vor dem Widerruf', component: Widerrufen },
  ],
} satisfies Group
