// Fictional members for the matching experiments (docs/matching/). Nothing here is real:
// the names are invented, the tastes are drawn from reading "personas" so the overlaps look
// like a real book-club community would (popular titles shared across groups, niche ones
// rare), and profile completeness varies the way it does in the app (the "Mehr über dich"
// step is optional, so a third leave it empty). The weekends are the public catalogue
// titles from supabase/seed.sql. Deterministic: the same seed gives the same 50 members.
//
//   node docs/matching/fake-members.mjs            → writes fake-members.json next to it

import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// ------------------------------------------------------------------ rng

export function rng(seed) {
  let s = seed >>> 0
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const pick = (list) => list[Math.floor(next() * list.length)]
  const chance = (p) => next() < p
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1))
  // Weighted draw without replacement: items are [value, weight].
  const draw = (items, n) => {
    const pool = items.slice()
    const out = []
    while (out.length < n && pool.length) {
      const total = pool.reduce((sum, [, w]) => sum + w, 0)
      let r = next() * total
      let i = 0
      for (; i < pool.length - 1; i++) {
        r -= pool[i][1]
        if (r <= 0) break
      }
      out.push(pool[i][0])
      pool.splice(i, 1)
    }
    return out
  }
  return { next, pick, chance, int, draw }
}

// ------------------------------------------------------------------ the world

export const WEEKENDS = [
  { title: 'Stille Wasser am Bodensee', region: 'sued', startsOn: '2025-05-11' },
  { title: 'Meeresrauschen und Marguerite Duras', region: 'nord', startsOn: '2025-08-03' },
  { title: 'Ein Austen-Herbst im Schwarzwald', region: 'sued', startsOn: '2025-11-12' },
  { title: 'Wintermärchen im Allgäu', region: 'sued', startsOn: '2025-12-14' },
  { title: 'Volumne 16', region: 'mitte', startsOn: '2026-03-27' },
  { title: 'Die Stille des Waldes', region: 'sued', startsOn: '2026-06-14' },
  { title: 'Atem der Küste', region: 'nord', startsOn: '2026-09-04' },
  { title: 'Grünes Herz der Alpen', region: 'sued', startsOn: '2026-10-20' },
]

// [name, lat, lng, region, weight]: the bigger the city, the more members.
const CITIES = [
  ['Hamburg', 53.5511, 9.9937, 'nord', 5], ['Berlin', 52.52, 13.405, 'nord', 6], ['München', 48.1351, 11.582, 'sued', 5],
  ['Köln', 50.9375, 6.9603, 'mitte', 4], ['Frankfurt am Main', 50.1109, 8.6821, 'mitte', 3], ['Leipzig', 51.3397, 12.3731, 'mitte', 3],
  ['Dresden', 51.0504, 13.7373, 'mitte', 2], ['Kassel', 51.3127, 9.4797, 'mitte', 2], ['Freiburg im Breisgau', 47.999, 7.8421, 'sued', 3],
  ['Stuttgart', 48.7758, 9.1829, 'sued', 3], ['Heidelberg', 49.3988, 8.6724, 'sued', 2], ['Münster', 51.9607, 7.6261, 'mitte', 2],
  ['Bremen', 53.0793, 8.8017, 'nord', 2], ['Hannover', 52.3759, 9.732, 'nord', 2], ['Nürnberg', 49.4521, 11.0767, 'sued', 2],
  ['Konstanz', 47.6779, 9.1732, 'sued', 1], ['Kiel', 54.3233, 10.1228, 'nord', 1], ['Lübeck', 53.8655, 10.6866, 'nord', 1],
  ['Rostock', 54.0924, 12.0991, 'nord', 1], ['Göttingen', 51.5413, 9.9158, 'mitte', 1], ['Mainz', 49.9929, 8.2473, 'mitte', 1],
  ['Würzburg', 49.7913, 9.9534, 'sued', 1], ['Regensburg', 49.0134, 12.1016, 'sued', 1], ['Augsburg', 48.3705, 10.8978, 'sued', 1],
  ['Düsseldorf', 51.2277, 6.7735, 'mitte', 2], ['Bonn', 50.7374, 7.0982, 'mitte', 1], ['Erfurt', 50.9848, 11.0299, 'mitte', 1],
  ['Potsdam', 52.3906, 13.0645, 'nord', 1], ['Karlsruhe', 49.0069, 8.4037, 'sued', 1], ['Marburg', 50.8021, 8.7667, 'mitte', 1],
  ['Tübingen', 48.5216, 9.0576, 'sued', 1], ['Oldenburg', 53.1435, 8.2146, 'nord', 1], ['Bamberg', 49.8988, 10.9028, 'sued', 1],
]

const FIRST = [
  'Anna', 'Lena', 'Miriam', 'Katharina', 'Sophie', 'Julia', 'Hannah', 'Lea', 'Marie', 'Sarah', 'Laura', 'Franziska',
  'Theresa', 'Paula', 'Ida', 'Greta', 'Charlotte', 'Antonia', 'Mona', 'Nele', 'Svenja', 'Insa', 'Judith', 'Carla',
  'Helene', 'Rieke', 'Vera', 'Pia', 'Merle', 'Jana', 'Anke', 'Kerstin', 'Sabine', 'Birte', 'Elif', 'Leonie', 'Maren',
  'Selin', 'Tanja', 'Ulrike', 'Wiebke', 'Zoe', 'Fenja', 'Hanna', 'Alina', 'Dana', 'Esther', 'Frauke', 'Gesa', 'Isabel',
  'Lotta', 'Malin', 'Nora', 'Ronja', 'Silke', 'Tabea',
]
const LAST = [
  'Albers', 'Brandt', 'Claßen', 'Dietrich', 'Ebert', 'Fink', 'Gerdes', 'Hartmann', 'Imhoff', 'Jansen', 'Kessler',
  'Lorenz', 'Martens', 'Neumann', 'Ostermann', 'Petersen', 'Quast', 'Reuter', 'Sauer', 'Thiele', 'Ulrich', 'Vogt',
  'Wendt', 'Zander', 'Brockmann', 'Haas', 'Kaya', 'Lindner', 'Möller', 'Pohl', 'Rademacher', 'Schuster', 'Tietjen',
  'Winter', 'Yilmaz', 'Behrens', 'Conrad', 'Friedrichs', 'Grote', 'Heinemann',
]

// Personas: how likely each genre is, and which shelves the books come from.
const PERSONAS = {
  klassik: {
    weight: 3,
    genres: { klassiker: 8, 'literarische-fiktion': 5, lyrik: 3, 'historischer-roman': 3, 'biografie-memoir': 2 },
    shelves: { klassik: 6, gegenwart: 3, crossover: 2 },
    lang: { de: 6, mixed: 3, en: 1 },
    bio: [
      'Ich lese am liebsten die Großen, die schon hundert Jahre durchgehalten haben.',
      'Austen im Herbst, Fontane im Winter, dazwischen Gedichte.',
      'Ein Sessel, ein dicker Klassiker und niemand, der mich stört.',
    ],
  },
  gegenwart: {
    weight: 4,
    genres: { 'literarische-fiktion': 9, 'biografie-memoir': 3, sachbuch: 2, klassiker: 2, 'historischer-roman': 2 },
    shelves: { gegenwart: 7, crossover: 3, klassik: 1, sachbuch: 1 },
    lang: { de: 5, mixed: 4, en: 1 },
    bio: [
      'Ich lese, was gerade auf der Longlist steht, und streite gern darüber.',
      'Romane über Menschen, die an Küchentischen sitzen und reden. Mehr brauche ich nicht.',
      'Lese abends im Zug und vergesse dabei regelmäßig auszusteigen.',
    ],
  },
  romantasy: {
    weight: 3,
    genres: { 'fantasy-sf': 9, romance: 6, 'young-adult': 5 },
    shelves: { romantasy: 8, crossover: 2 },
    lang: { en: 4, mixed: 5, de: 2 },
    bio: [
      'Drachen, Feen und ein bisschen Herzschmerz. Gern auf Englisch und gern bis drei Uhr nachts.',
      'Mein SuB ist größer als meine Wohnung, und ich bereue nichts.',
      'Ich annotiere mit Klebezetteln in fünf Farben.',
    ],
  },
  krimi: {
    weight: 3,
    genres: { 'krimi-thriller': 9, 'historischer-roman': 3, sachbuch: 2, 'literarische-fiktion': 2 },
    shelves: { krimi: 8, crossover: 2, sachbuch: 1 },
    lang: { de: 8, mixed: 2 },
    bio: [
      'Ich errate den Mörder spätestens auf Seite hundert. Meistens.',
      'Skandinavische Krimis im Winter, Cosy Crime im Sommer.',
      'Ein guter Thriller und Tee, dann bin ich für niemanden zu sprechen.',
    ],
  },
  herz: {
    weight: 3,
    genres: { romance: 7, 'literarische-fiktion': 4, 'historischer-roman': 4, 'young-adult': 1 },
    shelves: { herz: 7, crossover: 3, gegenwart: 1 },
    lang: { de: 6, mixed: 3, en: 1 },
    bio: [
      'Ich mag Bücher, nach denen man sich besser fühlt als vorher.',
      'Happy End bitte, das Leben ist schon kompliziert genug.',
      'Liebesromane, Familiengeschichten und alles mit einem Café darin.',
    ],
  },
  sachbuch: {
    weight: 2,
    genres: { sachbuch: 9, 'biografie-memoir': 6, 'literarische-fiktion': 3 },
    shelves: { sachbuch: 7, gegenwart: 2, crossover: 2 },
    lang: { de: 5, mixed: 3, en: 2 },
    bio: [
      'Ich will nach jedem Buch etwas mehr über die Welt wissen.',
      'Biografien von Frauen, die niemand kennt und alle kennen sollten.',
      'Sachbücher unterwegs, Romane im Bett.',
    ],
  },
}

// [title, author, popularity]
const SHELVES = {
  crossover: [
    ['Eine Frage der Chemie', 'Bonnie Garmus', 6], ['Der Gesang der Flusskrebse', 'Delia Owens', 5],
    ['Die Mitternachtsbibliothek', 'Matt Haig', 4], ['22 Bahnen', 'Caroline Wahl', 5],
    ['Harry Potter und der Stein der Weisen', 'J. K. Rowling', 4], ['Die sieben Männer der Evelyn Hugo', 'Taylor Jenkins Reid', 4],
    ['Was man von hier aus sehen kann', 'Mariana Leky', 5], ['Der Report der Magd', 'Margaret Atwood', 3],
    ['Kleine Feuer überall', 'Celeste Ng', 2],
  ],
  klassik: [
    ['Stolz und Vorurteil', 'Jane Austen', 7], ['Emma', 'Jane Austen', 3], ['Überredung', 'Jane Austen', 3],
    ['Middlemarch', 'George Eliot', 3], ['Effi Briest', 'Theodor Fontane', 3], ['Buddenbrooks', 'Thomas Mann', 3],
    ['Jane Eyre', 'Charlotte Brontë', 4], ['Sturmhöhe', 'Emily Brontë', 3], ['Anna Karenina', 'Lew Tolstoi', 3],
    ['Mrs Dalloway', 'Virginia Woolf', 3], ['Die Wand', 'Marlen Haushofer', 4], ['Der Liebhaber', 'Marguerite Duras', 3],
    ['Kleine Frauen', 'Louisa May Alcott', 3], ['Das kunstseidene Mädchen', 'Irmgard Keun', 2],
    ['Das lyrische Stenogrammheft', 'Mascha Kaléko', 2], ['Rebecca', 'Daphne du Maurier', 2],
  ],
  gegenwart: [
    ['Altes Land', 'Dörte Hansen', 5], ['Mittagsstunde', 'Dörte Hansen', 3], ['Normale Menschen', 'Sally Rooney', 4],
    ['Ein wenig Leben', 'Hanya Yanagihara', 4], ['Meine geniale Freundin', 'Elena Ferrante', 4], ['Über Menschen', 'Juli Zeh', 4],
    ['Unterleuten', 'Juli Zeh', 2], ['Vom Ende der Einsamkeit', 'Benedict Wells', 4], ['Tyll', 'Daniel Kehlmann', 2],
    ['Die Liebe im Ernstfall', 'Daniela Krien', 3], ['Blaue Frau', 'Antje Rávik Strubel', 2], ['Kairos', 'Jenny Erpenbeck', 2],
    ['Hamnet', 'Maggie O’Farrell', 3], ['Die Hauptstadt', 'Robert Menasse', 1], ['Mein Jahr der Ruhe und Entspannung', 'Ottessa Moshfegh', 2],
    ['Die Erfindung des Lebens', 'Hanns-Josef Ortheil', 1], ['Wovon wir leben', 'Dörte Hansen', 2], ['Das Gewicht der Worte', 'Pascal Mercier', 1],
  ],
  romantasy: [
    ['Fourth Wing', 'Rebecca Yarros', 6], ['Das Reich der sieben Höfe', 'Sarah J. Maas', 6], ['Throne of Glass', 'Sarah J. Maas', 3],
    ['Der Herr der Ringe', 'J. R. R. Tolkien', 3], ['Tintenherz', 'Cornelia Funke', 3], ['Rubinrot', 'Kerstin Gier', 3],
    ['Die Bücherdiebin', 'Markus Zusak', 2], ['Heartstopper', 'Alice Oseman', 3], ['Das unsichtbare Leben der Addie LaRue', 'V. E. Schwab', 4],
    ['Babel', 'R. F. Kuang', 3], ['Six of Crows', 'Leigh Bardugo', 3], ['Der Nachtzirkus', 'Erin Morgenstern', 3],
    ['Die Tribute von Panem', 'Suzanne Collins', 3], ['Iron Flame', 'Rebecca Yarros', 2], ['Legends & Lattes', 'Travis Baldree', 2],
  ],
  krimi: [
    ['Die Therapie', 'Sebastian Fitzek', 4], ['Tiefe Wunden', 'Nele Neuhaus', 3], ['Verblendung', 'Stieg Larsson', 4],
    ['Der Donnerstagsmordclub', 'Richard Osman', 5], ['Tod auf dem Nil', 'Agatha Christie', 4], ['Mord im Orientexpress', 'Agatha Christie', 3],
    ['Gone Girl', 'Gillian Flynn', 4], ['Der Totenleser', 'Jessica Fellowes', 1], ['Mörderische Dorfgemeinschaft', 'Rita Falk', 1],
    ['Dampfnudelblues', 'Rita Falk', 2], ['Der Insasse', 'Sebastian Fitzek', 2], ['Das Schweigen der Lämmer', 'Thomas Harris', 2],
    ['Der Schwarm', 'Frank Schätzing', 2], ['Babylon Berlin', 'Volker Kutscher', 3], ['Die stille Patientin', 'Alex Michaelides', 4],
  ],
  herz: [
    ['It Ends with Us', 'Colleen Hoover', 5], ['Book Lovers', 'Emily Henry', 5], ['Beach Read', 'Emily Henry', 3],
    ['Das Café am Rande der Welt', 'John Strelecky', 3], ['Die Nachtigall', 'Kristin Hannah', 4], ['Die Säulen der Erde', 'Ken Follett', 3],
    ['Ein ganzes halbes Jahr', 'Jojo Moyes', 4], ['Die Frau in Gold', 'Anne Stern', 1], ['Das Lavendelzimmer', 'Nina George', 3],
    ['Kaffee und Zigaretten', 'Ferdinand von Schirach', 1], ['Die Mittagsfrau', 'Julia Franck', 2], ['Bridgerton: Der Duke und ich', 'Julia Quinn', 3],
    ['Das Rosie-Projekt', 'Graeme Simsion', 2], ['Love, Rosie', 'Cecelia Ahern', 2],
  ],
  sachbuch: [
    ['Eine kurze Geschichte der Menschheit', 'Yuval Noah Harari', 5], ['Becoming', 'Michelle Obama', 5], ['Unsichtbare Frauen', 'Caroline Criado-Perez', 4],
    ['Im Grunde gut', 'Rutger Bregman', 4], ['Das geheime Leben der Bäume', 'Peter Wohlleben', 3], ['Darm mit Charme', 'Giulia Enders', 2],
    ['Die Wahrheit über Eva', 'Carel van Schaik', 1], ['Mädchen, Frau etc.', 'Bernardine Evaristo', 2], ['Eure Heimat ist unser Albtraum', 'Fatma Aydemir', 1],
    ['Wer wir sind', 'Lena Gorelik', 1], ['Ich bin Malala', 'Malala Yousafzai', 2], ['Untenrum frei', 'Margarete Stokowski', 3],
    ['Atomic Habits', 'James Clear', 2],
  ],
}

// Books people famously could not stand (school reading, hype, doorstoppers).
const HATE = [
  ['Ulysses', 'James Joyce', 4], ['Faust II', 'Johann Wolfgang von Goethe', 3], ['Homo faber', 'Max Frisch', 4],
  ['Der Alchimist', 'Paulo Coelho', 5], ['Shades of Grey', 'E. L. James', 4], ['It Ends with Us', 'Colleen Hoover', 3],
  ['Fourth Wing', 'Rebecca Yarros', 2], ['Moby Dick', 'Herman Melville', 3], ['Der Steppenwolf', 'Hermann Hesse', 2],
  ['Effi Briest', 'Theodor Fontane', 3], ['Der Fänger im Roggen', 'J. D. Salinger', 2], ['Die Therapie', 'Sebastian Fitzek', 1],
  ['Das Café am Rande der Welt', 'John Strelecky', 2], ['Ein wenig Leben', 'Hanya Yanagihara', 1], ['Twilight', 'Stephenie Meyer', 2],
  ['Der Zauberberg', 'Thomas Mann', 2], ['Atomic Habits', 'James Clear', 1], ['Der kleine Prinz', 'Antoine de Saint-Exupéry', 1],
]

// SuB-Leichen: the doorstoppers everyone owns and nobody finishes.
const SUB = [
  ['Krieg und Frieden', 'Lew Tolstoi', 5], ['Der Zauberberg', 'Thomas Mann', 4], ['Ein wenig Leben', 'Hanya Yanagihara', 3],
  ['Middlemarch', 'George Eliot', 2], ['Anna Karenina', 'Lew Tolstoi', 3], ['Der Mann ohne Eigenschaften', 'Robert Musil', 2],
  ['Eine kurze Geschichte der Menschheit', 'Yuval Noah Harari', 3], ['Die Säulen der Erde', 'Ken Follett', 2],
  ['Ulysses', 'James Joyce', 2], ['Der Herr der Ringe', 'J. R. R. Tolkien', 2], ['Babel', 'R. F. Kuang', 2],
  ['Die Brüder Karamasow', 'Fjodor Dostojewski', 2], ['Das Reich der sieben Höfe', 'Sarah J. Maas', 1],
  ['Unsichtbare Frauen', 'Caroline Criado-Perez', 2], ['Der Schwarm', 'Frank Schätzing', 1], ['Hundert Jahre Einsamkeit', 'Gabriel García Márquez', 3],
]

const SCREENS = {
  any: [['Gilmore Girls', 6], ['Fleabag', 3], ['Little Women', 3], ['Before Sunrise', 2], ['Notting Hill', 3], ['Mamma Mia', 2], ['The Crown', 3], ['Friends', 3]],
  klassik: [['Stolz und Vorurteil', 6], ['Downton Abbey', 4], ['Sinn und Sinnlichkeit', 3], ['Anne with an E', 2]],
  gegenwart: [['Normal People', 5], ['Babylon Berlin', 3], ['The Bear', 3], ['Succession', 2], ['Fleabag', 3]],
  romantasy: [['Bridgerton', 4], ['Outlander', 4], ['Harry Potter', 5], ['Shadow and Bone', 3], ['Wednesday', 3], ['Game of Thrones', 2]],
  krimi: [['Tatort', 5], ['Only Murders in the Building', 4], ['Sherlock', 4], ['Broadchurch', 3], ['Dark', 3], ['Mare of Easttown', 2]],
  herz: [['Bridgerton', 5], ['Emily in Paris', 3], ['Grey’s Anatomy', 4], ['Virgin River', 3], ['Der Teufel trägt Prada', 3]],
  sachbuch: [['The Crown', 3], ['Unorthodox', 3], ['Die Schule der magischen Tiere', 1], ['Chef’s Table', 2], ['Abstract', 1]],
}

const DRINKS = [['kaffee', 6], ['tee', 5], ['matcha', 2], ['red-bull', 0.5], ['andere', 1.2]]
const DRINK_OTHER = ['Chai Latte', 'Aperol', 'Weißwein', 'Kakao', 'Rooibos']
const HOBBIES = [
  ['yoga', 5], ['wandern', 5], ['laufen', 3], ['radfahren', 3], ['schwimmen', 2], ['kochen', 5], ['backen', 4],
  ['reisen', 6], ['handarbeit', 3], ['musik', 3], ['fotografie', 2], ['garten', 3], ['malen', 2], ['tanzen', 2], ['andere', 1],
]
const HOBBY_OTHER = ['Podcasts', 'Bouldern', 'Töpfern', 'Theater', 'Puzzeln']
const EMOJIS = [['📚', 8], ['☕', 5], ['🌿', 3], ['✨', 4], ['🌊', 2], ['🍷', 3], ['🐈', 3], ['💛', 3], ['🧶', 1], ['🌸', 2], ['🏔️', 1], ['🥐', 2], ['🫶', 3], ['🙈', 2], ['🔪', 1], ['🐉', 1], ['🕯️', 1]]
const GENRE_OTHER = ['Graphic Novels', 'Cosy Crime', 'Märchen', 'Reiseberichte', 'Dark Academia']

// ------------------------------------------------------------------ generation

const entries = (obj) => Object.entries(obj)

function weekendsFor(r, region) {
  // Most came to one weekend, some to two or three; the region pulls (a Hamburg member is
  // likelier at the Ostsee). A few joined with an Orga code and have none yet.
  if (r.chance(0.06)) return []
  const n = r.chance(0.55) ? 1 : r.chance(0.7) ? 2 : 3
  const weights = WEEKENDS.map((w) => [w.title, w.region === region ? 3 : w.region === 'mitte' || region === 'mitte' ? 1.5 : 0.8])
  return r.draw(weights, n)
}

function booksFrom(r, persona, n, exclude = []) {
  // Pick a shelf per slot, then a book on it by popularity.
  const out = []
  let guard = 0
  while (out.length < n && guard++ < 50) {
    const shelf = r.draw(entries(persona.shelves), 1)[0]
    const [book] = r.draw(SHELVES[shelf].map((b) => [b, b[2]]), 1)
    if (out.some((b) => b[0] === book[0]) || exclude.includes(book[0])) continue
    out.push(book)
  }
  return out.map(([title, author]) => ({ title, author: r.chance(0.85) ? author : null }))
}

export function generate({ seed = 20270201, count = 50 } = {}) {
  const r = rng(seed)
  const names = new Set()
  const members = []
  for (let i = 0; i < count; i++) {
    let name
    do name = `${r.pick(FIRST)} ${r.pick(LAST)}`
    while (names.has(name) || [...names].some((n) => n.split(' ')[0] === name.split(' ')[0] && r.chance(0.7)))
    names.add(name)

    const personaKey = r.draw(entries(PERSONAS).map(([k, p]) => [k, p.weight]), 1)[0]
    const persona = PERSONAS[personaKey]
    // A second, weaker persona: real tastes are mixed.
    const second = PERSONAS[r.draw(entries(PERSONAS).filter(([k]) => k !== personaKey).map(([k, p]) => [k, p.weight]), 1)[0]]
    const mixed = { shelves: { ...persona.shelves } }
    for (const [k, w] of entries(second.shelves)) mixed.shelves[k] = (mixed.shelves[k] ?? 0) + w * 0.35

    const [city, lat, lng, region] = r.draw(CITIES.map((c) => [c, c[4]]), 1)[0]

    // How much she filled in: full, some, or only what the wizard requires.
    const tier = r.chance(0.35) ? 'full' : r.chance(0.55) ? 'some' : 'minimal'

    const genreWeights = entries(persona.genres).map(([k, w]) => [k, w])
    for (const [k, w] of entries(second.genres)) {
      const hit = genreWeights.find(([g]) => g === k)
      if (hit) hit[1] += w * 0.3
      else genreWeights.push([k, w * 0.3])
    }
    const nGenres = tier === 'minimal' ? r.int(1, 2) : r.chance(0.7) ? 3 : 2
    let genres = r.draw(genreWeights, nGenres)
    let genreOther = null
    if (r.chance(0.07)) {
      genres = [...genres.slice(0, 2), 'andere']
      genreOther = r.pick(GENRE_OTHER)
    }

    const nTop = tier === 'minimal' ? r.int(1, 2) : r.chance(0.8) ? 3 : 2
    const top = booksFrom(r, mixed, nTop)
    const topTitles = top.map((b) => b.title)
    const nHate = tier === 'minimal' ? (r.chance(0.3) ? 1 : 0) : tier === 'some' ? r.int(0, 2) : r.int(1, 3)
    const hate = r.draw(HATE.filter((b) => !topTitles.includes(b[0])).map((b) => [b, b[2]]), nHate)
      .map(([title, author]) => ({ title, author: r.chance(0.6) ? author : null }))

    const more = { screens: [], subBooks: [], readingLanguage: null, drinks: [], drinkOther: null, emojis: [], hobbies: [], hobbyOther: null }
    if (tier !== 'minimal') {
      const fill = (p) => tier === 'full' || r.chance(p)
      if (fill(0.6)) more.readingLanguage = r.draw(entries(persona.lang), 1)[0]
      if (fill(0.5)) {
        more.drinks = r.draw(DRINKS, r.int(1, 2))
        if (more.drinks.includes('andere')) more.drinkOther = r.pick(DRINK_OTHER)
      }
      if (fill(0.45)) {
        more.hobbies = r.draw(HOBBIES, r.int(1, 4))
        if (more.hobbies.includes('andere')) more.hobbyOther = r.pick(HOBBY_OTHER)
      }
      if (fill(0.4)) {
        const shelf = [...SCREENS.any, ...SCREENS[personaKey], ...SCREENS[personaKey]]
        more.screens = [...new Set(r.draw(shelf, r.int(1, 3)).filter(Boolean))]
      }
      if (fill(0.35)) {
        more.subBooks = r.draw(SUB.filter((b) => !topTitles.includes(b[0])).map((b) => [b, b[2]]), r.int(1, 3))
          .map(([title, author]) => ({ title, author: r.chance(0.7) ? author : null }))
      }
      if (fill(0.5)) more.emojis = r.draw(EMOJIS, r.int(1, 3))
    }

    const age = r.chance(0.7) ? r.int(28, 45) : r.int(24, 62)
    members.push({
      id: `m${String(i + 1).padStart(2, '0')}`,
      name,
      age,
      city,
      // The app jitters the pin by ~2 km; the fake data does the same so two members in one city do not sit on one point.
      lat: +(lat + (r.next() - 0.5) * 0.04).toFixed(4),
      lng: +(lng + (r.next() - 0.5) * 0.06).toFixed(4),
      persona: personaKey, // only for checking the scoring; the app knows no personas
      tier,
      weekends: weekendsFor(r, region),
      genres,
      genreOther,
      top,
      hate,
      bio: tier === 'minimal' && r.chance(0.5) ? null : r.pick(persona.bio),
      ...more,
    })
  }
  return members
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const members = generate()
  const out = new URL('./fake-members.json', import.meta.url)
  writeFileSync(out, JSON.stringify(members, null, 2) + '\n')
  const tiers = members.reduce((acc, m) => ((acc[m.tier] = (acc[m.tier] ?? 0) + 1), acc), {})
  console.log(`${members.length} fictional members → ${fileURLToPath(out)}`, tiers)
}
