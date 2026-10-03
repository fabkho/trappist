import type { Group } from '../../-registry'
import TabProfil from './TabProfil.vue'
import TabNamen from './TabNamen.vue'

// The fourth tab: who gets it, and what it is called. The same in A, B and C.
export default {
  key: 'tableiste',
  title: 'Tab-Leiste',
  note: 'in allen drei Varianten gleich',
  screens: [
    { key: 'orga', title: 'Mein Profil', state: 'Nina: vier Tabs, Punkt bei offener Meldung', component: TabProfil },
    { key: 'mitglied', title: 'Mein Profil', state: 'Ein Mitglied: drei Tabs wie bisher', component: TabProfil, props: { admin: false } },
    { key: 'namen', title: 'Tab-Leiste', state: 'Vorschläge für den Namen', component: TabNamen },
  ],
} satisfies Group
