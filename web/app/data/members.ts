import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { avatarPublicUrl, coverPublicUrl, translateProfileError, type Book, type Genre } from './profile'
import { hasHandles, moreFromRow, type Handles, type MoreAboutMe } from './more'

// -------------------------------------------------------------------- types

/**
 * One marker on the map (spec 4.3): every complete member the signed-in member
 * may see, herself included (`isMe`). From `map_members()`.
 */
export type MapMember = {
  id: string
  name: string
  /** Her exact age (spec 9), computed by the database. Never her date of birth. */
  age: number
  city: string
  /** The jittered pin (~2 km around the city centre she picked), never the centre. */
  lat: number
  lng: number
  /**
   * Her second place (Zweitwohnsitz), optional: the same shape as `city`, with its own jittered pin.
   * The map draws a second face for her there (same style, same profile behind it); null without one.
   */
  city2: string | null
  lat2: number | null
  lng2: number | null
  /** Public URL of her photo, versioned like `getOwnProfile`'s; null → `initialsAvatar(name)`. */
  avatarUrl: string | null
  /** Every weekend she is linked to (retired ones too): the weekend filter matches on these. */
  weekendIds: string[]
  /** The signed-in member's own marker. */
  isMe: boolean
  /** She is the host (Gastgeberin): the app shows a small label. */
  isHost: boolean
}

/**
 * What the profile sheet shows of one member (spec 4.3, #12). Never a phone
 * number (there is none) and never anything of her account.
 *
 * Into `components/profile/ProfileBody.vue`:
 *   weekends ← weekendLabel (app/copy/volumes.ts) · genres ← genreNames(genres, genreOther) (app/copy/genres.ts)
 *   top ← topBooks · hate ← hateBooks · about ← bio
 * and the head: name, avatarUrl (or initials), meta = `${age} · ${city}`.
 */
export type MemberProfile = {
  id: string
  name: string
  age: number
  /**
   * Her birthday, day and month as `MM-DD` ("03-12"); never the year (that stays hers and the Orga's). Null
   * only for a sheet of somebody without a birth date.
   */
  birthday: string | null
  /** Her Beruf, shown under her name; null when she gave none. */
  job: string | null
  city: string
  /** Her second place, optional: the head names both, „Hannover · Greifswald“. */
  city2: string | null
  avatarUrl: string | null
  /**
   * The weekends she was at, retired ones included, as they read („Volume 3“, „Weekend London“;
   * app/copy/volumes.ts). `weekendVolumes`, the bare numbers the sheet used to draw, is still in the
   * answer for a caller that wants them.
   */
  weekends: WeekendRef[]
  /** One to three keys in her order; the labels are copy (`genreNames`). */
  genres: Genre[]
  /** Her own wording, exactly when `genres` contains `andere`. */
  genreOther: string | null
  topBooks: Book[]
  hateBooks: Book[]
  bio: string | null
  /** She is the host (Gastgeberin): the sheet shows a small label. */
  isHost: boolean
  /** "Mehr über dich", the public half (empty lists and nulls when not given). */
  more: MoreAboutMe
  /**
   * Her five external links: only while the two are connected
   * (`member_handles()`); null otherwise, and when she gave none.
   */
  handles: Handles | null
}

// ----------------------------------------------------------------- the calls

type MapMemberRow = {
  id: string
  name: string
  age: number
  city: string
  lat: number
  lng: number
  city2: string | null
  lat2: number | null
  lng2: number | null
  avatar_path: string | null
  updated_at: string
  weekend_ids: string[]
  is_me: boolean
  is_host: boolean
}

/** One of her weekends as the sheet needs it: `weekendLabel()` turns it into its name. */
export type WeekendRef = { id: string; title: string | null; volume: number | null; starts_on: string }

type MemberProfileRow = {
  id: string
  name: string
  age: number
  city: string
  city2: string | null
  avatar_path: string | null
  updated_at: string
  weekend_volumes: number[]
  weekends: WeekendRef[]
  genres: Genre[]
  genre_other: string | null
  /** `cover`: a path in the bucket `covers` (or null). */
  top_books: Array<{ title: string; author: string | null; cover: string | null; isbn?: string | null; blurb?: string | null }>
  hate_books: Array<{ title: string; author: string | null; cover: string | null; isbn?: string | null; blurb?: string | null }>
  bio: string | null
  is_host: boolean
  sub_books: Array<{ title: string; author: string | null; cover: string | null }>
  /** Her Serien & Filme in order; `poster` is a path in the bucket `covers` (or null). */
  screens: Array<{ title: string; kind: string | null; tmdb_id: number | null; year: number | null; poster: string | null }>
  reading_language: string | null
  drinks: string[]
  drink_other: string | null
  emojis: string[]
  hobbies: string[]
  hobby_other: string | null
  reading_formats: string[]
  pets: string[]
  sub_range: string | null
  sub_count: number | null
  /** Her Auto-Buy-Autor:innen in order. */
  autobuy_authors?: Array<{ name: string; ol_key: string | null; top_work: string | null }>
  /** The city she would like to live in for a while, and the book she would recommend to everyone. */
  dream_city?: string | null
  recommended_book?: { title: string; author: string | null; cover: string | null; isbn: string | null; blurb: string | null; note: string | null } | null
  job: string | null
  /** `MM-DD`, never the year. */
  birthday: string | null
}

/** The profile sheet of somebody she cannot see (unfinished, gone, later: blocked) or who does not exist. */
export const MEMBER_UNAVAILABLE = 'Dieses Profil ist gerade nicht zu sehen.'

/**
 * Other members, as the map and the profile sheet show them. Framework-free like
 * `createProfile`; who may see whom is the database's rule (`member_visible()`):
 * a member whose own profile is not complete gets nobody, herself included.
 */
export function createMembers(client: SupabaseClient) {
  const url = (path: string | null) =>
    path ? avatarPublicUrl(client, path) : null
  const book = ({
    title,
    author,
    cover,
    isbn,
    blurb,
  }: {
    title: string
    author: string | null
    cover?: string | null
    isbn?: string | null
    blurb?: string | null
  }): Book => ({
    title,
    author: author ?? null,
    cover: cover ? coverPublicUrl(client, cover) : null,
    isbn: isbn ?? null,
    blurb: blurb ?? null,
  })

  return {
    /**
     * Every member she may see, herself included (`isMe`), in one call: ~50
     * rows, sorted by name. Empty while her own profile is not complete.
     */
    async listMapMembers(): Promise<Loaded<MapMember[]>> {
      const { data, error } = await client.rpc('map_members')
      if (error) return failed(translateProfileError(error.message))
      return loaded(
        (data as MapMemberRow[]).map((m) => ({
          id: m.id,
          name: m.name,
          age: m.age,
          city: m.city,
          lat: m.lat,
          lng: m.lng,
          city2: m.city2,
          lat2: m.lat2,
          lng2: m.lng2,
          avatarUrl: url(m.avatar_path),
          weekendIds: m.weekend_ids,
          isMe: m.is_me,
          isHost: m.is_host,
        })),
      )
    },

    /**
     * One member's sheet. Somebody she may not see reads the same as nobody:
     * `MEMBER_UNAVAILABLE`. Her own works once she is complete (the map sends
     * her to the Profil tab instead, but nothing breaks if it does not).
     *
     * `handles: false` leaves her links out (`handles` null) and saves their call: for the places that never
     * show them — the suggestions' shelf (nobody she is connected with) and the chat's head (r10: the
     * database's load).
     */
    async getMemberProfile(id: string, { handles: withHandles = true }: { handles?: boolean } = {}): Promise<Loaded<MemberProfile>> {
      // Her handles come only while the two are connected: their own call, no row otherwise.
      const [{ data, error }, handles] = await Promise.all([
        client.rpc('member_profile', { p_id: id }).maybeSingle<MemberProfileRow>(),
        withHandles
          ? client
              .rpc('member_handles', { p_id: id }, { get: true })
              .maybeSingle<Handles>()
          : { data: null },
      ])
      if (error) {
        // A malformed id is no member either.
        if (error.code === '22P02') return failed(MEMBER_UNAVAILABLE)
        return failed(translateProfileError(error.message))
      }
      if (!data) return failed(MEMBER_UNAVAILABLE)
      return loaded({
        id: data.id,
        name: data.name,
        age: data.age,
        birthday: data.birthday ?? null,
        job: data.job ?? null,
        city: data.city,
        city2: data.city2,
        avatarUrl: url(data.avatar_path),
        weekends: data.weekends,
        genres: data.genres,
        genreOther: data.genre_other,
        topBooks: data.top_books.map(book),
        hateBooks: data.hate_books.map(book),
        bio: data.bio,
        isHost: data.is_host,
        more: moreFromRow(data, (path) => coverPublicUrl(client, path)),
        handles:
          handles.data && hasHandles(handles.data)
            ? {
                instagram: handles.data.instagram ?? null,
                goodreads: handles.data.goodreads ?? null,
                reado: handles.data.reado ?? null,
                fable: handles.data.fable ?? null,
                bookie: handles.data.bookie ?? null,
                tiktok: handles.data.tiktok ?? null,
              }
            : null,
      })
    },
  }
}

export type Members = ReturnType<typeof createMembers>
