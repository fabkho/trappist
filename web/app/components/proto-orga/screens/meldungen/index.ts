import type { Group } from '../../-registry'
import MeldungenListe from './MeldungenListe.vue'
import MeldungDetail from './MeldungDetail.vue'
import MeldungErledigt from './MeldungErledigt.vue'
import MeldungenLeer from './MeldungenLeer.vue'

// Screens of the Meldungen section; each component reads the frame's variant (A, B, C).
export default {
  key: 'meldungen',
  title: 'Meldungen',
  screens: [
    { key: 'liste', title: 'Meldungen', state: 'Drei offene, zwei erledigte Meldungen', component: MeldungenListe },
    { key: 'detail', title: 'Meldung', state: 'Offene Meldung über Tanja Vogel', component: MeldungDetail },
    { key: 'detail-unten', title: 'Meldung', state: 'Dieselbe Meldung, gescrollt: Herkunft und Aktionen', component: MeldungDetail, props: { scroll: 320 } },
    { key: 'sperren', title: 'Sperren', state: 'Die Frage vor der Sperre', component: MeldungDetail, props: { confirm: true, scroll: 280 } },
    { key: 'erledigt', title: 'Meldung, erledigt', state: 'Gesperrt von Nina, 3. April', component: MeldungErledigt },
    { key: 'erledigt-anonym', title: 'Meldung, erledigt', state: 'Von einem gelöschten Mitglied gemeldet, erledigt von Helena', component: MeldungErledigt, props: { reportId: 'r5' } },
    { key: 'leer', title: 'Meldungen, leer', state: 'Nichts offen', component: MeldungenLeer },
  ],
} satisfies Group
