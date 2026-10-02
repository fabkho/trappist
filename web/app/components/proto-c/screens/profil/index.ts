import type { ScreenGroup } from '../../registry'
import { withProps } from '../../registry'
import MyProfile from './MyProfile.vue'
import MyProfileV4 from './MyProfileV4.vue'
import Settings from './Settings.vue'

/**
 * Profil und Einstellungen (SPEC.md §4.5). Add your screens to `screens`; see
 * `components/proto-c/README.md`.
 *
 * **Entschieden:** "Mein Profil" sind die Kacheln (Bento, wie die Inbox) — der
 * erste Rahmen. Dahinter steht "A Offen" als dokumentierte Alternative, dann
 * die beiden verworfenen Entwürfe B und C. Denselben Körper zeichnet das
 * Profil-Sheet in der Karte-Gruppe (`ProfileBody.vue`).
 */
export const group: ScreenGroup = {
  key: 'profil',
  title: 'Profil',
  screens: [
    { key: 'mein-profil', title: 'Mein Profil · Kacheln', state: 'gewählt', component: MyProfile },
    {
      key: 'mein-profil-a',
      title: 'Mein Profil · A Offen (Alternative)',
      state: 'ohne Kästen',
      component: withProps(MyProfileV4, { layout: 'offen' }),
    },
    {
      key: 'mein-profil-b',
      title: 'Mein Profil · B Eine Karte',
      state: 'verworfen',
      component: withProps(MyProfileV4, { layout: 'karte' }),
    },
    {
      key: 'mein-profil-c',
      title: 'Mein Profil · C Kopf und Zahlen',
      state: 'verworfen',
      component: withProps(MyProfileV4, { layout: 'kopf' }),
    },
    { key: 'einstellungen', title: 'Einstellungen', state: 'mit Konto löschen', component: Settings },
  ],
}

export default group
