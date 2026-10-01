import type { ScreenGroup } from '../../registry'
import Fertig from './Fertig.vue'
import Foto from './Foto.vue'
import UeberDich from './UeberDich.vue'
import WochenendenGenre from './WochenendenGenre.vue'

/**
 * Profil-Assistent — the wizard over the ten profile fields of SPEC.md §4.2,
 * plus the done screen that opens the map. Only the steps that look different
 * are drawn: a photo step, a step of text fields, a step of chips (in its error
 * state), and the end.
 */
export const group: ScreenGroup = {
  key: 'assistent',
  title: 'Profil-Assistent',
  screens: [
    { key: 'foto', title: 'Foto', state: 'Schritt 1, noch kein Bild', component: Foto },
    { key: 'ueber-dich', title: 'Über dich', state: 'Stadt im Fokus, Ortssuche offen', component: UeberDich },
    {
      key: 'wochenenden-genre',
      title: 'Wochenenden und Genre',
      state: 'kein Wochenende gewählt, Fehler',
      component: WochenendenGenre,
    },
    { key: 'fertig', title: 'Fertig', state: 'Profil vollständig', component: Fertig },
  ],
}

export default group
