/** Mock content for the dev-only design playground. Nothing here talks to Supabase. */

export interface Member {
  id: string
  name: string
  short: string
  age: number
  city: string
  photo?: string
  /** 1–6, the avatar fallback fills of docs/DESIGN.md §2. */
  fallback: number
  genre: string
  about: string
  weekends: string[]
  top3: { title: string; author: string }[]
  nope: string
}

/** Portrait photos are fine in a dev-only prototype; the real app uses member uploads. */
const portrait = (n: number) => `https://randomuser.me/api/portraits/women/${n}.jpg`

export const weekends = [
  'Stille Wasser am Bodensee',
  'Meeresrauschen und Marguerite Duras',
  'Ein Austen-Herbst im Schwarzwald',
  'Wintermärchen im Allgäu',
  'Die Stille des Waldes',
  'Atem der Küste',
  'Grünes Herz der Alpen',
]

export const members: Member[] = [
  {
    id: 'clara',
    name: 'Clara Behrens',
    short: 'Clara',
    age: 34,
    city: 'Leipzig',
    photo: portrait(44),
    fallback: 1,
    genre: 'Literarische Fiktion',
    about: 'Immer auf der Suche nach Büchern, die mich wochenlang nicht loslassen. Kaffee schwarz, Seiten eselsohrig.',
    weekends: ['Stille Wasser am Bodensee', 'Die Stille des Waldes'],
    top3: [
      { title: 'Das achte Leben', author: 'Nino Haratischwili' },
      { title: 'Ein wenig Leben', author: 'Hanya Yanagihara' },
      { title: 'Die Mittagsfrau', author: 'Julia Franck' },
    ],
    nope: 'Thriller mit Serienmördern, Ratgeber über Produktivität',
  },
  {
    id: 'mia',
    name: 'Mia Hartmann',
    short: 'Mia',
    age: 29,
    city: 'Hamburg',
    photo: portrait(68),
    fallback: 2,
    genre: 'Memoir',
    about: 'Lese am liebsten in der Bahn und am Wasser. Schreibe seit zehn Jahren Tagebuch, ohne Pause.',
    weekends: ['Atem der Küste', 'Meeresrauschen und Marguerite Duras'],
    top3: [
      { title: 'Eine Frau', author: 'Annie Ernaux' },
      { title: 'Vom Aufstehen', author: 'Helga Schubert' },
      { title: 'Nachts ist es leise in Teheran', author: 'Shida Bazyar' },
    ],
    nope: 'Fantasy mit Karten vorne drin',
  },
  {
    id: 'jule',
    name: 'Jule Petersen',
    short: 'Jule',
    age: 41,
    city: 'Köln',
    photo: portrait(12),
    fallback: 3,
    genre: 'Historischer Roman',
    about: 'Buchhändlerin, deshalb lese ich beruflich zu viel und privat trotzdem weiter.',
    weekends: ['Ein Austen-Herbst im Schwarzwald'],
    top3: [
      { title: 'Der Gesang der Flusskrebse', author: 'Delia Owens' },
      { title: 'Blaue Frau', author: 'Antje Rávik Strubel' },
      { title: 'Die Wand', author: 'Marlen Haushofer' },
    ],
    nope: 'Alles mit Vampiren',
  },
  {
    id: 'annika',
    name: 'Annika Roth',
    short: 'Annika',
    age: 36,
    city: 'München',
    fallback: 4,
    genre: 'Natur & Umwelt',
    about: 'Wandern, lesen, wieder wandern. Am liebsten Bücher, in denen Landschaft eine Figur ist.',
    weekends: ['Grünes Herz der Alpen', 'Wintermärchen im Allgäu'],
    top3: [
      { title: 'Verlorene Arten', author: 'Katherine Rundell' },
      { title: 'Der Hochsitz', author: 'Mariana Leky' },
      { title: 'Wintertagebuch', author: 'Paul Auster' },
    ],
    nope: 'Bücher über Börsen',
  },
  {
    id: 'sophie',
    name: 'Sophie Lenz',
    short: 'Sophie',
    age: 31,
    city: 'Berlin',
    photo: portrait(21),
    fallback: 5,
    genre: 'Magischer Realismus',
    about: 'Ich lese drei Bücher gleichzeitig und beende zwei davon. Immer.',
    weekends: ['Die Stille des Waldes'],
    top3: [
      { title: 'Der Schatten des Windes', author: 'Carlos Ruiz Zafón' },
      { title: 'Was man von hier aus sehen kann', author: 'Mariana Leky' },
      { title: 'Die Gespenster von Demmin', author: 'Verena Keßler' },
    ],
    nope: 'Dystopien, ich habe genug davon',
  },
  {
    id: 'henrike',
    name: 'Henrike Voß',
    short: 'Henrike',
    age: 47,
    city: 'Bremen',
    fallback: 6,
    genre: 'Lyrik',
    about: 'Gedichte zum Frühstück, Romane zum Abend. Ich lese laut, wenn niemand zuhört.',
    weekends: ['Meeresrauschen und Marguerite Duras'],
    top3: [
      { title: 'Variationen über das Thema Zeit', author: 'Marion Poschmann' },
      { title: 'Der Liebhaber', author: 'Marguerite Duras' },
      { title: 'Nachtleuchten', author: 'Hanna Sukare' },
    ],
    nope: 'Bücher, die mir sagen, wie ich zu leben habe',
  },
  {
    id: 'elena',
    name: 'Elena Wagner',
    short: 'Elena',
    age: 38,
    city: 'Dresden',
    photo: portrait(33),
    fallback: 2,
    genre: 'Literarische Fiktion',
    about: 'Nach dem Wochenende am Bodensee lese ich endlich wieder ohne schlechtes Gewissen.',
    weekends: ['Stille Wasser am Bodensee', 'Ein Austen-Herbst im Schwarzwald'],
    top3: [
      { title: 'Die Mitte der Welt', author: 'Andreas Steinhöfel' },
      { title: 'Marianengraben', author: 'Jasmin Schreiber' },
      { title: 'Herkunft', author: 'Saša Stanišić' },
    ],
    nope: 'Erfolgsbiografien',
  },
  {
    id: 'theresa',
    name: 'Theresa Bauer',
    short: 'Theresa',
    age: 27,
    city: 'Freiburg',
    photo: portrait(57),
    fallback: 3,
    genre: 'Krimi',
    about: 'Studiere Literatur und lese trotzdem noch gern. Sonntags immer im Lesekreis.',
    weekends: ['Die Stille des Waldes', 'Grünes Herz der Alpen'],
    top3: [
      { title: 'Der Fall Collini', author: 'Ferdinand von Schirach' },
      { title: 'Mein Jahr der Ruhe und Entspannung', author: 'Ottessa Moshfegh' },
      { title: 'Sommerhaus, später', author: 'Judith Hermann' },
    ],
    nope: 'Bücher mit Serienmördern',
  },
]

export const byId = (id: string): Member => members.find((m) => m.id === id) ?? members[0]!

/** The signed-in member of the prototype. */
export const me: Member = {
  id: 'me',
  name: 'Fabienne Krause',
  short: 'Fabienne',
  age: 33,
  city: 'Frankfurt',
  photo: portrait(90),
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

export const genres = [
  'Literarische Fiktion',
  'Historischer Roman',
  'Memoir',
  'Magischer Realismus',
  'Lyrik',
  'Natur & Umwelt',
  'Krimi',
  'Sachbuch',
]

export interface Request {
  memberId: string
  note: string
}

export const requests: Request[] = [
  {
    memberId: 'clara',
    note: 'Wir haben beide Das achte Leben in den Top 3. Ich würde dich gern kennenlernen.',
  },
  {
    memberId: 'elena',
    note: 'Wir waren zusammen am Bodensee — erinnerst du dich an den Abend am Steg?',
  },
]

export interface Thread {
  memberId: string
  preview: string
  time: string
  unread: boolean
}

export const threads: Thread[] = [
  { memberId: 'mia', preview: 'Das klingt wunderbar, bis morgen dann.', time: '10:42', unread: true },
  { memberId: 'jule', preview: 'Du: Ich bringe den Wein mit, versprochen.', time: 'Gestern', unread: false },
  { memberId: 'sophie', preview: 'Hast du das letzte Kapitel schon gelesen?', time: 'Mo', unread: false },
  { memberId: 'theresa', preview: 'Danke für die schöne Empfehlung.', time: '17.10.', unread: false },
  { memberId: 'henrike', preview: 'Du: Nächste Woche passt mir besser.', time: '14.10.', unread: false },
]

export type Bubble =
  | { kind: 'day'; text: string }
  | { kind: 'msg'; mine: boolean; text: string; time: string }
  | { kind: 'phone'; mine: boolean; number: string; time: string }

export const chat: Bubble[] = [
  { kind: 'day', text: 'Gestern' },
  {
    kind: 'msg',
    mine: false,
    text: 'Hast du das Buch für den Lesekreis schon besorgt? Ich überlege, ob ich das eBook nehme.',
    time: '14:03',
  },
  {
    kind: 'msg',
    mine: true,
    text: 'Nein, ich hab es mir bestellt. Ich mag einfach das Gefühl von echtem Papier in den Händen.',
    time: '14:35',
  },
  { kind: 'phone', mine: false, number: '+49 151 2345 6789', time: '14:36' },
  { kind: 'day', text: 'Heute' },
  { kind: 'msg', mine: false, text: 'Ich rufe dich morgen nach der Arbeit an, so gegen sechs.', time: '09:12' },
  { kind: 'msg', mine: true, text: 'Perfekt, ich bin da.', time: '09:20' },
  { kind: 'msg', mine: false, text: 'Das klingt wunderbar, bis morgen dann.', time: '10:42' },
]

/**
 * Faux map: positions are percentages inside the map canvas. Each marker
 * carries its own place label, so a label can never collide with its pin; the
 * coordinates are spaced so pins do not collide with each other either.
 */
export const mapPins = [
  { memberId: 'mia', x: 42, y: 18 },
  { memberId: 'henrike', x: 20, y: 26 },
  { memberId: 'sophie', x: 79, y: 28 },
  { memberId: 'clara', x: 66, y: 43 },
  { memberId: 'elena', x: 84, y: 47 },
  { memberId: 'jule', x: 16, y: 55 },
  { memberId: 'annika', x: 62, y: 76 },
  { memberId: 'theresa', x: 24, y: 79 },
]

/** Places without a member, for map texture only. */
export const mapPlaces = [
  { name: 'Hannover', x: 33, y: 32 },
  { name: 'Dortmund', x: 13, y: 43 },
  { name: 'Nürnberg', x: 53, y: 64 },
]
