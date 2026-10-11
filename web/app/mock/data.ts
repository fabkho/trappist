// Design round r4 (throwaway, never merged): Lena's profile for the mocks of
// „Profil bearbeiten“ on one page and the public profile with Beruf, Geburtstag and Externe Links.

export type MockBook = { title: string; author: string; cover: string | null }

const c = (file: string) => `/mock-covers/${file}.jpg`

export const lena = {
  id: 'mock-lena',
  name: 'Lena Sommer',
  job: 'Buchhändlerin',
  birthDate: '1990-03-12',
  age: 36,
  birthday: '12. März',
  city: 'Freiburg im Breisgau',
  bio: 'Ich lese im Zug und vergesse die Haltestelle.',
  emojis: ['📚', '☕', '🌿'],
  weekends: ['Herbst in der Eifel 2025', 'Frühling am Bodensee 2026'],
  genres: ['romance', 'klassiker', 'krimi'],
  favourites: [
    { title: 'Stolz und Vorurteil', author: 'Jane Austen', cover: c('stolz') },
    { title: 'Effi Briest', author: 'Theodor Fontane', cover: c('effi') },
    { title: 'Daisy Jones & The Six', author: 'Taylor Jenkins Reid', cover: c('daisy') },
    { title: 'Die sieben Männer der Evelyn Hugo', author: 'Taylor Jenkins Reid', cover: c('evelyn') },
    { title: 'Book Lovers', author: 'Emily Henry', cover: c('book-lovers') },
  ] as MockBook[],
  hate: [
    { title: 'Homo faber', author: 'Max Frisch', cover: c('homo-faber') },
    { title: 'Unendlicher Spaß', author: 'David Foster Wallace', cover: c('jest') },
  ] as MockBook[],
  sub: [
    { title: 'Krieg und Frieden', author: 'Lew Tolstoi', cover: c('krieg') },
    { title: 'Emma', author: 'Jane Austen', cover: c('emma') },
  ] as MockBook[],
  screens: ['Gilmore Girls', 'Bridgerton', 'Normal People', 'Stolz und Vorurteil (1995)'],
  language: 'beides',
  drinks: ['tee', 'matcha'],
  hobbies: ['yoga', 'backen', 'wandern'],
}

export const genreOptions = [
  { key: 'romance', label: 'Romance' },
  { key: 'fantasy', label: 'Fantasy' },
  { key: 'krimi', label: 'Krimi & Thriller' },
  { key: 'klassiker', label: 'Klassiker' },
  { key: 'gegenwart', label: 'Gegenwartsliteratur' },
  { key: 'sachbuch', label: 'Sachbuch' },
  { key: 'lyrik', label: 'Lyrik' },
  { key: 'andere', label: 'Andere' },
]
export const drinkOptions = [
  { key: 'kaffee', label: 'Kaffee' },
  { key: 'tee', label: 'Tee' },
  { key: 'matcha', label: 'Matcha' },
  { key: 'wein', label: 'Wein' },
  { key: 'andere', label: 'Andere' },
]
export const hobbyOptions = [
  { key: 'yoga', label: 'Yoga' },
  { key: 'backen', label: 'Backen' },
  { key: 'wandern', label: 'Wandern' },
  { key: 'garten', label: 'Garten' },
  { key: 'handarbeit', label: 'Handarbeit' },
  { key: 'musik', label: 'Musik' },
  { key: 'reisen', label: 'Reisen' },
  { key: 'andere', label: 'Andere' },
]
export const languageOptions = [
  { value: 'deutsch', label: 'Deutsch' },
  { value: 'englisch', label: 'Englisch' },
  { value: 'beides', label: 'Beides' },
]

/** The five platforms of „Externe Links“, in this order everywhere. */
export type Platform = 'goodreads' | 'reado' | 'storygraph' | 'instagram' | 'tiktok'
export const platforms: { key: Platform; label: string; placeholder: string; hint?: string; url: (name: string) => string | null }[] = [
  {
    key: 'goodreads',
    label: 'Goodreads',
    placeholder: 'Link zu deinem Profil',
    hint: 'Goodreads braucht den Link, ein Name allein führt nirgends hin.',
    url: (v) => (v.includes('goodreads.com') ? `https://${v.replace(/^https?:\/\//, '')}` : null),
  },
  { key: 'reado', label: 'READO', placeholder: 'Dein Name dort', url: (v) => `https://reado.app/de/profile/${v}` },
  { key: 'storygraph', label: 'StoryGraph', placeholder: 'Dein Name dort', url: (v) => `https://app.thestorygraph.com/profile/${v}` },
  { key: 'instagram', label: 'Instagram', placeholder: '@deinname', url: (v) => `https://instagram.com/${v}` },
  { key: 'tiktok', label: 'TikTok', placeholder: '@deinname', url: (v) => `https://tiktok.com/@${v}` },
]

export const initialLinks = (): Record<Platform, string> => ({
  goodreads: '',
  reado: 'lena.liest',
  storygraph: '',
  instagram: 'lena.liest',
  tiktok: '',
})

/** The names she already gave elsewhere that could fill an empty platform (never a link). */
export function suggestionsFor(links: Record<Platform, string>, platform: Platform): string[] {
  if (links[platform].trim() !== '') return []
  const names = Object.entries(links)
    .filter(([key, value]) => key !== platform && value.trim() !== '' && !/[/:]/.test(value))
    .map(([, value]) => value.trim().replace(/^@/, ''))
  return [...new Set(names)].slice(0, 2)
}
