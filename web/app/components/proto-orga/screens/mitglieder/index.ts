import type { Group } from '../../-registry'
import MemberList from './MemberList.vue'
import MemberDetail from './MemberDetail.vue'

// Mitglieder: the searchable list with its four filters, a member as the Orga
// sees her, and the three weighty actions (Orga, Orga-Rechte, Sperren).
export default {
  key: 'mitglieder',
  title: 'Mitglieder',
  screens: [
    { key: 'liste', title: 'Mitglieder', state: 'Alle, Suche und Filter', component: MemberList },
    { key: 'unvollstaendig', title: 'Mitglieder', state: 'Filter „Unvollständig“', component: MemberList, props: { filter: 'unvollstaendig' } },
    { key: 'suche', title: 'Mitglieder', state: 'Suche „ber“', component: MemberList, props: { query: 'ber' } },
    { key: 'detail', title: 'Mitglied', state: 'Clara: was nur die Orga sieht', component: MemberDetail },
    { key: 'detail-profil', title: 'Mitglied', state: 'Weiter unten: ihr Profil in Kacheln, Sperren', component: MemberDetail, props: { scroll: 9999 } },
    { key: 'orga', title: 'Mitglied', state: 'Zur Orga machen', component: MemberDetail, props: { overlay: 'orga' } },
    { key: 'entziehen', title: 'Mitglied', state: 'Helena: Orga-Rechte entziehen', component: MemberDetail, props: { memberId: 'm10', overlay: 'entziehen' } },
    { key: 'sperren', title: 'Mitglied', state: 'Bianca sperren: Konto und Adresse', component: MemberDetail, props: { memberId: 'm22', overlay: 'sperren' } },
    { key: 'gesperrt', title: 'Mitglied', state: 'Sandra, gesperrt, Sperre aufheben', component: MemberDetail, props: { memberId: 'm24' } },
  ],
} satisfies Group
