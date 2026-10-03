import type { Group } from '../../-registry'
import Liste from './Liste.vue'
import Leer from './Leer.vue'
import Gratulieren from './Gratulieren.vue'
import InboxMitglied from './InboxMitglied.vue'

// Screens of the Geburtstage section; each component reads the frame's variant (A, B, C).
export default {
  key: 'geburtstage',
  title: 'Geburtstage',
  note: 'Neu: Tag und Monat als freiwilliges Profilfeld, sichtbar nur für die Orga. Ein Tipp auf Gratulieren öffnet den Chat — das Mitglied sieht ihn von „Orga“.',
  screens: [
    { key: 'liste', title: 'Geburtstage', state: 'Heute, diese Woche, später im Mai', component: Liste },
    { key: 'monat', title: 'Geburtstage', state: 'Weiter unten: der Monat Mai', component: Liste, props: { scroll: 900 } },
    { key: 'leer', title: 'Geburtstage', state: 'Noch hat niemand einen Geburtstag angegeben', component: Leer },
    { key: 'gratulieren', title: 'Gratulieren', state: 'Der Chat mit Clara, geschrieben als Orga', component: Gratulieren },
    { key: 'inbox-mitglied', title: 'Inbox des Mitglieds', state: 'So kommt der Gruß bei Clara an', component: InboxMitglied },
  ],
} satisfies Group
