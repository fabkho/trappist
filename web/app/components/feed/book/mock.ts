import type { FeedPost } from '~/data/feed'
import type { Book } from '~/data/profile'

/** Prototype data of the book posts (r10-feed-book): invented members, real books with Open Library covers. */
export type MockBook = Book & { pages: number }

const ol = (id: number) => `https://covers.openlibrary.org/b/id/${id}-L.jpg`

export const BOOKS = {
  effi: {
    title: 'Effi Briest',
    author: 'Theodor Fontane',
    cover: ol(756212),
    pages: 304,
    blurb: 'Die siebzehnjährige Effi wird mit dem viel älteren Baron von Instetten verheiratet und zieht in die pommersche Provinz. Ein Roman über Konvention, Schuld und die Frage, was eine Gesellschaft verzeiht.',
  },
  homo: {
    title: 'Homo faber',
    author: 'Max Frisch',
    cover: ol(116218),
    pages: 232,
    blurb: 'Walter Faber, Ingenieur und Technikgläubiger, begegnet auf einer Schiffsreise einer jungen Frau und merkt zu spät, wie sehr der Zufall sein Leben bestimmt.',
  },
  zauber: {
    title: 'Der Zauberberg',
    author: 'Thomas Mann',
    cover: ol(2056242),
    pages: 1008,
    blurb: 'Hans Castorp besucht seinen Vetter im Sanatorium in Davos, für drei Wochen. Er bleibt sieben Jahre.',
  },
  verity: {
    title: 'Verity',
    author: 'Colleen Hoover',
    cover: ol(8747160),
    pages: 336,
    blurb: null,
  },
  evelyn: {
    title: 'Die sieben Männer der Evelyn Hugo',
    author: 'Taylor Jenkins Reid',
    cover: ol(8354226),
    pages: 416,
    blurb: null,
  },
} satisfies Record<string, MockBook>

export type MockMember = { id: string; name: string }

export const MEMBERS: MockMember[] = [
  { id: 'm-ida', name: 'Ida Brandt' },
  { id: 'm-lena', name: 'Lena Voss' },
  { id: 'm-marta', name: 'Marta Kern' },
  { id: 'm-sofia', name: 'Sofia Ahlers' },
  { id: 'm-hanna', name: 'Hanna Roth' },
  { id: 'm-jule', name: 'Jule Brehm' },
]

/** A post of the card chrome (header, reactions): `minutes` ago. */
export function mockPost(id: string, author: MockMember, minutes: number, over: Partial<FeedPost> = {}): FeedPost {
  return {
    id,
    authorId: author.id,
    authorName: author.name,
    avatarUrl: null,
    kind: 'text',
    visibility: 'all',
    body: '',
    images: [],
    createdAt: new Date(Date.now() - minutes * 60_000).toISOString(),
    editedAt: null,
    pinned: false,
    hidden: false,
    mine: false,
    canEdit: false,
    myReaction: null,
    reactions: {},
    commentCount: 0,
    ...over,
  }
}
