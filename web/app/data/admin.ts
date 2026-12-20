import type { SupabaseClient } from '@supabase/supabase-js'
import { done, failed, loaded, refusedWith, type Done, type Loaded } from './result'
import { avatarPublicUrl, translateProfileError, type Book, type Genre } from './profile'
import { moreFromRow, type Handles, type MoreAboutMe } from './more'
import type { ReportReason } from './safety'
import { toFeedImages, type FeedImage } from './feed'

// ======================================================================= types

/** What the signed-in member may do: the Orga tab (`isAdmin`), the host's powers (`isHost`). */
export type MyRole = { isAdmin: boolean; isHost: boolean }

/** A birthday in a range (`admin_birthdays`): the day in the range and the age she turns. */
export type Birthday = {
  memberId: string
  name: string
  avatarUrl: string | null
  city: string
  /** Her date of birth, ISO. Admins only. */
  birthDate: string
  /** The day of her birthday inside the range, ISO (29 February on the 28th in a common year). */
  birthday: string
  /** The age she turns that day. */
  turning: number
}

export type NextWeekend = {
  id: string
  title: string | null
  volume: number | null
  startsOn: string
  endsOn: string
  location: string
  /** Members linked to it who are not banned. */
  attendees: number
}

/** The Orga tab's head (`admin_overview`). Banned members count only in `membersBanned`. */
export type Overview = {
  /** Complete profiles. */
  membersComplete: number
  /** Complete profiles made in the last seven days: at most `membersComplete` (#48). */
  membersNewThisWeek: number
  /** Members (not admins) still in the wizard. */
  membersIncomplete: number
  membersBanned: number
  reportsOpen: number
  /** Codes not revoked, not expired, not used up. */
  invitesActive: number
  birthdaysToday: Birthday[]
  /** The six days after today. */
  birthdaysThisWeek: Birthday[]
  /** The soonest active weekend that is not over, or null. */
  nextWeekend: NextWeekend | null
}

/** The Orga's numbers about groups, communities and buddy reads (`admin_group_stats`): counts only, no name, no id. */
export type GroupStats = {
  /** Private groups that exist (a deleted group is gone, and nobody keeps its number). */
  groups: number
  /** Of those, made in the last 30 days. */
  groupsLast30Days: number
  buddyReadsStarted: number
  buddyReadsFinished: number
  /** Public communities that exist. */
  communities: number
  /** Of those, made in the last 30 days. */
  communitiesLast30Days: number
  /** Active members across public communities. */
  communityMembers: number
}

type GroupStatsRow = {
  groups: number
  groups_last_30_days: number
  buddy_reads_started: number
  buddy_reads_finished: number
  communities: number
  communities_last_30_days: number
  community_members: number
}

/** upcoming: active, not over (soonest first) · past: active, over (newest first) · retired: inactive. */
export type WeekendState = 'upcoming' | 'past' | 'retired'

export type AdminWeekend = {
  id: string
  /** „Volume N“ for a Volume, the Orga's own title for a weekend without a number (owner's round r10). */
  title: string | null
  /** ISO dates. */
  startsOn: string
  endsOn: string
  location: string
  /** The number members know a Volume by, unique; the Orga can change it. Null for a weekend with a title of its own. */
  volume: number | null
  /** Offered to the Orga for new links and on the map's chips. Retiring keeps every member's link. */
  isActive: boolean
  state: WeekendState
  attendees: number
}

/** What deleting a retired weekend takes with it (from the database). */
export type WeekendDeleteImpact = {
  volume: number | null
  inviteCodes: number
  /** Members who have it in their profile. */
  members: number
  isActive: boolean
}

/** A weekend to save: without `id` a new one. Dates ISO. */
export type WeekendInput = {
  id?: string | null
  startsOn: string
  endsOn: string
  location: string
  isActive: boolean
  /** Its number; left out (or null) a new weekend takes the next free one, an existing one keeps its own. */
  volume?: number | null
  /**
   * Its own title (owner's round r10), for a weekend that is no Volume; then `volume` stays null. The
   * database refuses both at once (`admin_weekend_volume_or_title`).
   */
  title?: string | null
}

export type Attendee = {
  memberId: string
  /** Null for a member who has not reached the name yet. */
  name: string | null
  avatarUrl: string | null
  city: string | null
  completed: boolean
}

export type InviteState = 'active' | 'used_up' | 'expired' | 'revoked'

export type Invite = {
  id: string
  code: string
  label: string | null
  maxUses: number
  uses: number
  remaining: number
  /** ISO timestamp, or null for no expiry. */
  expiresAt: string | null
  weekendId: string | null
  weekendTitle: string | null
  revokedAt: string | null
  state: InviteState
  createdAt: string
  createdBy: string | null
  /** Her name, or her address when she has none (an admin without a profile). */
  createdByName: string | null
}

export type InviteJoined = {
  memberId: string
  /** Null before she reached the wizard's name. */
  name: string | null
  email: string
  avatarUrl: string | null
  joinedAt: string
  completed: boolean
  banned: boolean
}

/**
 * One code and every use of it: who joined with it, and who redeemed it from
 * her profile ("Einladungscode einlösen"; `joinedAt` is when she redeemed it).
 */
export type InviteDetail = Invite & { joined: InviteJoined[]; redeemed: InviteJoined[] }

/**
 * A new code. Without `code` a weekend's code comes from its name (`VOLUME3`, for a weekend with a
 * title of its own from that title: `WEEKENDLONDON`, `-2` when taken — app/copy/volumes.ts), else a
 * readable one from the label and the year. `expiresAt` an ISO timestamp in the future, or null.
 */
export type NewInvite = {
  label?: string | null
  maxUses: number
  expiresAt?: string | null
  weekendId?: string | null
  code?: string | null
}

/**
 * all: not banned · incomplete: members still in the wizard · admin · banned · alone: completed profile, no
 * connection · single: completed profile, exactly one connection.
 */
export type MemberFilter = 'all' | 'incomplete' | 'admin' | 'banned' | 'alone' | 'single'

export type AdminMemberRow = {
  id: string
  name: string | null
  email: string
  avatarUrl: string | null
  city: string | null
  role: 'member' | 'admin'
  isHost: boolean
  completed: boolean
  banned: boolean
  joinedAt: string
  /** An admin who hid her profile from members ("verborgen"): the Orga still sees her. */
  hidden: boolean
  /** Her accepted connections (never requests, never a banned member). */
  connectionCount: number
}

/** Who a member is connected with, as the Orga sees it (`admin_member.connections`): never a message. */
export type AdminConnection = {
  id: string
  name: string | null
  avatarUrl: string | null
  /** ISO: when the connection was accepted. */
  since: string
  /** Her Volumes (numbers, ascending, a weekend with a title of its own among them as null) and the ones both have. */
  volumes: (number | null)[]
  sharedVolumes: (number | null)[]
  /** The same weekends as they read („Volume 3“, „Weekend London“), and the ones both have. */
  weekends: string[]
  sharedWeekends: string[]
}

/** A weekend a member is linked to, as the Orga sees it (retired ones too). */
export type MemberWeekend = {
  id: string
  title: string | null
  volume: number | null
  /** ISO dates. */
  startsOn: string
  endsOn: string
  /** False for a retired weekend: still hers, no longer offered. */
  isActive: boolean
}

/** One member for the organizer (`admin_member`): never her chats, never her phone. */
export type AdminMember = {
  id: string
  email: string
  role: 'member' | 'admin'
  isHost: boolean
  /** An admin who hid her profile from members ("verborgen"). */
  hidden: boolean
  joinedAt: string
  termsAcceptedAt: string
  invite: { id: string; code: string; label: string | null } | null
  name: string | null
  avatarUrl: string | null
  city: string | null
  /** ISO, admins only; null before she gave it. */
  birthDate: string | null
  age: number | null
  completed: boolean
  completedAt: string | null
  /** What the wizard still lacks (keys of `complete_profile`: name, birth_date, city, …). */
  missing: string[]
  weekendTitles: string[]
  /** "Mehr über dich", the public half. */
  more: MoreAboutMe
  /** Her Beruf. */
  job: string | null
  /** Her five external links: the Orga sees them like the other fields. */
  handles: Handles
  /** Her weekends, newest first, with what the Orga needs to remove one. */
  weekends: MemberWeekend[]
  genres: Genre[]
  genreOther: string | null
  topBooks: Book[]
  hateBooks: Book[]
  bio: string | null
  banned: boolean
  bannedAt: string | null
  bannedBy: string | null
  bannedByName: string | null
  banReason: string | null
  /** Reports about her, all and still open. */
  reports: number
  openReports: number
  /** Who she is connected with, newest first. */
  connections: AdminConnection[]
}

export type ReportMember = { id: string; name: string | null; avatarUrl: string | null }

/** A report in the queue (`admin_reports`). Never a chat: the Orga cannot read one, only the one group message a member reported (D7). */
export type AdminReport = {
  id: string
  reason: ReportReason
  note: string | null
  createdAt: string
  resolvedAt: string | null
  resolvedByName: string | null
  /** Made from a chat. The chat itself stays private. */
  fromChat: boolean
  /** About a Feed post. */
  fromPost: boolean
  /** About a Feed comment. */
  fromComment: boolean
  /** About one message of a group (D7): the report carries its words as an excerpt. */
  fromMessage: boolean
  /** Null once the reporter deleted her account. */
  reporter: ReportMember | null
  reported: ReportMember & { banned: boolean }
}

/** The Feed post a report is about: what was reported, and what it says now. */
export type ReportedPost = {
  /** Null once the post is deleted. */
  id: string | null
  /** The text when she reported it. */
  excerpt: string | null
  /** The text now; null once deleted. */
  body: string | null
  visibility: 'all' | 'friends' | null
  createdAt: string | null
  editedAt: string | null
  hidden: boolean
  pinned: boolean
  deleted: boolean
  /** The photos of a photo post (wave F3), read through signed URLs while the report is open; none for a text. */
  images: FeedImage[]
}

/** The Feed comment a report is about: what was reported, and what it says now. */
export type ReportedComment = {
  /** Null once the comment is deleted. */
  id: string | null
  /** The post it hangs under (null once it is deleted). */
  postId: string | null
  /** The text when she reported it. */
  excerpt: string | null
  /** The text now; null once deleted. */
  body: string | null
  createdAt: string | null
  editedAt: string | null
  hidden: boolean
  deleted: boolean
}

/**
 * What `chapter_label` puts first in the excerpt of a chapter comment (its title; no book title: the Orga reads no names). The
 * database says it by the message (`from_buddy_read`); this is only for a report whose message is gone and whose chapter is
 * numbered, the one thing the words still tell: a custom title („Prolog“) is no different from a chat line then.
 */
const BUDDY_READ_EXCERPT = /^(Kapitel \d+(–\d+)?|Das ganze Buch)(\n|$)/

/** The group message a report is about (D7): the words as they were when she reported it, never the group itself. */
export type ReportedMessage = {
  /** Null once the message is gone. */
  id: string | null
  /** The words when she reported it („Foto“ / „GIF“ / „Sprachnachricht“ for those; a book card as the Feed words it). */
  excerpt: string | null
  /** A comment from a buddy read's chapter (its excerpt starts with the chapter: „Kapitel 7“ / „Das ganze Buch“), not a group chat line. */
  fromBuddyRead: boolean
  createdAt: string | null
  /** The Orga hid it: everybody but its author reads „Von der Orga ausgeblendet.“. */
  hidden: boolean
  deleted: boolean
}

export type AdminReportDetail = AdminReport & {
  /** Set for a report about a Feed post. */
  post: ReportedPost | null
  /** Set for a report about a Feed comment. */
  comment: ReportedComment | null
  /** Set for a report about a group message (D7). */
  message: ReportedMessage | null
  resolvedBy: string | null
  /** How many reports there are about her, this one included. */
  reportedReports: number
}

export const LOG_ACTIONS = [
  'weekend_created',
  'weekend_updated',
  'weekend_retired',
  'weekend_restored',
  'weekend_deleted',
  'invite_created',
  'invite_revoked',
  'member_banned',
  'member_unbanned',
  'report_resolved',
  'profile_hidden',
  'profile_shown',
  'member_weekend_added',
  'member_weekend_removed',
  'option_added',
  'option_renamed',
  'options_reordered',
  'option_retired',
  'option_restored',
  'post_pinned',
  'post_unpinned',
  'post_hidden',
  'post_unhidden',
  'post_deleted',
  'comment_hidden',
  'comment_unhidden',
  'comment_deleted',
  'message_hidden',
  'message_unhidden',
  'mail_fallback',
  'mail_failed',
] as const
export type LogAction = (typeof LOG_ACTIONS)[number]

/**
 * The two lines nobody wrote: the sign-in mail hook (supabase/functions/send-auth-email) tells the database when Brevo took
 * over (`mail_fallback`) or neither provider could send (`mail_failed`). No actor; the target is the recipient's account id
 * when known; `detail.attempts` is each provider's name, HTTP status and word, never the code or the address.
 */
export const MAIL_LOG_ACTIONS: readonly LogAction[] = ['mail_fallback', 'mail_failed']

/** One provider's answer in a mail line's detail. */
export type MailAttempt = { provider: 'resend' | 'brevo'; status: number | null; reason: string }

/** The attempts of a mail line, as written; anything else in the detail is ignored. */
export function mailAttempts(detail: Record<string, unknown>): MailAttempt[] {
  const raw = Array.isArray(detail.attempts) ? detail.attempts : []
  return raw.flatMap((a): MailAttempt[] => {
    const x = a as Partial<MailAttempt> | null
    if (!x || (x.provider !== 'resend' && x.provider !== 'brevo') || typeof x.reason !== 'string') return []
    return [{ provider: x.provider, status: typeof x.status === 'number' ? x.status : null, reason: x.reason }]
  })
}

/** Today's trouble with the sign-in mail, for the Orga's home (`admin_mail_status`). */
export type MailStatus = { fallbackToday: number; failedToday: number }

/** One Protokoll line: who, what, about which (as it was then), when. */
export type LogEntry = {
  id: number
  at: string
  actorId: string | null
  /** Her name (or address) now, else as it was. */
  actorName: string | null
  action: LogAction
  targetId: string | null
  /** The weekend's title, the code, the member's name, as it was. */
  targetLabel: string | null
  detail: Record<string, unknown>
}

/** How many Protokoll lines a page holds by default (`admin_log_entries`). */
export const LOG_PAGE = 50

// ================================================================ invite links

/**
 * What the QR code on a weekend's handout encodes: the sign-in screen with the
 * code, which the signup step takes into its invite field. `origin` is the
 * app's (e.g. `https://trappist.app`).
 */
export function inviteLink(code: string, origin: string): string {
  return `${origin.replace(/\/+$/, '')}/sign-in?code=${encodeURIComponent(code)}`
}

/** The code an invite link carries (`?code=…`), trimmed and upper-cased, or null. */
export function inviteCodeFromQuery(query: string | URLSearchParams | Record<string, unknown>): string | null {
  let value: unknown
  if (typeof query === 'string') value = new URLSearchParams(query.startsWith('?') ? query.slice(1) : query).get('code')
  else if (query instanceof URLSearchParams) value = query.get('code')
  else value = Array.isArray(query.code) ? query.code[0] : query.code
  const code = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return code ? code : null
}

// =============================================================== German errors

/**
 * Every refusal of the Orga functions, keyed by the database's exception
 * message. Anything else (no connection, an expired session, a banned
 * account) is the profile layer's sentence.
 */
const RULES: Array<{ match: string; sentence: string }> = [
  { match: 'admin_only', sentence: 'Das kann nur die Orga.' },
  { match: 'admin_range_invalid', sentence: 'Bitte wähle einen Zeitraum von höchstens einem Jahr.' },
  { match: 'admin_filter_invalid', sentence: 'Diese Auswahl gibt es nicht.' },
  { match: 'admin_weekend_location_invalid', sentence: 'Der Ort braucht 2 bis 80 Zeichen.' },
  { match: 'admin_weekend_dates_invalid', sentence: 'Das Wochenende kann nicht vor seinem Beginn enden.' },
  { match: 'admin_weekend_volume_invalid', sentence: 'Die Volume-Nummer muss 1 oder größer sein.' },
  {
    match: 'admin_weekend_volume_taken',
    sentence: 'Diese Volume-Nummer hat schon ein anderes Wochenende. Bitte wähle eine andere.',
  },
  { match: 'admin_weekend_title_invalid', sentence: 'Der Titel braucht 2 bis 40 Zeichen.' },
  {
    match: 'admin_weekend_volume_or_title',
    sentence: 'Ein Wochenende hat entweder eine Volume-Nummer oder einen eigenen Titel.',
  },
  { match: 'admin_weekend_unavailable', sentence: 'Dieses Wochenende gibt es nicht mehr.' },
  { match: 'admin_weekend_active', sentence: 'Nur ein beendetes Wochenende kann gelöscht werden. Beende es zuerst.' },
  { match: 'admin_invite_label_too_long', sentence: 'Die Bezeichnung darf höchstens 80 Zeichen lang sein.' },
  { match: 'admin_invite_max_uses_invalid', sentence: 'Ein Code gilt für 1 bis 1000 Anmeldungen.' },
  { match: 'admin_invite_expiry_past', sentence: 'Das Ablaufdatum muss in der Zukunft liegen.' },
  {
    match: 'admin_invite_code_invalid',
    sentence: 'Ein Code hat 4 bis 32 Zeichen: Buchstaben, Ziffern und Bindestriche.',
  },
  { match: 'admin_invite_code_taken', sentence: 'Diesen Code gibt es schon. Bitte wähle einen anderen.' },
  { match: 'admin_invite_unavailable', sentence: 'Diesen Einladungscode gibt es nicht mehr.' },
  { match: 'admin_member_unavailable', sentence: 'Dieses Mitglied gibt es nicht mehr.' },
  { match: 'admin_ban_self', sentence: 'Du kannst dich nicht selbst sperren.' },
  { match: 'admin_ban_host', sentence: 'Die Gastgeberin kann nicht gesperrt werden.' },
  {
    match: 'admin_ban_last_admin',
    sentence: 'Die letzte Organisatorin kann nicht gesperrt werden.',
  },
  { match: 'admin_ban_reason_too_long', sentence: 'Der Grund darf höchstens 500 Zeichen lang sein.' },
  { match: 'admin_report_unavailable', sentence: 'Diese Meldung gibt es nicht mehr.' },
  { match: 'admin_message_unavailable', sentence: 'Diese Nachricht gibt es nicht mehr.' },
]

/** German sentence for a refusal from the Orga functions. */
export function translateAdminError(message: string): string {
  const m = message.toLowerCase()
  return RULES.find((r) => m.includes(r.match))?.sentence ?? translateProfileError(message)
}

/** The keys `translateAdminError` knows, for tests and parity docs. */
export const ADMIN_ERROR_KEYS = RULES.map((r) => r.match)

// ======================================================================== rows

type BirthdayRow = {
  member_id: string
  name: string
  avatar_path: string | null
  updated_at: string
  city: string
  birth_date: string
  birthday: string
  turning: number
}

type OverviewRow = {
  members_complete: number
  members_new_this_week: number
  members_incomplete: number
  members_banned: number
  reports_open: number
  invites_active: number
  birthdays_today: BirthdayRow[]
  birthdays_this_week: BirthdayRow[]
  next_weekend: {
    id: string
    title: string | null
    volume: number | null
    starts_on: string
    ends_on: string
    location: string
    attendees: number
  } | null
}

type WeekendRow = {
  id: string
  title: string | null
  starts_on: string
  ends_on: string
  location: string
  volume: number | null
  is_active: boolean
  state: WeekendState
  attendees: number
}

type InviteRow = {
  id: string
  code: string
  label: string | null
  max_uses: number
  uses: number
  remaining: number
  expires_at: string | null
  weekend_id: string | null
  weekend_title: string | null
  revoked_at: string | null
  state: InviteState
  created_at: string
  created_by: string | null
  created_by_name: string | null
}

type JoinedRow = {
  member_id: string
  name: string | null
  email: string
  avatar_path: string | null
  updated_at: string | null
  joined_at: string
  completed: boolean
  banned: boolean
}

type InviteDetailRow = InviteRow & {
  joined: JoinedRow[]
  /** Absent from a database before codes could be redeemed. */
  redeemed?: JoinedRow[]
}

type MemberRow = {
  id: string
  name: string | null
  email: string
  avatar_path: string | null
  updated_at: string | null
  city: string | null
  role: 'member' | 'admin'
  is_host: boolean
  hidden: boolean
  completed: boolean
  banned: boolean
  joined_at: string
  connection_count: number
}

type MemberDetailRow = {
  id: string
  email: string
  role: 'member' | 'admin'
  is_host: boolean
  hidden: boolean
  joined_at: string
  terms_accepted_at: string
  invite: { id: string; code: string; label: string | null } | null
  name: string | null
  avatar_path: string | null
  updated_at: string | null
  city: string | null
  birth_date: string | null
  age: number | null
  completed: boolean
  completed_at: string | null
  missing: string[]
  weekend_titles: string[]
  sub_books?: Array<{ title: string; author: string | null }>
  screens?: Array<{ title: string; kind: string | null; tmdb_id: number | null; year: number | null }>
  reading_language?: string | null
  drinks?: string[]
  drink_other?: string | null
  emojis?: string[]
  hobbies?: string[]
  hobby_other?: string | null
  reading_formats?: string[]
  pets?: string[]
  sub_range?: string | null
  sub_count?: number | null
  autobuy_authors?: Array<{ name: string; ol_key: string | null; top_work: string | null }>
  dream_city?: string | null
  /** The Orga reads the book's title, author and her sentence (no cover). */
  recommended_book?: { title: string; author?: string | null; note?: string | null } | null
  job?: string | null
  instagram?: string | null
  goodreads?: string | null
  reado?: string | null
  tiktok?: string | null
  fable?: string | null
  bookie?: string | null
  weekends?: Array<{ id: string; title: string | null; volume: number | null; starts_on: string; ends_on: string; is_active: boolean }>
  genres: Genre[]
  genre_other: string | null
  top_books: Array<{ title: string; author: string | null }>
  hate_books: Array<{ title: string; author: string | null }>
  bio: string | null
  banned: boolean
  banned_at: string | null
  banned_by: string | null
  banned_by_name: string | null
  ban_reason: string | null
  reports: number
  open_reports: number
  connections?: {
    id: string
    name: string | null
    avatar_path: string | null
    updated_at: string | null
    since: string
    volumes: (number | null)[]
    shared_volumes: (number | null)[]
    weekends: string[]
    shared_weekends: string[]
  }[]
}

type ReportRow = {
  id: string
  reason: ReportReason
  note: string | null
  created_at: string
  resolved_at: string | null
  reporter_id: string | null
  reporter_name: string | null
  reported_id: string
  reported_name: string | null
  from_chat: boolean
  resolved_by: string | null
  resolved_by_name: string | null
  reporter_avatar_path: string | null
  reporter_updated_at: string | null
  reported_avatar_path: string | null
  reported_updated_at: string | null
  reported_banned: boolean
  from_post?: boolean
  from_comment?: boolean
  from_message?: boolean
}

type ReportDetailRow = {
  id: string
  reason: ReportReason
  note: string | null
  created_at: string
  from_chat: boolean
  from_post?: boolean
  from_comment?: boolean
  from_message?: boolean
  message?: {
    id: string | null
    excerpt: string | null
    created_at: string | null
    hidden: boolean
    deleted: boolean
    /** A comment in a buddy read's chapter; null once the message is gone, absent from an older database. */
    from_buddy_read?: boolean | null
  } | null
  comment?: {
    id: string | null
    post_id: string | null
    excerpt: string | null
    body: string | null
    created_at: string | null
    edited_at: string | null
    hidden: boolean
    deleted: boolean
  } | null
  post?: {
    id: string | null
    excerpt: string | null
    body: string | null
    visibility: 'all' | 'friends' | null
    created_at: string | null
    edited_at: string | null
    hidden: boolean
    pinned: boolean
    deleted: boolean
    images?: FeedImage[] | null
  } | null
  resolved_at: string | null
  resolved_by: string | null
  resolved_by_name: string | null
  reporter: { id: string; name: string | null; avatar_path: string | null; updated_at: string | null } | null
  reported: {
    id: string
    name: string | null
    avatar_path: string | null
    updated_at: string | null
    banned: boolean
    reports: number
  }
}

type LogRow = {
  id: number
  at: string
  actor_id: string | null
  actor_name: string | null
  action: LogAction
  target_id: string | null
  target_label: string | null
  detail: Record<string, unknown>
}

// =================================================================== the calls

/**
 * The Orga tab (spec 4.6; #23–#26) and the role behind the tab bar. Every call
 * is a database function that refuses anybody but an admin ("Das kann nur die
 * Orga."), and none needs her own profile: the owner's admin account, which
 * never completes one, uses all of it. Writes are logged by the database
 * (`logEntries`). Admins cannot read chats; nothing here returns a message.
 */
export function createAdmin(client: SupabaseClient) {
  const url = (path: string | null | undefined) =>
    path ? avatarPublicUrl(client, path) : null

  const birthday = (b: BirthdayRow): Birthday => ({
    memberId: b.member_id,
    name: b.name,
    avatarUrl: url(b.avatar_path),
    city: b.city,
    birthDate: b.birth_date,
    birthday: b.birthday,
    turning: b.turning,
  })

  const invite = (r: InviteRow): Invite => ({
    id: r.id,
    code: r.code,
    label: r.label,
    maxUses: r.max_uses,
    uses: r.uses,
    remaining: r.remaining,
    expiresAt: r.expires_at,
    weekendId: r.weekend_id,
    weekendTitle: r.weekend_title,
    revokedAt: r.revoked_at,
    state: r.state,
    createdAt: r.created_at,
    createdBy: r.created_by,
    createdByName: r.created_by_name,
  })

  const report = (r: ReportRow): AdminReport => ({
    id: r.id,
    reason: r.reason,
    note: r.note,
    createdAt: r.created_at,
    resolvedAt: r.resolved_at,
    resolvedByName: r.resolved_by_name,
    fromChat: r.from_chat,
    fromPost: r.from_post ?? false,
    fromComment: r.from_comment ?? false,
    fromMessage: r.from_message ?? false,
    reporter: r.reporter_id
      ? { id: r.reporter_id, name: r.reporter_name, avatarUrl: url(r.reporter_avatar_path) }
      : null,
    reported: {
      id: r.reported_id,
      name: r.reported_name,
      avatarUrl: url(r.reported_avatar_path),
      banned: r.reported_banned,
    },
  })

  async function call<T>(fn: string, args?: Record<string, unknown>): Promise<Loaded<T>> {
    const { data, error } = await client.rpc(fn, args)
    if (error) return failed(translateAdminError(error.message))
    return loaded(data as T)
  }

  async function act(fn: string, args?: Record<string, unknown>): Promise<Done> {
    const { error } = await client.rpc(fn, args)
    return error ? refusedWith(translateAdminError(error.message)) : done()
  }

  return {
    // ---------------------------------------------------------------- role

    /** Whether the signed-in member sees the Orga tab and is the host. For anyone signed in. */
    async myRole(): Promise<Loaded<MyRole>> {
      const { data, error } = await client
        .rpc('my_role')
        .single<{ is_admin: boolean; is_host: boolean }>()
      if (error || !data) return failed(translateAdminError(error?.message ?? ''))
      return loaded({ isAdmin: data.is_admin, isHost: data.is_host })
    },

    // ------------------------------------------------------------ overview

    async overview(): Promise<Loaded<Overview>> {
      const result = await call<OverviewRow>('admin_overview')
      if (result.error !== null) return result
      const o = result.data
      return loaded({
        membersComplete: o.members_complete,
        membersNewThisWeek: o.members_new_this_week,
        membersIncomplete: o.members_incomplete,
        membersBanned: o.members_banned,
        reportsOpen: o.reports_open,
        invitesActive: o.invites_active,
        birthdaysToday: o.birthdays_today.map(birthday),
        birthdaysThisWeek: o.birthdays_this_week.map(birthday),
        nextWeekend: o.next_weekend
          ? {
              id: o.next_weekend.id,
              title: o.next_weekend.title,
              volume: o.next_weekend.volume,
              startsOn: o.next_weekend.starts_on,
              endsOn: o.next_weekend.ends_on,
              location: o.next_weekend.location,
              attendees: o.next_weekend.attendees,
            }
          : null,
      })
    },

    /** The numbers about groups and buddy reads: counts only. */
    async groupStats(): Promise<Loaded<GroupStats>> {
      const result = await call<GroupStatsRow>('admin_group_stats')
      if (result.error !== null) return result
      const s = result.data
      return loaded({
        groups: s.groups,
        groupsLast30Days: s.groups_last_30_days,
        buddyReadsStarted: s.buddy_reads_started,
        buddyReadsFinished: s.buddy_reads_finished,
        communities: s.communities,
        communitiesLast30Days: s.communities_last_30_days,
        communityMembers: s.community_members,
      })
    },

    /**
     * Birthdays between `from` and `to` (ISO dates, inclusive, at most a year,
     * across a new year too), soonest first. Complete members who are not banned.
     */
    async birthdays(from: string, to: string): Promise<Loaded<Birthday[]>> {
      const result = await call<BirthdayRow[]>('admin_birthdays', { p_from: from, p_to: to })
      return result.error !== null ? result : loaded(result.data.map(birthday))
    },

    // ------------------------------------------------------------ weekends

    /** Every weekend: upcoming (soonest first), past (newest first), retired; with attendee counts. */
    async weekends(): Promise<Loaded<AdminWeekend[]>> {
      const result = await call<WeekendRow[]>('admin_weekends')
      if (result.error !== null) return result
      return loaded(
        result.data.map((w) => ({
          id: w.id,
          title: w.title,
          startsOn: w.starts_on,
          endsOn: w.ends_on,
          location: w.location,
          volume: w.volume,
          isActive: w.is_active,
          state: w.state,
          attendees: w.attendees,
        })),
      )
    },

    /** Creates (no `id`) or changes a weekend; resolves to its id. Retire with `isActive: false`. */
    saveWeekend(w: WeekendInput): Promise<Loaded<string>> {
      return call<string>('admin_save_weekend', {
        p_id: w.id ?? null,
        p_starts_on: w.startsOn,
        p_ends_on: w.endsOn,
        p_location: w.location,
        p_is_active: w.isActive,
        p_volume: w.volume ?? null,
        p_title: w.title ?? null,
      })
    },

    /** What deleting the weekend would take with it: its codes and the members who have it. */
    async weekendDeleteImpact(weekendId: string): Promise<Loaded<WeekendDeleteImpact>> {
      const result = await call<Array<{ volume: number | null; invite_codes: number; members: number; is_active: boolean }>>(
        'admin_weekend_delete_impact',
        { p_id: weekendId },
      )
      if (result.error !== null) return result
      const r = result.data[0]
      if (!r) return failed(translateAdminError('admin_weekend_unavailable'))
      return loaded({ volume: r.volume, inviteCodes: r.invite_codes, members: r.members, isActive: r.is_active })
    },

    /** Deletes a RETIRED weekend for good (codes and links with it); its Volume number is free again. */
    deleteWeekend(weekendId: string): Promise<Done> {
      return act('admin_delete_weekend', { p_id: weekendId })
    },

    /** Who is linked to a weekend (not banned), by name; `completed` false for one still in the wizard. */
    async weekendAttendees(weekendId: string): Promise<Loaded<Attendee[]>> {
      const result = await call<
        Array<{
          member_id: string
          name: string | null
          avatar_path: string | null
          updated_at: string
          city: string | null
          completed: boolean
        }>
      >('admin_weekend_attendees', { p_id: weekendId })
      if (result.error !== null) return result
      return loaded(
        result.data.map((a) => ({
          memberId: a.member_id,
          name: a.name,
          avatarUrl: url(a.avatar_path),
          city: a.city,
          completed: a.completed,
        })),
      )
    },

    // -------------------------------------------------------- invite codes

    /** Every code, active ones first, newest first, with usage, expiry, weekend and state. */
    async invites(): Promise<Loaded<Invite[]>> {
      const result = await call<InviteRow[]>('admin_invites')
      return result.error !== null ? result : loaded(result.data.map(invite))
    },

    /** One code, who joined with it and who redeemed it (newest first). */
    async invite(id: string): Promise<Loaded<InviteDetail>> {
      const result = await call<InviteDetailRow>('admin_invite', { p_id: id })
      if (result.error !== null) return result
      const r = result.data
      const joined = (j: JoinedRow): InviteJoined => ({
        memberId: j.member_id,
        name: j.name,
        email: j.email,
        avatarUrl: url(j.avatar_path),
        joinedAt: j.joined_at,
        completed: j.completed,
        banned: j.banned,
      })
      return loaded({ ...invite(r), joined: r.joined.map(joined), redeemed: (r.redeemed ?? []).map(joined) })
    },

    /** Makes a code (her own or a readable generated one); resolves to its id and code. */
    async createInvite(input: NewInvite): Promise<Loaded<{ id: string; code: string }>> {
      const { data, error } = await client
        .rpc('admin_create_invite', {
          p_label: input.label ?? null,
          p_max_uses: input.maxUses,
          p_expires_at: input.expiresAt ?? null,
          p_weekend_id: input.weekendId ?? null,
          p_code: input.code ?? null,
        })
        .single<{ id: string; code: string }>()
      if (error || !data) return failed(translateAdminError(error?.message ?? ''))
      return loaded({ id: data.id, code: data.code })
    },

    /** Withdraws a code: nobody signs up with it any more; who joined stays. Idempotent. */
    revokeInvite(id: string): Promise<Done> {
      return act('admin_revoke_invite', { p_id: id })
    },

    // ------------------------------------------------------------- members

    /** The member list: a filter and a search in name, address and city; by name. */
    async members(
      { search = null, filter = 'all' }: { search?: string | null; filter?: MemberFilter } = {},
    ): Promise<Loaded<AdminMemberRow[]>> {
      const result = await call<MemberRow[]>('admin_members', { p_search: search, p_filter: filter })
      if (result.error !== null) return result
      return loaded(
        result.data.map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          avatarUrl: url(m.avatar_path),
          city: m.city,
          role: m.role,
          isHost: m.is_host,
          completed: m.completed,
          banned: m.banned,
          joinedAt: m.joined_at,
          hidden: m.hidden === true,
          connectionCount: m.connection_count ?? 0,
        })),
      )
    },

    /** One member: account, profile, ban, reports about her. */
    async member(id: string): Promise<Loaded<AdminMember>> {
      const result = await call<MemberDetailRow>('admin_member', { p_id: id })
      if (result.error !== null) return result
      const m = result.data
      return loaded({
        id: m.id,
        email: m.email,
        role: m.role,
        isHost: m.is_host,
        hidden: m.hidden === true,
        joinedAt: m.joined_at,
        termsAcceptedAt: m.terms_accepted_at,
        invite: m.invite,
        name: m.name,
        avatarUrl: url(m.avatar_path),
        city: m.city,
        birthDate: m.birth_date,
        age: m.age,
        completed: m.completed,
        completedAt: m.completed_at,
        missing: m.missing,
        weekendTitles: m.weekend_titles,
        more: moreFromRow(m),
        job: m.job ?? null,
        handles: {
          instagram: m.instagram ?? null,
          goodreads: m.goodreads ?? null,
          reado: m.reado ?? null,
          tiktok: m.tiktok ?? null,
          fable: m.fable ?? null,
          bookie: m.bookie ?? null,
        },
        weekends: (m.weekends ?? []).map((w) => ({
          id: w.id,
          title: w.title,
          volume: w.volume,
          startsOn: w.starts_on,
          endsOn: w.ends_on,
          isActive: w.is_active,
        })),
        genres: m.genres,
        genreOther: m.genre_other,
        topBooks: m.top_books.map((b) => ({ title: b.title, author: b.author ?? null })),
        hateBooks: m.hate_books.map((b) => ({ title: b.title, author: b.author ?? null })),
        bio: m.bio,
        banned: m.banned,
        bannedAt: m.banned_at,
        bannedBy: m.banned_by,
        bannedByName: m.banned_by_name,
        banReason: m.ban_reason,
        reports: m.reports,
        openReports: m.open_reports,
        connections: (m.connections ?? []).map((c) => ({
          id: c.id,
          name: c.name,
          avatarUrl: url(c.avatar_path),
          since: c.since,
          volumes: c.volumes,
          sharedVolumes: c.shared_volumes,
          weekends: c.weekends,
          sharedWeekends: c.shared_weekends,
        })),
      })
    },

    /**
     * Bans a member ("Sperren"): locked, invisible to everyone at once, signed
     * out, her address blocked; nothing is deleted. Not herself, not the host.
     * Idempotent.
     */
    ban(memberId: string, reason?: string | null): Promise<Done> {
      return act('ban_member', { p_member: memberId, p_reason: reason ?? null })
    },

    /** Lifts a ban: everything is back, she may sign in again. Idempotent. */
    unban(memberId: string): Promise<Done> {
      return act('unban_member', { p_member: memberId })
    },

    /**
     * Links a member to an active weekend (Orga → Mitglied). Idempotent: she
     * already has it, nothing changes and nothing is logged. Logged otherwise.
     */
    addMemberWeekend(memberId: string, weekendId: string): Promise<Done> {
      return act('admin_add_member_weekend', { p_member: memberId, p_weekend: weekendId })
    },

    /**
     * Unlinks a member from a weekend (retired ones too); her last one may go,
     * a weekend is not required. Idempotent, logged when it changed something.
     */
    removeMemberWeekend(memberId: string, weekendId: string): Promise<Done> {
      return act('admin_remove_member_weekend', { p_member: memberId, p_weekend: weekendId })
    },

    // ------------------------------------------------------------- reports

    /** The queue: open reports newest first, resolved ones too with `includeResolved`. */
    async reports({ includeResolved = false }: { includeResolved?: boolean } = {}): Promise<Loaded<AdminReport[]>> {
      const result = await call<ReportRow[]>('admin_reports', { p_include_resolved: includeResolved })
      return result.error !== null ? result : loaded(result.data.map(report))
    },

    /** One report: reason, note, whether it came from a chat (never the chat), both members. */
    async report(id: string): Promise<Loaded<AdminReportDetail>> {
      const result = await call<ReportDetailRow>('admin_report', { p_id: id })
      if (result.error !== null) return result
      const r = result.data
      return loaded({
        id: r.id,
        reason: r.reason,
        note: r.note,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at,
        resolvedBy: r.resolved_by,
        resolvedByName: r.resolved_by_name,
        fromChat: r.from_chat,
        fromPost: r.from_post ?? false,
        fromComment: r.from_comment ?? false,
        fromMessage: r.from_message ?? false,
        message: r.message
          ? {
              id: r.message.id,
              excerpt: r.message.excerpt,
              fromBuddyRead: r.message.from_buddy_read ?? BUDDY_READ_EXCERPT.test(r.message.excerpt ?? ''),
              createdAt: r.message.created_at,
              hidden: r.message.hidden,
              deleted: r.message.deleted,
            }
          : null,
        comment: r.comment
          ? {
              id: r.comment.id,
              postId: r.comment.post_id,
              excerpt: r.comment.excerpt,
              body: r.comment.body,
              createdAt: r.comment.created_at,
              editedAt: r.comment.edited_at,
              hidden: r.comment.hidden,
              deleted: r.comment.deleted,
            }
          : null,
        post: r.post
          ? {
              id: r.post.id,
              excerpt: r.post.excerpt,
              body: r.post.body,
              visibility: r.post.visibility,
              createdAt: r.post.created_at,
              editedAt: r.post.edited_at,
              hidden: r.post.hidden,
              pinned: r.post.pinned,
              deleted: r.post.deleted,
              images: toFeedImages(r.post.images),
            }
          : null,
        reporter: r.reporter
          ? { id: r.reporter.id, name: r.reporter.name, avatarUrl: url(r.reporter.avatar_path) }
          : null,
        reported: {
          id: r.reported.id,
          name: r.reported.name,
          avatarUrl: url(r.reported.avatar_path),
          banned: r.reported.banned,
        },
        reportedReports: r.reported.reports,
      })
    },

    /** Hides the group message a report is about (D7): everybody but its author reads „Von der Orga ausgeblendet.“. Logged. */
    hideMessage(id: string): Promise<Done> {
      return act('admin_hide_message', { p_id: id })
    },

    /** Shows it again. Logged. */
    unhideMessage(id: string): Promise<Done> {
      return act('admin_unhide_message', { p_id: id })
    },

    /** Marks a report done. Idempotent. */
    resolveReport(id: string): Promise<Done> {
      return act('admin_resolve_report', { p_id: id })
    },

    // ----------------------------------------------------------- Protokoll

    /** How often the sign-in mail has had trouble since midnight (Berlin): Brevo took over, nobody could send. */
    async mailStatus(): Promise<Loaded<MailStatus>> {
      const result = await call<{ fallback_today: number; failed_today: number }>('admin_mail_status')
      if (result.error !== null) return result
      return loaded({ fallbackToday: result.data.fallback_today, failedToday: result.data.failed_today })
    },

    /** The Protokoll, newest first: `limit` lines (default 50) older than `before` (ISO). */
    async logEntries(
      { limit = LOG_PAGE, before = null }: { limit?: number; before?: string | null } = {},
    ): Promise<Loaded<LogEntry[]>> {
      const result = await call<LogRow[]>('admin_log_entries', { p_limit: limit, p_before: before })
      if (result.error !== null) return result
      return loaded(
        result.data.map((l) => ({
          id: l.id,
          at: l.at,
          actorId: l.actor_id,
          actorName: l.actor_name,
          action: l.action,
          targetId: l.target_id,
          targetLabel: l.target_label,
          detail: l.detail,
        })),
      )
    },
  }
}

export type Admin = ReturnType<typeof createAdmin>
