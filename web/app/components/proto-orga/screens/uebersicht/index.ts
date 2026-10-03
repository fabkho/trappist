import type { Group } from '../../-registry'
import Uebersicht from './Uebersicht.vue'

export default {
  key: 'uebersicht',
  title: 'Übersicht',
  screens: [
    { key: 'start', title: 'Übersicht', state: 'Start des Tabs', component: Uebersicht },
    { key: 'desktop', title: 'Übersicht', state: 'Desktop, 1280 × 800: eine Spalte, mittig', component: Uebersicht, device: 'desktop' },
  ],
} satisfies Group
