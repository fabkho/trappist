<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { activityLabel } from '~/components/inbox/time'
import { genreNames } from '~/copy/genres'
import { inbox as copy } from '~/copy/inbox'
import { member as memberCopy } from '~/copy/member'
import { DELETED_MEMBER_NAME } from '~/data/chat'
import type { Book } from '~/data/profile'
import { createMembers, type MapMember, type MemberProfile } from '~/data/members'
import { useInboxStore } from '~/stores/inbox'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'
import CAvatar from '../ui/CAvatar.vue'
import CButton from '../ui/CButton.vue'
import CCover from '../ui/CCover.vue'
import CAmbient from '../ui/CAmbient.vue'
import CIcon from '../ui/CIcon.vue'
import CEmptyState from '../ui/CEmptyState.vue'
import { answerDemo, isDemoRequest, withDemoRequests } from '../demo'
import { reasonsBetween, summary, type Reason, type Side } from '../../b/kit/reasons'

// Friends in layout C: Libellus' Home (`pages/index.vue`). The header (CTabsLayout) carries the
// mono date eyebrow over the greeting; under it what matters now, in Libellus' order:
//
// 1. "Wartet auf dich" — the first request as Home's Currently reading card: a raised card lit
//    by the cover of the book the two share (UiAmbient), her face, "möchte dich kennenlernen",
//    what connects you (`reasonsBetween`) with that cover, and Annehmen / Ablehnen as Libellus'
//    pills. Everybody else who asked follows as rows, answered right there.
// 2. "Ungelesen" as Home's tally: the label, the tick marks and the figure between hairlines,
//    opening the newest unread conversation.
// 3. The conversations as Libellus rows (face, name, the last line, the time, a lamp dot).
// 4. The requests she sent, as one row of faces that opens.
// 5. "Vielleicht passt ihr zusammen" as Home's Want to read shelf: a sideways row of the books
//    you have in common, each with her face on it.
//
// The logic is pages/inbox/index.vue's, with layout B's data work for the reasons and the
// suggestions (design-variants/b/pages/BFriendsPage.vue); only the presentation is Libellus'.
const store = useInboxStore()
const session = useSessionStore()
const profile = useProfileStore()
const route = useRoute()
const router = useRouter()

const memberId = computed(() => session.user?.id ?? profile.profile?.id ?? null)

// Coming here (from another tab, back from a chat) shows what is already known and reads again
// quietly; a profile that is only just completed opens it too.
watch(
  [memberId, () => profile.isComplete],
  ([id, complete]) => {
    if (id && complete) void store.open(id)
  },
  { immediate: true },
)

// The sheet answers requests too (Annehmen in it): when it closes, read again.
watch(
  () => route.query.mitglied,
  (now, before) => {
    if (before && !now) void store.load()
  },
)

function openMember(id: string | null) {
  if (!id) return
  void router.replace({ query: { ...route.query, mitglied: id } })
}

const latest = computed(() => {
  const row = store.latestUnread
  return row?.lastMessage ? { name: row.name, time: activityLabel(row.lastMessage.at) } : null
})
/** Her first name; "Gelöschtes Mitglied" (#21) is no name and stays whole. */
const shortName = (name: string) => (name === DELETED_MEMBER_NAME ? name : (name.split(' ')[0] ?? name))

const loading = computed(() => store.isEmpty && (store.status === 'idle' || store.status === 'loading'))
const failed = computed(() => store.isEmpty && store.status === 'error')
const empty = computed(() => store.isEmpty && store.status === 'ready' && !incoming.value.length)
const content = computed(() => !store.isEmpty || incoming.value.length > 0)

// ------------------------------------------------------- conversations (rows)

/** The preview line, worded as InboxConversationTile words it ("Du: " for her own). */
function preview(conversation: (typeof store.conversations)[number]): string {
  const last = conversation.lastMessage
  if (!last) return copy.conversations.noMessages
  return last.mine && last.kind !== 'system' ? `${copy.conversations.mine}${last.preview}` : last.preview
}
const time = (conversation: (typeof store.conversations)[number]) =>
  conversation.lastMessage ? activityLabel(conversation.lastMessage.at) : ''
/** A conversation the accept has only just opened has no id yet and cannot be opened. */
const openable = (conversation: (typeof store.conversations)[number]) =>
  !conversation.pending && conversation.conversationId !== ''
const conversationLabel = (conversation: (typeof store.conversations)[number]) =>
  `${copy.conversations.open(conversation.isHost ? `${conversation.name}, ${memberCopy.host}` : conversation.name)}${
    conversation.unread ? `, ${copy.conversations.unread(conversation.unread)}` : ''
  }`

/** The figure leads to the newest unread conversation, when there is one to open. */
const newestUnread = computed(() => {
  const row = store.latestUnread
  return row && openable(row) ? `/inbox/${row.conversationId}` : undefined
})

// --------------------------------------------------------------- sent requests

const sentOpen = ref(false)
watch(
  () => store.outgoing.length,
  (count) => {
    if (!count) sentOpen.value = false
  },
)

// ------------------------------------------- "Was euch verbindet" and suggestions

const backend = useBackend()
const members = backend ? createMembers(backend) : null

/** My side of a reason, from my own profile (as CProfileBody builds it). */
const me = computed<Side | null>(() => {
  const mine = profile.profile
  if (!mine?.isComplete) return null
  return {
    weekends: mine.weekends.map((weekend) => weekend.title),
    genres: genreNames(mine.genres, mine.genreOther),
    top: mine.topBooks,
    hate: mine.hateBooks,
    sub: mine.more.subBooks,
    more: mine.more,
    city: mine.city,
  }
})

const sideOf = (her: MemberProfile): Side => ({
  weekends: her.weekendTitles,
  genres: genreNames(her.genres, her.genreOther),
  top: her.topBooks,
  hate: her.hateBooks,
  sub: her.more.subBooks,
  more: her.more,
  city: her.city,
})

// The requests waiting for her, with the picker's two demo requests ahead when it is on (c/demo.ts).
const incoming = computed(() => withDemoRequests(store.incoming))
const firstRequest = computed(() => incoming.value[0] ?? null)
const restRequests = computed(() => incoming.value.slice(1))
function accept(connectionId: string) {
  if (isDemoRequest(connectionId)) answerDemo(connectionId)
  else void store.accept(connectionId)
}
function decline(connectionId: string) {
  if (isDemoRequest(connectionId)) answerDemo(connectionId)
  else void store.decline(connectionId)
}

const herProfile = ref<MemberProfile | null>(null)
watch(
  () => firstRequest.value?.memberId ?? null,
  async (id) => {
    herProfile.value = null
    if (!id || !members) return
    const result = await members.getMemberProfile(id)
    if (result.error === null && firstRequest.value?.memberId === id) herProfile.value = result.data
  },
  { immediate: true },
)

const heroReasons = computed(() => {
  const mine = me.value
  const her = herProfile.value
  return mine && her ? reasonsBetween(mine, sideOf(her)).slice(0, 3) : []
})
const heroShared = computed(() => summary(heroReasons.value))

/** The title set in the serif inside a reason: the sentence split before the book. */
function splitBook(text: string, book: Book | null): { lead: string; book: string | null; tail: string } {
  if (!book) return { lead: text, book: null, tail: '' }
  const at = text.indexOf(book.title)
  if (at < 0) return { lead: text, book: null, tail: '' }
  return { lead: text.slice(0, at), book: book.title, tail: text.slice(at + book.title.length) }
}
const heroLead = computed(() =>
  heroShared.value ? splitBook(heroShared.value.lead, heroReasons.value[0]?.book ?? null) : null,
)

// --- suggestions -------------------------------------------------------------

type Suggestion = { member: MapMember; reasons: Reason[]; book: Book | null }

/** Everybody already in her inbox, and she herself: no suggestion for them. */
const known = computed(() => {
  const ids = new Set<string>()
  if (memberId.value) ids.add(memberId.value)
  for (const request of incoming.value) ids.add(request.memberId)
  for (const request of store.outgoing) ids.add(request.memberId)
  for (const conversation of store.conversations) if (conversation.memberId) ids.add(conversation.memberId)
  return ids
})

const found = ref<Suggestion[]>([])
const suggestions = computed(() => found.value.filter((one) => !known.value.has(one.member.id)).slice(0, 6))

let started = false
async function loadSuggestions() {
  const mine = me.value
  if (!members || !mine) return
  const list = await members.listMapMembers()
  if (list.error !== null) return
  const candidates = list.data.filter((m) => !m.isMe && !m.isHost && !known.value.has(m.id)).slice(0, 10)
  const profiles = await Promise.all(candidates.map((m) => members.getMemberProfile(m.id)))
  const picked: Suggestion[] = []
  candidates.forEach((m, index) => {
    const result = profiles[index]
    if (!result || result.error !== null) return
    const reasons = reasonsBetween(mine, sideOf(result.data))
    // The cover on her card: the book you share, or — where what you share is a weekend or a
    // genre — the first book she loves, so the shelf is covers all the way, as Home's is.
    if (reasons.length) {
      picked.push({ member: m, reasons, book: reasons.find((r) => r.book)?.book ?? result.data.topBooks[0] ?? null })
    }
  })
  // Most in common first; between two of the same, the one with a book to show.
  picked.sort((a, b) => b.reasons.length - a.reasons.length || Number(!!b.book) - Number(!!a.book))
  found.value = picked
}
watch(
  [() => !!me.value, () => store.status],
  ([ready, status]) => {
    if (!ready || status !== 'ready' || started) return
    started = true
    void loadSuggestions()
  },
  { immediate: true },
)

/** "liebt auch Emma" — the first reason worded about her, for the shelf's caption. */
const ALSO: [RegExp, string][] = [
  [/^Ihr liebt beide (.+)$/, 'liebt auch'],
  [/^Ihr wart beide bei (.+)$/, 'war auch bei'],
  [/^Ihr mögt beide (.+)$/, 'mag auch'],
  [/^Ihr lest beide gern (.+)$/, 'liest auch gern'],
  [/^Ihr schaut beide (.+)$/, 'schaut auch'],
  [/^Ihr könnt beide mit (.+) nichts anfangen$/, 'mag auch nicht'],
  [/^Bei euch beiden liegt (.+) ungelesen$/, 'auch ungelesen:'],
]
function alsoLine(reasons: Reason[]): { lead: string; em: string | null } {
  for (const reason of reasons) {
    for (const [pattern, lead] of ALSO) {
      const hit = reason.text.match(pattern)
      if (hit) return { lead, em: hit[1] ?? null }
    }
  }
  return { lead: reasons[0]?.text ?? '', em: null }
}
</script>

<template>
  <div>
    <ShellGate kind="inbox">
      <InboxSkeleton v-if="loading" />

      <div v-else-if="failed" class="flex flex-col gap-md">
        <ErrorBanner data-testid="inbox.error">{{ store.error ?? copy.loadFailed }}</ErrorBanner>
        <CButton tone="secondary" size="md" data-testid="inbox.retry" @click="store.load()">{{ copy.retry }}</CButton>
      </div>

      <div v-else-if="empty" class="pt-xl" data-testid="inbox.empty">
        <CEmptyState screen="inbox" :title="copy.empty.title" :text="copy.empty.text">
          <CButton size="md" data-testid="inbox.toMap" @click="navigateTo('/karte')">{{ copy.empty.toMap }}</CButton>
        </CEmptyState>
      </div>

      <div v-else-if="content" class="flex flex-col gap-lg" data-testid="inbox.content">
        <ErrorBanner v-if="store.actionError" data-testid="inbox.actionError">{{ store.actionError }}</ErrorBanner>
        <!-- Push notifications, asked once after her first request or message (#18). -->
        <InboxPushPrompt />

        <!-- 1 · The one thing that waits: her first request, on a card lit by the book you share. -->
        <section v-if="firstRequest" data-testid="inbox.incoming">
          <div class="flex h-(--size-touch) items-center justify-between">
            <h2 class="eyebrow">Wartet auf dich</h2>
            <span class="eyebrow text-ink-faint">{{ incoming.length }}</span>
          </div>

          <article
            class="relative flex flex-col overflow-hidden rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
            data-testid="inbox.request"
            :data-member-id="firstRequest.memberId"
          >
            <CAmbient :title="heroShared?.book?.title ?? firstRequest.name" shape="card" />

            <div class="relative flex gap-md">
              <button
                type="button"
                class="shrink-0"
                :aria-label="copy.requests.openSheet(firstRequest.name)"
                data-testid="inbox.requestMember"
                @click="openMember(firstRequest.memberId)"
              >
                <CAvatar
                  :member-id="firstRequest.memberId"
                  :name="firstRequest.name"
                  :photo="firstRequest.avatarUrl ?? undefined"
                  size="xl"
                />
              </button>
              <div class="flex min-w-0 flex-1 flex-col gap-xxs pt-xxs">
                <span class="flex min-w-0 items-center gap-xs">
                  <span class="truncate text-book-title" data-testid="inbox.requestName">{{ firstRequest.name }}</span>
                  <MemberHostBadge v-if="firstRequest.isHost" />
                </span>
                <span class="truncate text-body text-ink-muted">möchte dich kennenlernen</span>
                <span v-if="firstRequest.city" class="figures truncate text-meta text-ink-faint">{{ firstRequest.city }}</span>
              </div>
            </div>

            <div v-if="heroShared && heroLead" class="relative mt-md flex items-center gap-ms">
              <CCover
                v-if="heroShared.book"
                :title="heroShared.book.title"
                :author="heroShared.book.author"
                size="sm"
                decorative
              />
              <p class="flex min-w-0 flex-col gap-xxs">
                <span class="eyebrow">Was euch verbindet</span>
                <span class="text-subhead text-ink">
                  {{ heroLead.lead
                  }}<span v-if="heroLead.book" class="book-title">{{ heroLead.book }}</span>{{ heroLead.tail }}
                </span>
                <span v-if="heroShared.more" class="text-caption text-ink-faint">{{ heroShared.more }}</span>
              </p>
            </div>

            <div class="relative mt-md flex items-center justify-end gap-sm">
              <CButton tone="plain" size="sm" data-testid="inbox.decline" @click="decline(firstRequest.connectionId)">
                {{ copy.requests.decline }}
              </CButton>
              <CButton size="sm" data-testid="inbox.accept" @click="accept(firstRequest.connectionId)">
                <CIcon name="check" :size="15" bold />
                {{ copy.requests.accept }}
              </CButton>
            </div>
          </article>

          <!-- Everybody else who asked: rows under the card, answered right there. -->
          <ul v-if="restRequests.length" class="mt-ms flex flex-col">
            <li
              v-for="request in restRequests"
              :key="request.connectionId"
              class="row flex items-center gap-ms py-ms"
              data-testid="inbox.request"
              :data-member-id="request.memberId"
            >
              <button
                type="button"
                class="shrink-0"
                :aria-label="copy.requests.openSheet(request.name)"
                data-testid="inbox.requestMember"
                @click="openMember(request.memberId)"
              >
                <CAvatar :member-id="request.memberId" :name="request.name" :photo="request.avatarUrl ?? undefined" size="lg" />
              </button>
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-body font-medium" data-testid="inbox.requestName">{{ request.name }}</span>
                <span class="truncate text-caption text-ink-faint">{{ request.city }} · möchte dich kennenlernen</span>
              </span>
              <span class="flex shrink-0 items-center gap-xs">
                <CButton tone="plain" size="sm" data-testid="inbox.decline" @click="decline(request.connectionId)">
                  {{ copy.requests.decline }}
                </CButton>
                <CButton tone="quiet" size="sm" data-testid="inbox.accept" @click="accept(request.connectionId)">
                  {{ copy.requests.accept }}
                </CButton>
              </span>
            </li>
          </ul>
        </section>

        <!-- 2 · What is unread, as Home's tally. -->
        <component
          :is="newestUnread ? 'NuxtLink' : 'section'"
          v-if="store.unreadTotal > 0"
          :to="newestUnread"
          class="-mx-sm flex items-center justify-between gap-md border-y-(length:--stroke-hairline) border-hairline-strong px-sm py-ms"
          :class="newestUnread && 'active:bg-fill-strong'"
          data-testid="inbox.unread"
        >
          <span class="flex min-w-0 flex-col gap-ms">
            <!-- The tally's own label, as Home writes "Read in 2026": the word, not the sentence. -->
            <span class="text-body text-ink-muted">Ungelesen</span>
            <span class="ticks" aria-hidden="true">
              <span v-for="n in Math.min(store.unreadTotal, 20)" :key="n" class="tick" :class="{ fifth: n % 5 === 0 }" />
            </span>
            <span v-if="latest" class="figures truncate text-meta text-ink-faint">
              {{ copy.summary.unreadFrom(shortName(latest.name), latest.time) }}
            </span>
          </span>
          <span class="flex shrink-0 items-center gap-xs">
            <span class="text-figure tabular-nums text-ink">{{ store.unreadTotal }}</span>
            <CIcon v-if="newestUnread" name="chevron" :size="15" class="text-ink-ghost" />
          </span>
        </component>

        <!-- 3 · The conversations, as Libellus rows. -->
        <section data-testid="inbox.conversations">
          <div class="flex h-(--size-touch) items-center justify-between">
            <h2 class="eyebrow">{{ copy.conversations.heading }}</h2>
            <span class="eyebrow text-ink-faint">{{ store.conversations.length }}</span>
          </div>

          <ul v-if="store.conversations.length" class="flex flex-col">
            <!-- A member who left (#21) has no id any more: her conversation is keyed by its own. -->
            <li
              v-for="conversation in store.conversations"
              :key="conversation.memberId ?? `departed:${conversation.conversationId}`"
              class="row relative flex items-center gap-ms py-ms"
              data-testid="inbox.conversation"
              :data-conversation-id="conversation.conversationId"
              :data-member-id="conversation.memberId"
              :data-unread="conversation.unread"
              :data-departed="conversation.departed || undefined"
              :aria-busy="conversation.pending || undefined"
            >
              <span v-if="conversation.departed" class="shrink-0" data-testid="inbox.conversationAvatar">
                <CAvatar :member-id="null" :name="conversation.name" size="lg" />
              </span>
              <button
                v-else
                type="button"
                class="relative z-10 shrink-0"
                :aria-label="copy.requests.openSheet(conversation.name)"
                data-testid="inbox.conversationAvatar"
                @click="openMember(conversation.memberId)"
              >
                <CAvatar
                  :member-id="conversation.memberId"
                  :name="conversation.name"
                  :photo="conversation.avatarUrl ?? undefined"
                  size="lg"
                />
              </button>

              <span class="flex min-w-0 flex-1 flex-col">
                <span class="flex min-w-0 items-center gap-xs">
                  <NuxtLink
                    v-if="openable(conversation)"
                    :to="`/inbox/${conversation.conversationId}`"
                    class="link truncate text-body font-medium text-ink"
                    :aria-label="conversationLabel(conversation)"
                    data-testid="inbox.conversationLink"
                  >
                    {{ conversation.name }}
                  </NuxtLink>
                  <span v-else class="truncate text-body font-medium" data-testid="inbox.conversationName">
                    {{ conversation.name }}
                  </span>
                  <MemberHostBadge v-if="conversation.isHost && !conversation.departed" />
                </span>
                <span
                  class="truncate text-caption"
                  :class="conversation.unread ? 'font-medium text-ink' : 'text-ink-faint'"
                  data-testid="inbox.conversationPreview"
                >
                  {{ preview(conversation) }}
                </span>
              </span>

              <span class="flex shrink-0 items-center gap-sm self-start pt-xs">
                <span class="figures text-meta text-ink-faint" data-testid="inbox.conversationTime">{{ time(conversation) }}</span>
                <span v-if="conversation.unread" class="unread" data-testid="inbox.unreadBadge" aria-hidden="true" />
              </span>
            </li>

            <!-- 4 · Everything she asked for herself: one row of faces that opens. -->
            <li v-if="store.outgoing.length" class="row">
              <button
                type="button"
                class="flex w-full items-center gap-ms py-ms text-left"
                data-testid="inbox.outgoing"
                :aria-expanded="sentOpen"
                @click="sentOpen = !sentOpen"
              >
                <span class="stack flex shrink-0">
                  <CAvatar
                    v-for="request in store.outgoing.slice(0, 3)"
                    :key="request.connectionId"
                    :member-id="request.memberId"
                    :name="request.name"
                    :photo="request.avatarUrl ?? undefined"
                    size="md"
                  />
                </span>
                <span class="min-w-0 flex-1 truncate text-body text-ink-muted">{{ copy.requests.outgoing }}</span>
                <span class="figures shrink-0 text-caption text-ink-faint">{{ store.outgoing.length }}</span>
                <CIcon name="chevron" :size="15" bold class="chev -mr-xs text-ink-ghost" :class="sentOpen && 'rotate-90'" />
              </button>
            </li>
          </ul>

          <p v-else class="flex flex-col gap-xxs py-sm" data-testid="inbox.noConversations">
            <span class="book-title text-callout">{{ copy.conversations.none }}</span>
            <span class="text-subhead text-ink-muted">{{ copy.conversations.noneText }}</span>
          </p>

          <!-- The sent requests, opened: each one can be taken back here. They unfold (the rows
               grow from nothing, Libellus' quiet ease) and fold again; closed they are inert. -->
          <div v-if="store.outgoing.length" class="unfold" :class="sentOpen && 'unfold--open'" :inert="!sentOpen" data-testid="inbox.sentList">
            <div class="unfold__inner">
              <ul class="flex flex-col pl-ml">
                <li
                  v-for="request in store.outgoing"
                  :key="request.connectionId"
                  class="row flex items-center gap-ms py-ms"
                  data-testid="inbox.sent"
                  :data-member-id="request.memberId"
                >
                  <button
                    type="button"
                    class="shrink-0"
                    :aria-label="copy.requests.openSheet(request.name)"
                    data-testid="inbox.sentMember"
                    @click="openMember(request.memberId)"
                  >
                    <CAvatar :member-id="request.memberId" :name="request.name" :photo="request.avatarUrl ?? undefined" size="md" />
                  </button>
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span class="truncate text-body" data-testid="inbox.sentName">{{ request.name }}</span>
                    <span class="truncate text-caption text-ink-faint">{{ request.city }}</span>
                  </span>
                  <span v-if="store.confirmingWithdraw !== request.connectionId" class="shrink-0">
                    <CButton
                      tone="plain"
                      size="sm"
                      :aria-label="copy.requests.sentLabel(request.name)"
                      data-testid="inbox.sentButton"
                      @click="store.askWithdraw(request.connectionId)"
                    >
                      {{ copy.requests.withdraw }}
                    </CButton>
                  </span>
                  <span v-else class="flex shrink-0 items-center gap-xs" role="group" :aria-label="copy.requests.withdrawAsk">
                    <span class="text-caption text-ink-muted" data-testid="inbox.withdrawAsk">{{ copy.requests.withdrawAsk }}</span>
                    <CButton tone="plain" size="sm" data-testid="inbox.withdrawKeep" @click="store.keepRequest()">
                      {{ copy.requests.keep }}
                    </CButton>
                    <CButton tone="danger" size="sm" data-testid="inbox.withdrawConfirm" @click="store.withdraw(request.connectionId)">
                      {{ copy.requests.withdraw }}
                    </CButton>
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        <!-- 5 · Who she might like, each with the book that connects you, as Home's shelf. -->
        <section v-if="suggestions.length" data-testid="inbox.suggestions">
          <div class="flex h-(--size-touch) items-center justify-between">
            <h2 class="eyebrow">Vielleicht passt ihr zusammen</h2>
            <NuxtLink
              to="/karte"
              class="figures -mr-sm flex min-h-(--size-touch) items-center gap-xxs px-sm text-footnote text-ink-faint hover:text-ink-muted"
            >
              Alle
              <CIcon name="chevron" :size="13" />
            </NuxtLink>
          </div>
          <div class="scrollbar-none -mx-screen -mb-lg flex gap-ms overflow-x-auto px-screen pt-sm pb-xl">
            <button
              v-for="one in suggestions"
              :key="one.member.id"
              type="button"
              class="flex w-(--size-cover-lg) shrink-0 flex-col gap-sm text-left"
              :aria-label="copy.requests.openSheet(one.member.name)"
              data-testid="inbox.suggestion"
              @click="openMember(one.member.id)"
            >
              <span class="relative">
                <CCover
                  v-if="one.book"
                  :title="one.book.title"
                  :author="one.book.author"
                  size="lg"
                  decorative
                />
                <span
                  v-else
                  class="flex aspect-2/3 w-(--size-cover-lg) items-center justify-center rounded-cover bg-fill edge-faint"
                >
                  <CAvatar :member-id="one.member.id" :name="one.member.name" :photo="one.member.avatarUrl ?? undefined" size="lg" />
                </span>
                <span v-if="one.book" class="face absolute -right-xxs -bottom-xs">
                  <CAvatar
                    :member-id="one.member.id"
                    :name="one.member.name"
                    :photo="one.member.avatarUrl ?? undefined"
                    size="sm"
                  />
                </span>
              </span>
              <span class="flex min-w-0 flex-col gap-xxs">
                <span class="truncate text-caption font-medium text-ink">{{ one.member.name }}</span>
                <span class="line-clamp-2 text-meta text-ink-faint">
                  {{ alsoLine(one.reasons).lead }}
                  <span v-if="alsoLine(one.reasons).em" class="book-title">{{ alsoLine(one.reasons).em }}</span>
                </span>
              </span>
            </button>
          </div>
        </section>
      </div>
    </ShellGate>
  </div>
</template>

<style scoped>
/* Libellus' inset divider: a hairline under the text from the second row on. */
.row + .row::before {
  position: absolute;
  top: 0;
  right: 0;
  left: calc(var(--size-cover-sm) + var(--spacing-ms));
  height: var(--stroke-hairline);
  content: '';
  background: var(--color-hairline);
}
.row {
  position: relative;
}

/* The whole row opens the chat; the face in it opens her profile instead. */
.link::after {
  position: absolute;
  inset: 0;
  content: '';
}

/* Home's tally marks, in the lamp colour. */
.ticks {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-xs);
  row-gap: var(--spacing-sm);
}
.tick {
  width: var(--stroke-rule);
  height: var(--spacing-md);
  background: var(--color-accent);
  opacity: 0.85;
}
.tick.fifth {
  margin-right: var(--spacing-xs);
}

/* Unread: the lamp as a small dot at the end of the row. */
.unread {
  width: var(--spacing-sm);
  height: var(--spacing-sm);
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
}

/* The faces she asked, overlapping as a small stack. */
.stack > * + * {
  margin-left: calc(-1 * var(--spacing-ms));
}
.stack > * {
  box-shadow: 0 0 0 2px var(--color-surface);
}

.face > * {
  box-shadow: 0 0 0 2px var(--color-surface);
}

/* "Von dir angefragt" unfolds: the rows grow from no height to theirs and fade in; the
   chevron turns with them. */
.unfold {
  display: grid;
  grid-template-rows: 0fr;
  opacity: 0;
  transition:
    grid-template-rows var(--duration-standard) var(--ease-standard),
    opacity var(--duration-quick) var(--ease-standard);
}
.unfold--open {
  grid-template-rows: 1fr;
  opacity: 1;
}
.unfold__inner {
  min-height: 0;
  overflow: hidden;
}
.chev {
  transition: rotate var(--duration-standard) var(--ease-standard);
}
@media (prefers-reduced-motion: reduce) {
  .unfold,
  .chev {
    transition: none;
  }
}
</style>
