import type { ScreenGroup } from '../../registry'
import { withProps } from '../../registry'
import AddToHome from './AddToHome.vue'
import SignIn from './SignIn.vue'
import SignUp from './SignUp.vue'
import Verify from './Verify.vue'

/**
 * Anmeldung — the email-first entry (spec 4.1): `/sign-in` → a known address
 * goes to `/verify`, an unknown one through `/sign-up` first. Only the states
 * that look different are drawn.
 */
export const group: ScreenGroup = {
  key: 'anmeldung',
  title: 'Anmeldung',
  screens: [
    { key: 'anmelden', title: 'Anmelden', state: 'E-Mail getippt, Fehler', component: SignIn },
    { key: 'neu-dabei', title: 'Neu dabei', state: 'Einladungscode falsch', component: SignUp },
    {
      key: 'code-teil',
      title: 'Code',
      state: 'drei Ziffern, Countdown',
      component: withProps(Verify, { state: 'teil' }),
    },
    {
      key: 'code-falsch',
      title: 'Code',
      state: 'falscher Code',
      component: withProps(Verify, { state: 'falsch' }),
    },
    { key: 'home-bildschirm', title: 'Zum Home-Bildschirm', state: 'Hinweis nach der ersten Anmeldung', component: AddToHome },
  ],
}

export default group
