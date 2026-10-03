import type { Group } from '../../-registry'
import Uebersicht from './UebersichtScreen.vue'

export default {
  key: 'uebersicht',
  title: 'Übersicht',
  screens: [
    { key: 'start', title: 'Übersicht', state: 'Start des Tabs', component: Uebersicht },
    { key: 'unten', title: 'Übersicht', state: 'Weiter unten', component: Uebersicht, props: { scroll: 9999 } },
    { key: 'desktop', title: 'Übersicht', state: 'Desktop, 1280 × 800: eine Spalte, mittig', component: Uebersicht, device: 'desktop' },
  ],
} satisfies Group
