import type { Group } from '../../-registry'
import Liste from './Liste.vue'
import Bearbeiten from './Bearbeiten.vue'
import Teilnehmerinnen from './Teilnehmerinnen.vue'

// Screens of the Wochenenden section; each component reads the frame's variant (A, B, C).
export default {
  key: 'wochenenden',
  title: 'Wochenenden',
  screens: [
    { key: 'liste', title: 'Wochenenden', state: 'Kommende, vergangene, ausgeblendete', component: Liste },
    { key: 'liste-unten', title: 'Wochenenden', state: 'Gescrollt: vergangene und ausgeblendete', component: Liste, props: { scroll: 420 } },
    { key: 'bearbeiten', title: 'Bearbeiten', state: '„Die Stille des Waldes“, mit Aktiv-Schalter', component: Bearbeiten },
    { key: 'teilnehmerinnen', title: 'Teilnehmerinnen', state: 'Wer „Die Stille des Waldes“ im Profil hat', component: Teilnehmerinnen },
  ],
} satisfies Group
