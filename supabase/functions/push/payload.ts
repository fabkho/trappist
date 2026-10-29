// What a push says, and to whom it may go (#18). Plain TypeScript without
// Deno or npm imports, so the web app's Vitest suite reads it too
// (web/tests/push-payload.test.ts).
//
// The copy is German, "du", in the app's tone (docs/DESIGN.md §9). It lives
// here, not in web/app/copy, because a deployed function cannot import the
// app; docs/parity.md ("Push-Benachrichtigungen") records the same sentences.
// Never the message text: the sender's first name and the kind of news only
// (the privacy policy says so).

export type PushKind =
  | 'message'
  | 'request'
  | 'accept'
  | 'feed_comment'
  | 'feed_reply'
  | 'feed_reaction'
  | 'feed_poll_ended'
  | 'feed_pinned'
  | 'feed_friend_post'
  // The Orga's, for admins: the sign-in mail had trouble (no actor, no post; docs/plans/mail-fallback.md).
  | 'orga_mail_cap'
  | 'orga_mail_fallback'
  | 'orga_mail_failed'
  // Group chats (G5, docs/plans/groups.md "Push and mute"): a message, being added by hand, an invitation to a call's group.
  | 'group_message'
  | 'group_added'
  | 'group_invite'
  // Buddy reads (G11, D22): somebody answered her comment in a chapter's thread. The only push a chapter gets.
  | 'chapter_reply'
  // The Orga's morning push about today's birthdays (admins only; no actor, no post): who it names comes with the delivery.
  | 'birthday'

/**
 * A message with a picture, a recording or a book card: the push names it instead of "hat dir geschrieben"
 * (`push_events.media`; the card's kind is `book_<status>`, G7).
 */
export type PushMedia = 'image' | 'gif' | 'voice' | 'book_reading' | 'book_finished' | 'book_quote'

/** The chapter thread a `chapter_reply` is about, as `push_delivery()` hands it over (never a comment's words). */
export type PushChapter = {
  buddy_read_id: string
  /** The chapter's position in the buddy read: the thread's address (not its name: an admin may insert a „Prolog“ before „Kapitel 1“). */
  position: number
  /** 'end' is „Das ganze Buch“. */
  kind: 'chapter' | 'end'
  /** The chapter's title („Kapitel 7“, „Prolog“); absent from a database older than 20270512120000. */
  title?: string | null
  book_title: string | null
}

/** A member's birthday for the Orga's morning push: her first name and the age she turns (the Orga may see the year). */
export type PushBirthday = { first_name: string | null; age: number | null }

/** One event as `push_delivery()` hands it to the function. */
export type Delivery = {
  id: string
  kind: PushKind
  conversation_id: string | null
  /** The Feed post a feed_* notification is about; null (or absent from an older database) for the chat's. */
  post_id?: string | null
  /** A message with a picture; null (or absent from an older database) for anything else. */
  media?: PushMedia | null
  /** The recipient is the event's actor: the creator hears that her own poll ended (feed_poll_ended). */
  own?: boolean | null
  /** The group's name, for a group_* kind (the title of its push); null (or absent from an older database) otherwise. */
  group_title?: string | null
  /** The chapter a chapter_reply was written in (its position, the book); null (or absent from an older database) otherwise. */
  chapter?: PushChapter | null
  /** The members whose birthday it is (a `birthday` event): first name and the age she turns, as they are when it is sent. */
  birthdays?: PushBirthday[] | null
  wanted: boolean
  actor_first_name: string | null
  subscriptions: { id: string; endpoint: string; p256dh: string; auth: string }[]
}

/** The JSON the service worker (web/public/push-sw.js) turns into a notification. */
export type PushPayload = {
  kind: PushKind
  title: string
  body: string
  /** Where a tap leads, inside the app. */
  url: string
  /** Pushes with the same tag replace each other on the device. */
  tag: string
}

/** Said instead of a name the database no longer has. */
export const SOMEBODY = 'Ein Mitglied'

export const PUSH_COPY: Record<PushKind, { title: string; body: (name: string) => string }> = {
  message: { title: 'Neue Nachricht', body: (name) => `${name} hat dir geschrieben.` },
  request: { title: 'Neue Anfrage', body: (name) => `${name} möchte sich mit dir verbinden.` },
  accept: { title: 'Anfrage angenommen', body: (name) => `${name} hat deine Anfrage angenommen.` },
  feed_comment: { title: 'Neuer Kommentar', body: (name) => `${name} hat deinen Beitrag kommentiert.` },
  feed_reply: { title: 'Neue Antwort', body: (name) => `${name} hat dir geantwortet.` },
  feed_reaction: { title: 'Neue Reaktion', body: (name) => `${name} hat auf deinen Beitrag reagiert.` },
  // The actor is the poll's creator. A name in the genitive („Evas Umfrage“) needs care („Hans'“, „Max'“), so it is worded
  // without one; for the creator herself (`own`) see buildPayload.
  feed_poll_ended: { title: 'Umfrage beendet', body: (name) => `Die Umfrage von ${name} ist beendet. Das Ergebnis steht fest.` },
  feed_pinned: { title: 'Neue Ankündigung', body: (name) => `${name} hat etwas angepinnt.` },
  feed_friend_post: { title: 'Neuer Beitrag', body: (name) => `${name} hat etwas gepostet.` },
  // For the admins; nobody is named, there is nobody. The Protokoll has the providers' answers.
  orga_mail_cap: { title: 'Orga', body: () => 'Anmelde-Mail: Resend-Limit erreicht, Brevo hat übernommen' },
  orga_mail_fallback: { title: 'Orga', body: () => 'Anmelde-Mail: Resend hat nicht gesendet, Brevo hat übernommen' },
  orga_mail_failed: { title: 'Orga', body: () => 'Anmelde-Mail konnte nicht gesendet werden' },
  // A group's three kinds are worded in buildPayload (the title is the group's name, the body may name it); these are the
  // fallbacks for a group the database no longer names.
  group_message: { title: 'Gruppe', body: (name) => `${name} hat geschrieben.` },
  group_added: { title: 'Neue Gruppe', body: (name) => `${name} hat dich zu einer Gruppe hinzugefügt.` },
  group_invite: { title: 'Gruppenchat', body: (name) => `${name} hat einen Gruppenchat für euer nächstes Buch eröffnet. Magst du beitreten?` },
  // „Effi Briest · Kapitel 7“ (or „· Prolog“) is the title (buildPayload); this is the fallback for a read the database no longer names.
  chapter_reply: { title: 'Buddy-Read', body: (name) => `${name} hat dir geantwortet.` },
  // For the admins; the words depend on how many (birthdayCopy), this is the fallback for a database that names nobody.
  birthday: { title: 'Geburtstag heute', body: () => 'Heute hat jemand Geburtstag.' },
}

/** How many names the Orga's birthday push says before „und n weitere“. */
const BIRTHDAY_NAMES = 3

/**
 * The Orga's morning push: „Mira wird 34“ for one (the age only when the database gave it), „Mira und Jonas haben heute
 * Geburtstag“ for two, „Mira, Jonas und Lena …“ for three, then „Mira, Jonas, Lena und 2 weitere …“. First names and an age,
 * nothing else (docs/parity.md, „Push-Benachrichtigungen“).
 */
export function birthdayCopy(birthdays: PushBirthday[] | null | undefined): { title: string; body: string } {
  const list = (birthdays ?? []).map((b) => ({ name: b.first_name?.trim() || SOMEBODY, age: typeof b.age === 'number' ? b.age : null }))
  if (list.length === 0) return { title: PUSH_COPY.birthday.title, body: PUSH_COPY.birthday.body(SOMEBODY) }
  if (list.length === 1) {
    const only = list[0]!
    return { title: 'Geburtstag heute', body: only.age === null ? `${only.name} hat heute Geburtstag` : `${only.name} wird ${only.age}` }
  }
  const names = list.slice(0, BIRTHDAY_NAMES).map((b) => b.name)
  const more = list.length - names.length
  const last = more > 0 ? `${more} weitere` : names.pop()!
  return { title: 'Geburtstage heute', body: `${names.join(', ')} und ${last} haben heute Geburtstag` }
}

/** A message that is a picture: what it was, never the picture. */
export const PUSH_MEDIA_COPY: Record<PushMedia, (name: string) => string> = {
  image: (name) => `${name} hat dir ein Foto geschickt.`,
  gif: (name) => `${name} hat dir ein GIF geschickt.`,
  voice: (name) => `${name} hat dir eine Sprachnachricht geschickt.`,
  // A book card (G7): what it was, never the book or her words.
  book_reading: (name) => `${name} hat ihren Lesestand geteilt.`,
  book_finished: (name) => `${name} hat ein Buch beendet.`,
  book_quote: (name) => `${name} hat eine Stelle geteilt.`,
}

/** The same, said into a group (nobody is addressed with „dir“): the title already names the group. */
export const PUSH_GROUP_MEDIA_COPY: Record<PushMedia, (name: string) => string> = {
  image: (name) => `${name} hat ein Foto geschickt.`,
  gif: (name) => `${name} hat ein GIF geschickt.`,
  voice: (name) => `${name} hat eine Sprachnachricht geschickt.`,
  book_reading: PUSH_MEDIA_COPY.book_reading,
  book_finished: PUSH_MEDIA_COPY.book_finished,
  book_quote: PUSH_MEDIA_COPY.book_quote,
}

/**
 * The notification for one event. A message and an accept open the chat
 * (`/inbox/<conversation id>`, the app's route) and share one tag per
 * conversation, so a second message replaces the first; a request opens the
 * inbox, and the newest request replaces an older one. A Feed notification opens
 * the post (`/feed/<post id>`) and shares a tag per post and sort (comments and
 * replies one, reactions one, a poll's end one); announcements and friends' posts
 * have a tag each, so the newest replaces the older (docs/plans/feed.md, "Push"). The Orga's mail news
 * (`orga_mail_*`, admins only) opens the Protokoll.
 * Never the text of a post or a comment.
 */
export function buildPayload(
  d: Pick<Delivery, 'kind' | 'conversation_id' | 'actor_first_name'> & {
    media?: PushMedia | null
    post_id?: string | null
    own?: boolean | null
    group_title?: string | null
    chapter?: PushChapter | null
    birthdays?: PushBirthday[] | null
  },
): PushPayload {
  const name = d.actor_first_name?.trim() || SOMEBODY
  const copy = PUSH_COPY[d.kind]
  // The Orga's mail news opens the Protokoll, where the line is; one tag per sort, so a newer one replaces an older.
  // The Orga's birthdays open the Geburtstage; one tag, so today's replaces yesterday's if it is still on the lock screen.
  if (d.kind === 'birthday') {
    return { kind: d.kind, ...birthdayCopy(d.birthdays), url: '/orga/geburtstage', tag: 'birthday' }
  }
  if (d.kind.startsWith('orga_mail_')) {
    return { kind: d.kind, title: copy.title, body: copy.body(name), url: '/orga/protokoll', tag: d.kind }
  }
  if (d.kind.startsWith('feed_')) {
    const post = d.post_id ?? null
    const tag =
      d.kind === 'feed_pinned' ? 'pinned'
      : d.kind === 'feed_friend_post' ? 'friend-post'
      : d.kind === 'feed_reaction' ? `react:${post}`
      : d.kind === 'feed_poll_ended' ? `poll:${post}`
      : `post:${post}`
    const body = d.kind === 'feed_poll_ended' && d.own ? 'Deine Umfrage ist beendet. Das Ergebnis steht fest.' : copy.body(name)
    return { kind: d.kind, title: copy.title, body, url: post ? `/feed/${post}` : '/feed', tag }
  }
  if (d.kind === 'chapter_reply') {
    // Title: the book and the chapter („Effi Briest · Kapitel 7“); body: who answered, never what. A tap opens the thread; one
    // tag per thread, so a second answer replaces the first on the device.
    const conversation = d.conversation_id
    const chapter = d.chapter ?? null
    const book = chapter?.book_title?.trim() || null
    // The title is the chapter's name (D26: a position is no number once a chapter can be inserted); a database that does not
    // hand it over yet still has its positions as the numbers.
    const where = chapter ? (chapter.kind === 'end' ? 'Das ganze Buch' : chapter.title?.trim() || `Kapitel ${chapter.position}`) : null
    return {
      kind: d.kind,
      title: book && where ? `${book} · ${where}` : copy.title,
      body: copy.body(name),
      url:
        conversation && chapter ? `/friends/${conversation}/lesen/${chapter.buddy_read_id}/${chapter.position}`
        : conversation ? `/friends/${conversation}`
        : '/friends',
      tag: chapter ? `chapter:${chapter.buddy_read_id}:${chapter.position}` : conversation ? `chat:${conversation}` : d.kind,
    }
  }
  if (d.kind === 'group_message' || d.kind === 'group_added' || d.kind === 'group_invite') {
    const conversation = d.conversation_id
    const group = d.group_title?.trim() || null
    // The group's name is member-chosen words, not a message; the text itself is never in a push.
    const base = { kind: d.kind, tag: conversation ? `chat:${conversation}` : d.kind }
    if (d.kind === 'group_added') {
      return {
        ...base,
        title: 'Neue Gruppe',
        body: group ? `${name} hat dich zur Gruppe „${group}“ hinzugefügt.` : copy.body(name),
        url: conversation ? `/friends/${conversation}` : '/friends',
      }
    }
    if (d.kind === 'group_invite') {
      // The tap opens the call with the prompt (D24); a call that is gone leaves the chat.
      return {
        ...base,
        title: group ?? copy.title,
        body: `${name} hat einen Gruppenchat für euer nächstes Buch eröffnet. Magst du beitreten?`,
        url: d.post_id ? `/feed/${d.post_id}?gruppenchat` : conversation ? `/friends/${conversation}` : '/friends',
      }
    }
    return {
      ...base,
      title: group ?? copy.title,
      body: d.media ? PUSH_GROUP_MEDIA_COPY[d.media](name) : copy.body(name),
      url: conversation ? `/friends/${conversation}` : '/friends',
    }
  }
  const chat = d.kind !== 'request' && d.conversation_id ? d.conversation_id : null
  const media = d.kind === 'message' && d.media ? PUSH_MEDIA_COPY[d.media] : null
  return {
    kind: d.kind,
    title: copy.title,
    body: media ? media(name) : copy.body(name),
    url: chat ? `/inbox/${chat}` : '/inbox',
    tag: chat ? `chat:${chat}` : d.kind,
  }
}

/**
 * The push services the privacy policy names (Apple, Google, Mozilla: Safari,
 * Chrome and Android browsers, Firefox). Anything else is not sent to: a
 * subscription is written by a member's device, and the function must not be
 * made to post anywhere.
 * `extraHosts` (PUSH_EXTRA_ENDPOINT_HOSTS) adds hosts for local tests, where
 * plain http is allowed too.
 */
const PUSH_SERVICE_HOSTS = [
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.push\.services\.mozilla\.com$/,
]

export function endpointAllowed(endpoint: string, extraHosts: string[] = []): boolean {
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  const host = url.hostname.toLowerCase()
  if (extraHosts.includes(host)) return url.protocol === 'https:' || url.protocol === 'http:'
  return url.protocol === 'https:' && PUSH_SERVICE_HOSTS.some((re) => re.test(host))
}

/** "a, b" → ['a', 'b'] (lowercase, blanks dropped). */
export function parseHosts(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
}

/**
 * A VAPID key pair as `npx web-push generate-vapid-keys` prints it (the public
 * key as the raw uncompressed point, the private key as the raw scalar, both
 * base64url) → the JWKs WebCrypto imports.
 */
export function vapidJwks(publicKey: string, privateKey: string): { publicKey: JsonWebKey; privateKey: JsonWebKey } {
  const raw = fromBase64Url(publicKey)
  if (raw.length !== 65 || raw[0] !== 4) throw new Error('VAPID_PUBLIC_KEY is not an uncompressed P-256 point')
  const d = fromBase64Url(privateKey)
  if (d.length !== 32) throw new Error('VAPID_PRIVATE_KEY is not a P-256 private key')
  const x = toBase64Url(raw.slice(1, 33))
  const y = toBase64Url(raw.slice(33, 65))
  const base = { kty: 'EC', crv: 'P-256', x, y, ext: true }
  return { publicKey: { ...base }, privateKey: { ...base, d: toBase64Url(d) } }
}

export function fromBase64Url(value: string): Uint8Array {
  const b64 = value.trim().replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/')
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4)
  const bin = atob(padded)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** Equal strings, compared in constant time (hashes of both, so the length leaks nothing either). */
export async function secretsMatch(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder()
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ])
  const x = new Uint8Array(a)
  const y = new Uint8Array(b)
  let diff = 0
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!
  return diff === 0 && expected.length > 0
}
