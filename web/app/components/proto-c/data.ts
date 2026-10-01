/**
 * Mock content for Runde 2, on top of `components/proto/data.ts` (members,
 * portraits, weekends, genres, requests, threads, chat, map pins — import those
 * from there, do not duplicate them).
 *
 * Nothing here talks to Supabase.
 */
import type { Member } from '~/components/proto/data'

/** The signed-in member of this round. */
export const me: Member = {
  id: 'lena',
  name: 'Lena Sommer',
  short: 'Lena',
  age: 29,
  city: 'Frankfurt',
  photo: 'https://randomuser.me/api/portraits/women/90.jpg',
  fallback: 1,
  genre: 'Literarische Fiktion',
  about: 'Ich lese langsam und doppelt. Lieber ein Buch zweimal als zwei Bücher einmal.',
  weekends: ['Die Stille des Waldes', 'Ein Austen-Herbst im Schwarzwald'],
  top3: [
    { title: 'Die Unendlichkeit in einer Stunde', author: 'Judith Schalansky' },
    { title: 'Drei Kameradinnen', author: 'Shida Bazyar' },
    { title: 'Der Zauberberg', author: 'Thomas Mann' },
  ],
  nope: 'Ratgeber',
}

/** The address every auth screen shows. */
export const myEmail = 'lena.sommer@beispiel.de'

/** The invite code typed on the sign-up screen. */
export const inviteCode = 'RETREAT26'

/** The organizer, by name — member-facing copy never says "Admin". */
export const organizer = 'Nina'

/** Where the privacy checkbox links to (same as `app/pages/sign-up.vue`). */
export const privacyUrl = 'https://bookretreats.de/privacy'
