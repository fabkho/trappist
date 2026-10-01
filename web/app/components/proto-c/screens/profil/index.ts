import type { ScreenGroup } from '../../registry'
import MyProfile from './MyProfile.vue'
import Settings from './Settings.vue'

/**
 * Profil und Einstellungen (SPEC.md §4.5). Add your screens to `screens`; see
 * `components/proto-c/README.md`.
 */
export const group: ScreenGroup = {
  key: 'profil',
  title: 'Profil',
  screens: [
    { key: 'mein-profil', title: 'Mein Profil', state: 'alle Abschnitte gefüllt', component: MyProfile },
    { key: 'einstellungen', title: 'Einstellungen', state: 'mit Konto löschen', component: Settings },
  ],
}

export default group
