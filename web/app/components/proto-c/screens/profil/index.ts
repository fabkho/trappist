import type { ScreenGroup } from '../../registry'
import { withProps } from '../../registry'
import MyProfile from './MyProfile.vue'
import MyProfileV4 from './MyProfileV4.vue'
import Settings from './Settings.vue'

/**
 * Profil und Einstellungen (SPEC.md §4.5). Add your screens to `screens`; see
 * `components/proto-c/README.md`.
 *
 * "Mein Profil" steht viermal nebeneinander, solange V4 sich entscheidet: die
 * drei Entwürfe A/B/C aus `MyProfileV4.vue` und die bisherigen Kacheln zum
 * Vergleich. Die erste Zeile bleibt der Schirm, wie V1–V3 ihn kennen.
 */
export const group: ScreenGroup = {
  key: 'profil',
  title: 'Profil',
  screens: [
    { key: 'mein-profil', title: 'Mein Profil', state: 'alle Abschnitte gefüllt', component: MyProfile },
    {
      key: 'mein-profil-a',
      title: 'Mein Profil · A Offen',
      state: 'ohne Kästen',
      component: withProps(MyProfileV4, { layout: 'offen' }),
    },
    {
      key: 'mein-profil-b',
      title: 'Mein Profil · B Eine Karte',
      state: 'eine gruppierte Karte',
      component: withProps(MyProfileV4, { layout: 'karte' }),
    },
    {
      key: 'mein-profil-c',
      title: 'Mein Profil · C Kopf und Zahlen',
      state: 'Kopf, drei Kacheln, offene Abschnitte',
      component: withProps(MyProfileV4, { layout: 'kopf' }),
    },
    {
      key: 'mein-profil-kacheln',
      title: 'Mein Profil · Kacheln (bisher)',
      state: 'zum Vergleich',
      component: withProps(MyProfile, { layout: 'kacheln' }),
    },
    { key: 'einstellungen', title: 'Einstellungen', state: 'mit Konto löschen', component: Settings },
  ],
}

export default group
