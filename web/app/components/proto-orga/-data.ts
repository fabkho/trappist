/**
 * Static mock data for the Orga prototype (`/prototype/orga`). No database: the
 * whole admin area is drawn from these rows. "Today" is fixed so birthdays,
 * "neu diese Woche" and the next weekend always read the same.
 *
 * Weekends are the nine of `supabase/seed.sql`; the first twelve members are
 * the seed's demo members, the rest are made up so the lists feel like ~25.
 */
import type { Book } from '~/data/profile'

export const TODAY = new Date(2026, 4, 14) // Donnerstag, 14. Mai 2026

export const ORGANISER = 'Nina'

export const SIGNUP_BASE = 'trappist.app/?code='

// ------------------------------------------------------------------ weekends

export type Weekend = {
  id: string
  title: string
  starts: string // ISO
  ends: string
  location: string
  active: boolean
}

export const WEEKENDS: Weekend[] = [
  { id: 'w1', title: 'Stille Wasser am Bodensee', starts: '2025-05-11', ends: '2025-05-18', location: 'Bodensee, Baden-Württemberg', active: true },
  { id: 'w2', title: 'Meeresrauschen und Marguerite Duras', starts: '2025-08-03', ends: '2025-08-10', location: 'Ostsee, Mecklenburg-Vorpommern', active: true },
  { id: 'w3', title: 'Ein Austen-Herbst im Schwarzwald', starts: '2025-11-12', ends: '2025-11-18', location: 'Schwarzwald, Baden-Württemberg', active: true },
  { id: 'w4', title: 'Wintermärchen im Allgäu', starts: '2025-12-14', ends: '2025-12-21', location: 'Allgäu, Bayern', active: true },
  { id: 'w5', title: 'Volumne 16', starts: '2026-03-27', ends: '2026-03-30', location: 'Landal de Waufsberg', active: true },
  { id: 'w6', title: 'Die Stille des Waldes', starts: '2026-06-14', ends: '2026-06-16', location: 'Schwarzwald, Baden-Württemberg', active: true },
  { id: 'w7', title: 'Atem der Küste', starts: '2026-09-04', ends: '2026-09-11', location: 'Ostsee, Schleswig-Holstein', active: true },
  { id: 'w8', title: 'Grünes Herz der Alpen', starts: '2026-10-20', ends: '2026-10-28', location: 'Bayerische Alpen, Bayern', active: true },
  { id: 'w9', title: 'Abgesagt — Nordsee 2026', starts: '2026-04-10', ends: '2026-04-12', location: 'Sylt, Schleswig-Holstein', active: false },
]

export const weekendById = (id: string) => WEEKENDS.find((w) => w.id === id)!

export function weekendState(w: Weekend): 'upcoming' | 'past' | 'retired' {
  if (!w.active) return 'retired'
  return new Date(w.ends) >= TODAY ? 'upcoming' : 'past'
}

export const UPCOMING = WEEKENDS.filter((w) => weekendState(w) === 'upcoming')
export const PAST = WEEKENDS.filter((w) => weekendState(w) === 'past').reverse()
export const RETIRED = WEEKENDS.filter((w) => weekendState(w) === 'retired')
export const NEXT_WEEKEND = UPCOMING[0]!

// ------------------------------------------------------------------- members

export type Member = {
  id: string
  name: string
  age: number
  city: string
  photo?: string
  email: string
  joined: string // ISO
  code: string
  weekends: string[] // weekend ids
  genres: string[]
  top: Book[]
  hate: Book[]
  about: string | null
  /** Day and month only; null when she left it empty. */
  birthday: { d: number; m: number } | null
  role: 'member' | 'admin'
  status: 'active' | 'incomplete' | 'banned'
  banned?: { at: string; by: string; reason: string }
  /** For incomplete profiles: what is still missing. */
  missing?: string
}

const photo = (n: number) => `https://randomuser.me/api/portraits/women/${n}.jpg`
const b = (title: string, author: string): Book => ({ title, author })

export const MEMBERS: Member[] = [
  {
    id: 'm00', name: 'Nina Albrecht', age: 41, city: 'Freiburg im Breisgau', photo: photo(44), email: 'nina@bookretreats.de',
    joined: '2025-04-02', code: '—', weekends: ['w1', 'w2', 'w3', 'w4', 'w5'], genres: ['Literarische Fiktion', 'Klassiker'],
    top: [b('Die Wand', 'Marlen Haushofer'), b('Middlemarch', 'George Eliot')], hate: [], about: 'Ich organisiere die Wochenenden und lese dabei meistens zu wenig.',
    birthday: { d: 3, m: 9 }, role: 'admin', status: 'active',
  },
  {
    id: 'm01', name: 'Clara Weber', age: 38, city: 'Hamburg', photo: photo(65), email: 'clara.weber@posteo.de',
    joined: '2025-08-10', code: 'MEER25', weekends: ['w2', 'w7'], genres: ['Literarische Fiktion', 'Klassiker'],
    top: [b('Middlemarch', 'George Eliot'), b('Die Wand', 'Marlen Haushofer')], hate: [b('Ulysses', 'James Joyce')],
    about: 'Lese am liebsten an der Elbe, mit Tee und ohne Handy.', birthday: { d: 14, m: 5 }, role: 'member', status: 'active',
  },
  {
    id: 'm02', name: 'Johanna Krüger', age: 33, city: 'Berlin', photo: photo(68), email: 'johanna.k@gmx.de',
    joined: '2026-03-30', code: 'VOLUMNE16', weekends: ['w5', 'w6'], genres: ['Romance', 'Young Adult'],
    top: [b('Stolz und Vorurteil', 'Jane Austen'), b('Normale Menschen', 'Sally Rooney')], hate: [b('Der Alchimist', 'Paulo Coelho')],
    about: 'Buchhändlerin in Kreuzberg. Ich empfehle zu viel und bereue nichts.', birthday: { d: 2, m: 5 }, role: 'member', status: 'active',
  },
  {
    id: 'm03', name: 'Mira Hoffmann', age: 40, city: 'Berlin', email: 'mira.hoffmann@web.de',
    joined: '2026-03-31', code: 'VOLUMNE16', weekends: ['w5'], genres: ['Krimi & Thriller'],
    top: [b('Der Schatten des Windes', 'Carlos Ruiz Zafón')], hate: [], about: null, birthday: null, role: 'member', status: 'active',
  },
  {
    id: 'm04', name: 'Lena Schmidt', age: 46, city: 'München', photo: photo(52), email: 'lena.schmidt@t-online.de',
    joined: '2025-12-21', code: 'WINTER25', weekends: ['w4', 'w8'], genres: ['Historischer Roman', 'Biografie & Memoir'],
    top: [b('Die Säulen der Erde', 'Ken Follett'), b('Becoming', 'Michelle Obama')], hate: [b('Shades of Grey', 'E. L. James')],
    about: 'Bergwandern, Hörbücher und abends ein dickes Buch.', birthday: { d: 30, m: 5 }, role: 'member', status: 'active',
  },
  {
    id: 'm05', name: 'Sophie Wagner', age: 30, city: 'Köln', email: 'sophie.zeichnet@gmail.com',
    joined: '2025-11-18', code: 'AUSTEN25', weekends: ['w3'], genres: ['Fantasy & Science-Fiction', 'Graphic Novels'],
    top: [b('Der Herr der Ringe', 'J. R. R. Tolkien'), b('Die unendliche Geschichte', 'Michael Ende')], hate: [],
    about: 'Ich zeichne, was ich lese.', birthday: { d: 21, m: 11 }, role: 'member', status: 'active',
  },
  {
    id: 'm06', name: 'Anna Becker', age: 42, city: 'Freiburg im Breisgau', photo: photo(33), email: 'anna.becker@posteo.de',
    joined: '2025-11-13', code: 'AUSTEN25', weekends: ['w3', 'w6'], genres: ['Lyrik', 'Klassiker'],
    top: [b('Effi Briest', 'Theodor Fontane')], hate: [b('Moby Dick', 'Herman Melville')],
    about: 'Lyrik zum Frühstück, Romane zum Abendessen.', birthday: { d: 8, m: 6 }, role: 'member', status: 'active',
  },
  {
    id: 'm07', name: 'Katharina Fischer', age: 36, city: 'Dresden', photo: photo(79), email: 'k.fischer@mailbox.org',
    joined: '2026-03-29', code: 'VOLUMNE16', weekends: ['w5'], genres: ['Sachbuch', 'Literarische Fiktion'],
    top: [b('Unterleuten', 'Juli Zeh'), b('Eine kurze Geschichte der Menschheit', 'Yuval Noah Harari')], hate: [],
    about: 'Ärztin, Leserin, Gärtnerin. Meistens in dieser Reihenfolge.', birthday: { d: 19, m: 5 }, role: 'member', status: 'active',
  },
  {
    id: 'm08', name: 'Marie Schulz', age: 38, city: 'Münster', email: 'marie.schulz@web.de',
    joined: '2025-08-04', code: 'MEER25', weekends: ['w2'], genres: ['Krimi & Thriller', 'Romance'],
    top: [b('Gone Girl', 'Gillian Flynn')], hate: [b('Faust', 'Johann Wolfgang von Goethe')],
    about: 'Fahrrad, Krimi, Kaffee.', birthday: { d: 23, m: 5 }, role: 'member', status: 'active',
  },
  {
    id: 'm09', name: 'Paula Neumann', age: 28, city: 'Bremen', photo: photo(26), email: 'paula.neumann@uni-bremen.de',
    joined: '2026-05-11', code: 'RETREAT26', weekends: ['w7'], genres: ['Young Adult', 'Fantasy & Science-Fiction'],
    top: [b('Das Lied der Krähen', 'Leigh Bardugo'), b('Momo', 'Michael Ende')], hate: [],
    about: 'Ich studiere Germanistik und lese trotzdem gern.', birthday: { d: 16, m: 5 }, role: 'member', status: 'active',
  },
  {
    id: 'm10', name: 'Helena Richter', age: 64, city: 'Heidelberg', photo: photo(90), email: 'helena.richter@t-online.de',
    joined: '2025-05-18', code: 'BODENSEE25', weekends: ['w1', 'w3'], genres: ['Klassiker', 'Biografie & Memoir'],
    top: [b('Anna Karenina', 'Leo Tolstoi'), b('Meine geniale Freundin', 'Elena Ferrante')], hate: [b('Der Fänger im Roggen', 'J. D. Salinger')],
    about: 'Lehrerin im Ruhestand. Endlich Zeit für die langen Bücher.', birthday: { d: 11, m: 1 }, role: 'admin', status: 'active',
  },
  {
    id: 'm11', name: 'Greta Hansen', age: 32, city: 'Kiel', photo: photo(17), email: 'greta.hansen@gmail.com',
    joined: '2025-08-06', code: 'MEER25', weekends: ['w2', 'w7'], genres: ['Literarische Fiktion'],
    top: [b('Mittagsstunde', 'Dörte Hansen')], hate: [], about: 'Segeln im Sommer, lesen im Winter.',
    birthday: { d: 17, m: 5 }, role: 'member', status: 'active',
  },
  {
    id: 'm12', name: 'Ida Lehmann', age: 44, city: 'Nürnberg', email: 'ida.lehmann@gmx.net',
    joined: '2026-05-12', code: 'RETREAT26', weekends: ['w8'], genres: ['Historischer Roman', 'Lyrik'],
    top: [b('Der Name der Rose', 'Umberto Eco')], hate: [b('Der Process', 'Franz Kafka')], about: null,
    birthday: { d: 28, m: 5 }, role: 'member', status: 'incomplete', missing: 'Lieblingsbuch',
  },
  {
    id: 'm13', name: 'Theresa Brandt', age: 35, city: 'Leipzig', photo: photo(57), email: 'theresa.brandt@posteo.de',
    joined: '2026-03-30', code: 'VOLUMNE16', weekends: ['w5', 'w6'], genres: ['Literarische Fiktion', 'Sachbuch'],
    top: [b('Kairos', 'Jenny Erpenbeck'), b('Blutbuch', 'Kim de l’Horizon'), b('Serotonin', 'Michel Houellebecq')], hate: [],
    about: 'Ich lese im Zug zwischen Leipzig und Berlin, und manchmal fahre ich extra eine Station weiter.', birthday: { d: 5, m: 7 }, role: 'member', status: 'active',
  },
  {
    id: 'm14', name: 'Charlotte Maier', age: 52, city: 'Stuttgart', photo: photo(63), email: 'charlotte.maier@web.de',
    joined: '2025-05-17', code: 'BODENSEE25', weekends: ['w1', 'w4', 'w6'], genres: ['Klassiker', 'Historischer Roman'],
    top: [b('Buddenbrooks', 'Thomas Mann'), b('Jane Eyre', 'Charlotte Brontë')], hate: [],
    about: 'Drei Wochenenden, drei neue Freundinnen. Ich komme wieder.', birthday: { d: 12, m: 5 }, role: 'member', status: 'active',
  },
  {
    id: 'm15', name: 'Julia Wolf', age: 29, city: 'Frankfurt am Main', photo: photo(31), email: 'julia.wolf@icloud.com',
    joined: '2026-05-10', code: 'RETREAT26', weekends: [], genres: [], top: [], hate: [], about: null,
    birthday: null, role: 'member', status: 'incomplete', missing: 'Wochenenden, Genres, Lieblingsbuch',
  },
  {
    id: 'm16', name: 'Franziska Schäfer', age: 39, city: 'Mainz', email: 'franzi.schaefer@gmx.de',
    joined: '2025-12-20', code: 'WINTER25', weekends: ['w4'], genres: ['Krimi & Thriller'],
    top: [b('Die Mitternachtsbibliothek', 'Matt Haig')], hate: [], about: 'Krimis im Winter, sonst Gartenbücher.',
    birthday: { d: 2, m: 12 }, role: 'member', status: 'active',
  },
  {
    id: 'm17', name: 'Sarah Koch', age: 34, city: 'Hannover', photo: photo(12), email: 'sarah.koch@posteo.de',
    joined: '2025-11-14', code: 'AUSTEN25', weekends: ['w3', 'w8'], genres: ['Romance', 'Klassiker'],
    top: [b('Überredung', 'Jane Austen'), b('Emma', 'Jane Austen')], hate: [b('Der Steppenwolf', 'Hermann Hesse')],
    about: 'Austen, immer wieder Austen.', birthday: { d: 1, m: 3 }, role: 'member', status: 'active',
  },
  {
    id: 'm18', name: 'Laura Zimmermann', age: 27, city: 'Bonn', photo: photo(8), email: 'laura.zi@gmail.com',
    joined: '2026-03-28', code: 'VOLUMNE16', weekends: ['w5'], genres: ['Young Adult', 'Romance'],
    top: [b('Das Licht der letzten Tage', 'Emily St. John Mandel')], hate: [], about: 'Neu hier und schon zu viele Bücher auf dem Nachttisch.',
    birthday: { d: 24, m: 8 }, role: 'member', status: 'active',
  },
  {
    id: 'm19', name: 'Eva Hartmann', age: 48, city: 'Augsburg', email: 'eva.hartmann@t-online.de',
    joined: '2025-12-15', code: 'WINTER25', weekends: ['w4'], genres: ['Lyrik'], top: [b('Gedichte', 'Mascha Kaléko')], hate: [],
    about: null, birthday: { d: 9, m: 10 }, role: 'member', status: 'active',
  },
  {
    id: 'm20', name: 'Miriam Krause', age: 37, city: 'Rostock', photo: photo(47), email: 'miriam.krause@mailbox.org',
    joined: '2025-08-05', code: 'MEER25', weekends: ['w2'], genres: ['Literarische Fiktion'], top: [b('Der Hals der Giraffe', 'Judith Schalansky')], hate: [],
    about: 'Wohne am Wasser und lese am Wasser.', birthday: { d: 27, m: 2 }, role: 'member', status: 'active',
  },
  {
    id: 'm21', name: 'Nora Kaiser', age: 31, city: 'Karlsruhe', photo: photo(21), email: 'nora.kaiser@web.de',
    joined: '2026-05-13', code: 'STILLE26', weekends: ['w6'], genres: ['Fantasy & Science-Fiction'], top: [], hate: [], about: null,
    birthday: { d: 4, m: 4 }, role: 'member', status: 'incomplete', missing: 'Lieblingsbuch',
  },
  {
    id: 'm22', name: 'Bianca Lorenz', age: 45, city: 'Düsseldorf', photo: photo(88), email: 'b.lorenz.books@gmail.com',
    joined: '2026-03-29', code: 'VOLUMNE16', weekends: ['w5'], genres: ['Sachbuch'], top: [b('Atomic Habits', 'James Clear')], hate: [],
    about: 'Coach für Lesegewohnheiten. Schreib mir gern.', birthday: { d: 19, m: 9 }, role: 'member', status: 'active',
  },
  {
    id: 'm23', name: 'Tanja Vogel', age: 43, city: 'Kassel', photo: photo(74), email: 'tanja.vogel@gmx.de',
    joined: '2025-11-15', code: 'AUSTEN25', weekends: ['w3'], genres: ['Krimi & Thriller'], top: [b('Verbrechen', 'Ferdinand von Schirach')], hate: [],
    about: 'Hörbücher beim Laufen.', birthday: { d: 6, m: 1 }, role: 'member', status: 'active',
  },
  {
    id: 'm24', name: 'Sandra Klein', age: 50, city: 'Wiesbaden', email: 'sandra.klein77@gmail.com',
    joined: '2025-12-16', code: 'WINTER25', weekends: ['w4'], genres: ['Sachbuch'], top: [b('Die Kunst des klaren Denkens', 'Rolf Dobelli')], hate: [],
    about: 'Netzwerkerin.', birthday: { d: 13, m: 8 }, role: 'member', status: 'banned',
    banned: { at: '2026-04-03', by: 'Nina', reason: 'Spam oder Werbung' },
  },
  {
    id: 'm25', name: 'Hannah Schwarz', age: 26, city: 'Würzburg', photo: photo(5), email: 'hannah.schwarz@uni-wuerzburg.de',
    joined: '2025-11-16', code: 'AUSTEN25', weekends: ['w3', 'w6'], genres: ['Klassiker', 'Lyrik'],
    top: [b('Jahrestage', 'Uwe Johnson'), b('Malina', 'Ingeborg Bachmann')], hate: [], about: 'Promoviere über Bachmann und lese abends Krimis zur Erholung.',
    birthday: { d: 26, m: 5 }, role: 'member', status: 'active',
  },
]

export const memberById = (id: string) => MEMBERS.find((m) => m.id === id)!
export const firstName = (name: string) => name.split(' ')[0] ?? name

export const ACTIVE = MEMBERS.filter((m) => m.status !== 'banned')
export const ORGA = MEMBERS.filter((m) => m.role === 'admin')
export const INCOMPLETE = MEMBERS.filter((m) => m.status === 'incomplete')
export const BANNED = MEMBERS.filter((m) => m.status === 'banned')

const dayMs = 86_400_000
const daysAgo = (iso: string) => Math.round((TODAY.getTime() - new Date(iso).getTime()) / dayMs)
export const NEW_THIS_WEEK = MEMBERS.filter((m) => daysAgo(m.joined) <= 6 && daysAgo(m.joined) >= 0)

export const attendees = (weekendId: string) => MEMBERS.filter((m) => m.weekends.includes(weekendId) && m.status !== 'banned')

// ----------------------------------------------------------------- birthdays

const thisYear = TODAY.getFullYear()
const birthdayDate = (m: Member) => new Date(thisYear, m.birthday!.m - 1, m.birthday!.d)
const withBirthday = ACTIVE.filter((m) => m.birthday)

export const BIRTHDAY_TODAY = withBirthday.filter((m) => birthdayDate(m).getTime() === TODAY.getTime())
/** The next six days, today excluded. */
export const BIRTHDAY_WEEK = withBirthday
  .filter((m) => {
    const diff = (birthdayDate(m).getTime() - TODAY.getTime()) / dayMs
    return diff >= 1 && diff <= 6
  })
  .sort((a, b) => birthdayDate(a).getTime() - birthdayDate(b).getTime())
/** Later this month (after this week), and earlier this month (already past). */
export const BIRTHDAY_MONTH_LATER = withBirthday
  .filter((m) => m.birthday!.m === TODAY.getMonth() + 1 && (birthdayDate(m).getTime() - TODAY.getTime()) / dayMs > 6)
  .sort((a, b) => a.birthday!.d - b.birthday!.d)
export const BIRTHDAY_MONTH_PAST = withBirthday
  .filter((m) => m.birthday!.m === TODAY.getMonth() + 1 && birthdayDate(m) < TODAY)
  .sort((a, b) => a.birthday!.d - b.birthday!.d)
export const BIRTHDAY_MONTH = withBirthday
  .filter((m) => m.birthday!.m === TODAY.getMonth() + 1)
  .sort((a, b) => a.birthday!.d - b.birthday!.d)
export const NO_BIRTHDAY = ACTIVE.filter((m) => !m.birthday)
export const BIRTHDAY_NEXT_MONTH = withBirthday.filter((m) => m.birthday!.m === TODAY.getMonth() + 2)

export const birthdayIn = (m: Member) => Math.round((birthdayDate(m).getTime() - TODAY.getTime()) / dayMs)

// ------------------------------------------------------------------- formats

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']
export const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
const MONTHS_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.']

export const fmtDay = (d: number, m: number) => `${d}. ${MONTHS[m - 1]}`
export const fmtBirthday = (m: Member) => (m.birthday ? fmtDay(m.birthday.d, m.birthday.m) : 'Nicht angegeben')
export function fmtDate(iso: string, opts: { year?: boolean; short?: boolean } = {}) {
  const d = new Date(iso)
  const month = opts.short ? MONTHS_SHORT[d.getMonth()] : MONTHS[d.getMonth()]
  return `${d.getDate()}. ${month}${opts.year === false ? '' : ` ${d.getFullYear()}`}`
}
export const weekdayOf = (m: Member) => WEEKDAYS[birthdayDate(m).getDay()]
export function fmtRange(w: Weekend) {
  const a = new Date(w.starts)
  const z = new Date(w.ends)
  if (a.getMonth() === z.getMonth()) return `${a.getDate()}.–${z.getDate()}. ${MONTHS[z.getMonth()]} ${z.getFullYear()}`
  return `${a.getDate()}. ${MONTHS_SHORT[a.getMonth()]} – ${z.getDate()}. ${MONTHS_SHORT[z.getMonth()]} ${z.getFullYear()}`
}
export const fmtNumDate = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`
}
export function relJoined(iso: string) {
  const n = daysAgo(iso)
  if (n === 0) return 'heute'
  if (n === 1) return 'gestern'
  if (n < 7) return `vor ${n} Tagen`
  return `seit ${fmtDate(iso, { short: true })}`
}
export const daysUntil = (iso: string) => Math.round((new Date(iso).getTime() - TODAY.getTime()) / dayMs)

// --------------------------------------------------------------- invite codes

export type InviteCode = {
  code: string
  label: string
  maxUses: number
  uses: number
  expires: string | null
  weekendId: string | null
  createdBy: string
  createdAt: string
  revoked?: string
}

export const CODES: InviteCode[] = [
  { code: 'STILLE26', label: 'Die Stille des Waldes', maxUses: 20, uses: 1, expires: '2026-06-30', weekendId: 'w6', createdBy: 'Nina', createdAt: '2026-05-04' },
  { code: 'RETREAT26', label: 'Persönlich weitergegeben', maxUses: 30, uses: 9, expires: null, weekendId: null, createdBy: 'Nina', createdAt: '2026-01-08' },
  { code: 'KUESTE26', label: 'Atem der Küste', maxUses: 20, uses: 0, expires: '2026-09-30', weekendId: 'w7', createdBy: 'Helena', createdAt: '2026-05-09' },
  { code: 'VOLUMNE16', label: 'Volumne 16', maxUses: 16, uses: 16, expires: '2026-04-30', weekendId: 'w5', createdBy: 'Nina', createdAt: '2026-03-20' },
  { code: 'WINTER25', label: 'Wintermärchen im Allgäu', maxUses: 18, uses: 11, expires: '2026-01-31', weekendId: 'w4', createdBy: 'Nina', createdAt: '2025-12-01' },
  { code: 'AUSTEN25', label: 'Ein Austen-Herbst', maxUses: 15, uses: 12, expires: null, weekendId: 'w3', createdBy: 'Nina', createdAt: '2025-11-01', revoked: '2026-02-14' },
  { code: 'MEER25', label: 'Meeresrauschen', maxUses: 12, uses: 5, expires: '2025-09-30', weekendId: 'w2', createdBy: 'Nina', createdAt: '2025-07-20' },
  { code: 'BODENSEE25', label: 'Stille Wasser am Bodensee', maxUses: 3, uses: 3, expires: null, weekendId: 'w1', createdBy: 'Nina', createdAt: '2025-05-10' },
]

export function codeState(c: InviteCode): 'active' | 'full' | 'expired' | 'revoked' {
  if (c.revoked) return 'revoked'
  if (c.uses >= c.maxUses) return 'full'
  if (c.expires && new Date(c.expires) < TODAY) return 'expired'
  return 'active'
}
export const codeStateLabel = { active: 'Aktiv', full: 'Aufgebraucht', expired: 'Abgelaufen', revoked: 'Widerrufen' } as const
export const ACTIVE_CODES = CODES.filter((c) => codeState(c) === 'active')
export const INACTIVE_CODES = CODES.filter((c) => codeState(c) !== 'active')
export const codeByKey = (code: string) => CODES.find((c) => c.code === code)!
export const joinedWith = (code: string) => MEMBERS.filter((m) => m.code === code)

// ------------------------------------------------------------------- reports

export type Report = {
  id: string
  reporterId: string | null
  reportedId: string
  reason: string
  note: string | null
  at: string // ISO with time
  fromChat: boolean
  resolved?: { by: string; at: string; action: 'gesperrt' | 'erledigt' }
}

export const REASONS = {
  belaestigung: 'Belästigung',
  spam: 'Spam oder Werbung',
  unangemessen: 'Unangemessene Inhalte',
  fake: 'Falsches Profil',
  sonstiges: 'Etwas anderes',
} as const

export const REPORTS: Report[] = [
  {
    id: 'r1', reporterId: 'm02', reportedId: 'm23', reason: REASONS.belaestigung, fromChat: true, at: '2026-05-14T08:12',
    note: 'Sie schreibt mir seit einer Woche jeden Abend, obwohl ich gesagt habe, dass ich gerade keine Zeit habe. Gestern kamen elf Nachrichten hintereinander.',
  },
  {
    id: 'r2', reporterId: 'm11', reportedId: 'm22', reason: REASONS.spam, fromChat: true, at: '2026-05-13T19:40',
    note: 'Hat mir nach dem ersten Hallo einen Link zu ihrem Lese-Coaching geschickt, mit Preisliste.',
  },
  {
    id: 'r3', reporterId: 'm07', reportedId: 'm22', reason: REASONS.spam, fromChat: false, at: '2026-05-12T11:05', note: null,
  },
  {
    id: 'r4', reporterId: 'm14', reportedId: 'm24', reason: REASONS.spam, fromChat: true, at: '2026-04-02T21:15',
    note: 'Wirbt für ein Netzwerk-Marketing mit Büchern.', resolved: { by: 'Nina', at: '2026-04-03T09:30', action: 'gesperrt' },
  },
  {
    id: 'r5', reporterId: null, reportedId: 'm16', reason: REASONS.sonstiges, fromChat: false, at: '2026-02-20T14:00',
    note: 'Ich glaube, das Profilbild ist nicht von ihr.', resolved: { by: 'Helena', at: '2026-02-21T10:15', action: 'erledigt' },
  },
]

export const OPEN_REPORTS = REPORTS.filter((r) => !r.resolved)
export const RESOLVED_REPORTS = REPORTS.filter((r) => r.resolved)
export const reportById = (id: string) => REPORTS.find((r) => r.id === id)!

export function fmtWhen(iso: string) {
  const d = new Date(iso)
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const n = Math.round((TODAY.getTime() - day.getTime()) / dayMs)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (n === 0) return `heute, ${time}`
  if (n === 1) return `gestern, ${time}`
  if (n < 7) return `${WEEKDAYS[d.getDay()]}, ${time}`
  return `${fmtDate(iso, { short: true })}, ${time}`
}

// --------------------------------------------------------------------- log

export type LogEntry = { at: string; who: string; what: string; icon: 'ban' | 'ticket' | 'crown' | 'calendar' | 'flag' | 'check' }

export const LOG: LogEntry[] = [
  { at: '2026-05-13T20:02', who: 'Helena', what: 'hat „Atem der Küste“ bearbeitet', icon: 'calendar' },
  { at: '2026-05-09T10:14', who: 'Helena', what: 'hat den Code KUESTE26 erstellt', icon: 'ticket' },
  { at: '2026-05-04T18:30', who: 'Nina', what: 'hat den Code STILLE26 erstellt', icon: 'ticket' },
  { at: '2026-04-18T09:02', who: 'Nina', what: 'hat Helena Richter zur Orga gemacht', icon: 'crown' },
  { at: '2026-04-03T09:30', who: 'Nina', what: 'hat Sandra Klein gesperrt', icon: 'ban' },
  { at: '2026-03-02T16:45', who: 'Nina', what: 'hat „Abgesagt — Nordsee 2026“ ausgeblendet', icon: 'calendar' },
  { at: '2026-02-21T10:15', who: 'Helena', what: 'hat eine Meldung als erledigt markiert', icon: 'check' },
  { at: '2026-02-14T12:00', who: 'Nina', what: 'hat den Code AUSTEN25 widerrufen', icon: 'ticket' },
]
