<script setup lang="ts">
import { activityLabel } from '~/components/inbox/time'
import { inbox as copy } from '~/copy/inbox'
import { aboutHer, andSentence, matching as matchingCopy, reasonSentence, sentenceParts } from '~/copy/matching'
import { member as memberCopy } from '~/copy/member'
import { shell } from '~/copy/shell'
import { DELETED_MEMBER_NAME } from '~/data/chat'
import { coverFrom, createMatching, reasonBook, type Reason } from '~/data/matching'
import { createMembers, type MapMember } from '~/data/members'
import { useInboxStore } from '~/stores/inbox'
import { useMapStore } from '~/stores/map'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

// Friends (SPEC.md §4.4, docs/matching/decision.md; the tab was the Inbox) in
// layout C, Libellus' Home: the date in mono over the greeting, then what
// matters now, in this order:
//
// 1. "Wartet auf dich": the first request as Home's Currently reading card, a
//    raised card with her face, "möchte dich kennenlernen", what connects you
//    („Was euch verbindet“, `shared_with()`) with the cover of the book you
//    share, and Annehmen / Ablehnen. Everybody else who asked follows as rows,
//    answered right there.
// 2. "Von dir angefragt": the requests she sent, one row of faces that unfolds
//    (UiReveal) into rows she can take back.
// 3. "Ungelesen" as Home's tally, leading to the newest unread conversation.
// 4. Gespräche as Libellus rows (face, name, the last line, the time, a dot).
// 5. „Vielleicht passt ihr zusammen“ as Home's shelf: a cover each (the book you
//    share, else one she loves) with her face on it (`member_suggestions()`).
//    No number, never a ranking: six faces, best first, nothing more.
// 6. „Alle Mitglieder“: the list alternative to the map (docs/DESIGN.md §10),
//    one row that unfolds into every member she can see.
//
// An unfinished profile sees the locked state (ShellGate). Every tap is
// forwarded to the store; this renders what it holds. `/friends/<id>` is the chat.
// The test ids keep the old name (`inbox.*`).
definePageMeta({ layout: 'tabs' })
useHead({ title: shell.tabs.inbox })

const store = useInboxStore()
const session = useSessionStore()
const profile = useProfileStore()
const route = useRoute()
const router = useRouter()

const memberId = computed(() => session.user?.id ?? profile.profile?.id ?? null)

// Coming here (from another tab, back from a chat) shows what is already known
// and reads again quietly; a profile that is only just completed opens it too.
watch(
  [memberId, () => profile.isComplete],
  ([id, complete]) => {
    if (id && complete) void store.open(id)
  },
  { immediate: true },
)

// The sheet answers requests too (Annehmen, Verbinden in it): when it closes,
// read again, the suggestions with it.
watch(
  () => route.query.mitglied,
  (now, before) => {
    if (before && !now) {
      void store.load()
      void loadSuggestions()
    }
  },
)

function openMember(id: string | null) {
  if (!id) return
  void router.replace({ query: { ...route.query, mitglied: id } })
}

// --------------------------------------------------------------- the head

// The clock for the greeting and the date: "Guten Abend" turns into "Gute
// Nacht" with the screen open.
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = new Date()), 60_000)))
onBeforeUnmount(() => clearInterval(clock))

const berlin = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...options }).format(now.value)

/** "Mittwoch · 7. Okt." — the mono eyebrow over the greeting. */
const today = computed(() => `${berlin({ weekday: 'long' })} · ${berlin({ day: 'numeric', month: 'short' })}`)
const greeting = computed(() => {
  const first = profile.profile?.name?.trim().split(/\s+/)[0] || null
  return copy.greeting(Number(berlin({ hour: 'numeric', hour12: false })), first)
})

// ------------------------------------------------------------- the states

const loading = computed(() => store.isEmpty && (store.status === 'idle' || store.status === 'loading'))
const failed = computed(() => store.isEmpty && store.status === 'error')
const empty = computed(() => store.isEmpty && store.status === 'ready')
const content = computed(() => !store.isEmpty)

// -------------------------------------------------------- conversations

type Conversation = (typeof store.conversations)[number]

/** Her first name; "Gelöschtes Mitglied" (#21) is no name and stays whole. */
const shortName = (name: string) => (name === DELETED_MEMBER_NAME ? name : (name.split(' ')[0] ?? name))

const latest = computed(() => {
  const row = store.latestUnread
  return row?.lastMessage ? { name: shortName(row.name), time: activityLabel(row.lastMessage.at) } : null
})

/** The preview line: "Du: " in front of her own. */
function preview(conversation: Conversation): string {
  const last = conversation.lastMessage
  if (!last) return copy.conversations.noMessages
  return last.mine && last.kind !== 'system' ? `${copy.conversations.mine}${last.preview}` : last.preview
}
const time = (conversation: Conversation) => (conversation.lastMessage ? activityLabel(conversation.lastMessage.at) : '')
/** A conversation the accept has only just opened has no id yet and cannot be opened. */
const openable = (conversation: Conversation) => !conversation.pending && conversation.conversationId !== ''
const conversationLabel = (conversation: Conversation) =>
  `${copy.conversations.open(conversation.isHost ? `${conversation.name}, ${memberCopy.host}` : conversation.name)}${
    conversation.unread ? `, ${copy.conversations.unread(conversation.unread)}` : ''
  }`

/** The tally leads to the newest unread conversation, when there is one to open. */
const newestUnread = computed(() => {
  const row = store.latestUnread
  return row && openable(row) ? `/friends/${row.conversationId}` : undefined
})

// ------------------------------------------------------------ sent requests

const sentOpen = ref(false)
watch(
  () => store.outgoing.length,
  (count) => {
    if (!count) sentOpen.value = false
  },
)

// ---------------------------------------- „Was euch verbindet“, suggestions

const client = useBackend()
const matching = client ? createMatching(client) : null
const members = client ? createMembers(client) : null

/** Her own books, where the stored cover of a book you share is found. */
const myBooks = computed(() => {
  const mine = profile.profile
  return mine ? [mine.topBooks, mine.hateBooks, mine.more.subBooks] : []
})

const firstRequest = computed(() => store.incoming[0] ?? null)
const restRequests = computed(() => store.incoming.slice(1))

/** What you share with the first one who asked; null while unknown or nothing to say. */
const shared = ref<{ memberId: string; reasons: Reason[] } | null>(null)
watch(
  () => firstRequest.value?.memberId ?? null,
  async (id) => {
    if (shared.value?.memberId !== id) shared.value = null
    if (!id || !matching) return
    const result = await matching.sharedWith(id)
    if (result.error === null && result.data && firstRequest.value?.memberId === id) {
      shared.value = { memberId: id, reasons: result.data }
    }
  },
  { immediate: true },
)

type Shelved = { title: string; author: string | null; cover: string | null }

/** The book a reason is about, with its cover where one of you has it stored. */
function bookOf(reasons: readonly Reason[], ...lists: Parameters<typeof coverFrom>[1][]): Shelved | null {
  for (const reason of reasons) {
    const book = reasonBook(reason)
    if (book) return { ...book, cover: coverFrom(book.title, ...lists, ...myBooks.value) }
  }
  return null
}

/** The card's lines: the strongest reason (its book title in the serif) and the next one run on. */
const bond = computed(() => {
  const reasons = (shared.value?.reasons ?? []).filter((r) => r.kind !== 'spark').slice(0, 2)
  if (!reasons[0]) return null
  return {
    lead: sentenceParts(reasonSentence(reasons[0])),
    more: reasons[1] ? andSentence(reasons[1]) : null,
    book: bookOf(reasons),
  }
})

/** One cover on the shelf: who, why in a line, and the book on it (else a quiet board with her face). */
type Suggestion = {
  memberId: string
  name: string
  avatarUrl: string | null
  line: string | null
  book: Shelved | null
}

/** Everybody already in her lists, and she herself: no suggestion for them (the database knows, but answers just given may not have reached it). */
const known = computed(() => {
  const ids = new Set<string>()
  if (memberId.value) ids.add(memberId.value)
  for (const request of store.incoming) ids.add(request.memberId)
  for (const request of store.outgoing) ids.add(request.memberId)
  for (const conversation of store.conversations) if (conversation.memberId) ids.add(conversation.memberId)
  return ids
})

const found = ref<Suggestion[]>([])
const suggestions = computed(() => found.value.filter((one) => !known.value.has(one.memberId)))

let suggestionsSeq = 0
async function loadSuggestions() {
  if (!matching || !members || !profile.isComplete) return
  const seq = ++suggestionsSeq
  const result = await matching.suggestions()
  if (result.error !== null || seq !== suggestionsSeq) return
  // Her name, face and books come with her profile; one that cannot be read is left out.
  const profiles = await Promise.all(result.data.map((one) => members.getMemberProfile(one.memberId)))
  if (seq !== suggestionsSeq) return
  found.value = result.data.flatMap((one, index) => {
    const her = profiles[index]
    if (!her || her.error !== null) return []
    const first = her.data.topBooks[0]
    return [
      {
        memberId: one.memberId,
        name: her.data.name,
        avatarUrl: her.data.avatarUrl,
        line: aboutHer(one.reasons),
        // The book you share; where what you share is no book, the first one she loves, so the
        // shelf is covers all the way.
        book:
          bookOf(one.reasons, her.data.topBooks, her.data.hateBooks, her.data.more.subBooks) ??
          (first ? { title: first.title, author: first.author, cover: first.cover ?? null } : null),
      },
    ]
  })
}
watch(
  () => [profile.isComplete, store.status === 'ready'] as const,
  ([complete, ready], before) => {
    if (complete && ready && !(before?.[0] && before?.[1])) void loadSuggestions()
  },
  { immediate: true },
)

// ------------------------------------------------------------ all members

const map = useMapStore()
const membersOpen = ref(false)
const everybody = computed(() =>
  map.members.filter((m) => !m.isMe).sort((a, b) => a.name.localeCompare(b.name, 'de')),
)
function toggleMembers() {
  membersOpen.value = !membersOpen.value
  if (membersOpen.value && memberId.value) void map.open(memberId.value)
}
const memberLabel = (m: MapMember) =>
  `${m.isHost ? `${m.name}, ${memberCopy.host}` : m.name}, ${m.city}`
</script>

<template>
  <div>
    <!-- Libellus' Large Title block, as Home heads itself: the date in mono over the greeting. -->
    <header class="flex min-w-0 flex-col gap-sm pb-bar" data-testid="shell.header">
      <p class="eyebrow" data-testid="shell.date">{{ today }}</p>
      <h1 class="truncate text-title" data-testid="shell.title">{{ greeting }}</h1>
    </header>

    <ShellGate kind="inbox">
      <div v-if="loading" class="flex flex-col gap-lg" role="status" :aria-label="copy.loading" data-testid="inbox.skeleton">
        <UiSkeleton class="h-(--size-cover-xl) rounded-lg" />
        <div class="flex flex-col gap-md">
          <div v-for="n in 3" :key="n" class="flex items-center gap-ms">
            <UiSkeleton class="size-(--size-cover-sm) rounded-pill" :wave="n" />
            <div class="flex flex-1 flex-col gap-xs">
              <UiSkeleton class="h-md w-1/3 rounded-sm" :wave="n" />
              <UiSkeleton class="h-sm w-2/3 rounded-sm" :wave="n" />
            </div>
          </div>
        </div>
      </div>

      <div v-else-if="failed" class="flex flex-col gap-md">
        <ErrorBanner data-testid="inbox.error">{{ store.error ?? copy.loadFailed }}</ErrorBanner>
        <UiButton tone="secondary" size="md" data-testid="inbox.retry" @click="store.load()">{{ copy.retry }}</UiButton>
      </div>

      <div v-else-if="empty" class="pt-xl" data-testid="inbox.empty">
        <UiEmptyState screen="inbox" :title="copy.empty.title" :text="copy.empty.text">
          <UiButton size="md" data-testid="inbox.toMap" @click="navigateTo('/karte')">{{ copy.empty.toMap }}</UiButton>
        </UiEmptyState>
      </div>

      <div v-else-if="content" class="flex flex-col gap-lg">
        <ErrorBanner v-if="store.actionError" data-testid="inbox.actionError">{{ store.actionError }}</ErrorBanner>
        <!-- Push notifications, asked once after her first request or message (#18). -->
        <InboxPushPrompt />

        <UiListMotion class="flex flex-col gap-lg" data-testid="inbox.content">
          <!-- 1 · The one thing that waits: her first request, on a raised card. -->
          <section v-if="firstRequest" key="incoming" data-testid="inbox.incoming">
            <div class="flex h-(--size-touch) items-center justify-between">
              <h2 class="eyebrow">{{ copy.requests.waiting }}</h2>
              <span class="eyebrow text-ink-faint">{{ store.incoming.length }}</span>
            </div>

            <article
              :key="firstRequest.connectionId"
              class="relative flex flex-col overflow-hidden rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
              data-testid="inbox.request"
              :data-member-id="firstRequest.memberId"
            >
              <!-- The light of the room: the theme's (none in Papier and Blau). -->
              <UiAmbient :colors="null" shape="card" />

              <div class="relative flex gap-md">
                <button
                  type="button"
                  class="shrink-0 rounded-pill"
                  :aria-label="copy.requests.openSheet(firstRequest.name)"
                  data-testid="inbox.requestMember"
                  @click="openMember(firstRequest.memberId)"
                >
                  <MemberAvatar :member-id="firstRequest.memberId" :name="firstRequest.name" :photo="firstRequest.avatarUrl" size="xl" />
                </button>
                <div class="flex min-w-0 flex-1 flex-col gap-xxs pt-xxs">
                  <span class="flex min-w-0 items-center gap-xs">
                    <span class="truncate text-book-title" data-testid="inbox.requestName">{{ firstRequest.name }}</span>
                    <MemberHostBadge v-if="firstRequest.isHost" />
                  </span>
                  <span class="truncate text-body text-ink-muted">{{ copy.requests.wantsToMeet }}</span>
                  <span v-if="firstRequest.city" class="figures truncate text-meta text-ink-faint">{{ firstRequest.city }}</span>
                </div>
              </div>

              <div v-if="bond" class="relative mt-md flex items-center gap-ms" data-testid="inbox.requestShared">
                <UiCover
                  v-if="bond.book"
                  :title="bond.book.title"
                  :authors="bond.book.author ? [bond.book.author] : []"
                  :src="bond.book.cover"
                  size="sm"
                  decorative
                />
                <p class="flex min-w-0 flex-col gap-xxs">
                  <span class="eyebrow">{{ matchingCopy.title }}</span>
                  <span class="text-subhead text-ink">
                    <template v-for="(part, index) in bond.lead" :key="index">
                      <span v-if="part.title" class="book-title">{{ part.text }}</span>
                      <template v-else>{{ part.text }}</template>
                    </template>
                  </span>
                  <span v-if="bond.more" class="text-caption text-ink-faint">{{ bond.more }}</span>
                </p>
              </div>

              <div class="relative mt-md flex items-center justify-end gap-sm">
                <UiButton tone="plain" size="sm" data-testid="inbox.decline" @click="store.decline(firstRequest.connectionId)">
                  {{ copy.requests.decline }}
                </UiButton>
                <UiButton size="sm" data-testid="inbox.accept" @click="store.accept(firstRequest.connectionId)">
                  <UiIcon name="check" :size="15" bold />
                  {{ copy.requests.accept }}
                </UiButton>
              </div>
            </article>

            <!-- Everybody else who asked: rows under the card, answered right there. -->
            <UiListMotion tag="ul" class="flex flex-col">
              <li
                v-for="request in restRequests"
                :key="request.connectionId"
                class="row flex items-center gap-ms py-ms first:mt-ms"
                data-testid="inbox.request"
                :data-member-id="request.memberId"
              >
                <button
                  type="button"
                  class="shrink-0 rounded-pill"
                  :aria-label="copy.requests.openSheet(request.name)"
                  data-testid="inbox.requestMember"
                  @click="openMember(request.memberId)"
                >
                  <MemberAvatar :member-id="request.memberId" :name="request.name" :photo="request.avatarUrl" size="lg" />
                </button>
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="flex min-w-0 items-center gap-xs">
                    <span class="truncate text-body font-medium" data-testid="inbox.requestName">{{ request.name }}</span>
                    <MemberHostBadge v-if="request.isHost" />
                  </span>
                  <span class="truncate text-caption text-ink-faint">
                    {{ request.city ? `${request.city} · ${copy.requests.wantsToMeet}` : copy.requests.wantsToMeet }}
                  </span>
                </span>
                <span class="flex shrink-0 items-center gap-xs">
                  <UiButton tone="plain" size="sm" data-testid="inbox.decline" @click="store.decline(request.connectionId)">
                    {{ copy.requests.decline }}
                  </UiButton>
                  <UiButton tone="quiet" size="sm" data-testid="inbox.accept" @click="store.accept(request.connectionId)">
                    {{ copy.requests.accept }}
                  </UiButton>
                </span>
              </li>
            </UiListMotion>
          </section>

          <!-- 2 · Everything she asked for herself: one row of faces that unfolds. -->
          <section v-if="store.outgoing.length" key="outgoing">
            <button
              type="button"
              class="flex w-full items-center gap-ms py-ms text-left"
              data-testid="inbox.outgoing"
              :aria-expanded="sentOpen"
              aria-controls="inbox-sent"
              @click="sentOpen = !sentOpen"
            >
              <span class="stack flex shrink-0">
                <MemberAvatar
                  v-for="request in store.outgoing.slice(0, 3)"
                  :key="request.connectionId"
                  :member-id="request.memberId"
                  :name="request.name"
                  :photo="request.avatarUrl"
                  size="md"
                  solid
                />
              </span>
              <span class="min-w-0 flex-1 truncate text-body text-ink-muted">{{ copy.requests.outgoing }}</span>
              <span class="figures shrink-0 text-caption text-ink-faint">{{ store.outgoing.length }}</span>
              <UiIcon name="chevron" :size="15" bold class="chev -mr-xs text-ink-ghost" :class="sentOpen && 'rotate-90'" />
            </button>

            <!-- The sent requests, opened: each one can be taken back here. -->
            <UiReveal id="inbox-sent" :show="sentOpen" data-testid="inbox.sentList">
              <UiListMotion tag="ul" class="flex flex-col pl-ml">
                <li
                  v-for="request in store.outgoing"
                  :key="request.connectionId"
                  class="row flex items-center gap-ms py-ms"
                  data-testid="inbox.sent"
                  :data-member-id="request.memberId"
                >
                  <button
                    type="button"
                    class="shrink-0 rounded-pill"
                    :aria-label="copy.requests.openSheet(request.name)"
                    data-testid="inbox.sentMember"
                    @click="openMember(request.memberId)"
                  >
                    <MemberAvatar :member-id="request.memberId" :name="request.name" :photo="request.avatarUrl" size="md" />
                  </button>
                  <span class="flex min-w-0 flex-1 flex-col">
                    <span class="truncate text-body" data-testid="inbox.sentName">{{ request.name }}</span>
                    <span class="truncate text-caption text-ink-faint">{{ request.city }}</span>
                  </span>
                  <span v-if="store.confirmingWithdraw !== request.connectionId" class="shrink-0">
                    <UiButton
                      tone="plain"
                      size="sm"
                      :aria-label="copy.requests.sentLabel(request.name)"
                      data-testid="inbox.sentButton"
                      @click="store.askWithdraw(request.connectionId)"
                    >
                      {{ copy.requests.sent }}
                    </UiButton>
                  </span>
                  <span v-else class="flex shrink-0 items-center gap-xs" role="group" :aria-label="copy.requests.withdrawAsk">
                    <span class="sr-only" data-testid="inbox.withdrawAsk">{{ copy.requests.withdrawAsk }}</span>
                    <UiButton tone="plain" size="sm" data-testid="inbox.withdrawKeep" @click="store.keepRequest()">
                      {{ copy.requests.keep }}
                    </UiButton>
                    <UiButton tone="danger" size="sm" data-testid="inbox.withdrawConfirm" @click="store.withdraw(request.connectionId)">
                      {{ copy.requests.withdraw }}
                    </UiButton>
                  </span>
                </li>
              </UiListMotion>
            </UiReveal>
          </section>

          <!-- 3 · What is unread, as Home's tally. -->
          <component
            :is="newestUnread ? 'NuxtLink' : 'section'"
            v-if="store.unreadTotal > 0"
            key="unread"
            :to="newestUnread"
            class="-mx-sm flex items-center justify-between gap-md border-y-(length:--stroke-hairline) border-hairline-strong px-sm py-ms"
            :class="newestUnread && 'active:bg-fill-strong'"
            data-testid="inbox.unread"
          >
            <span class="flex min-w-0 flex-col gap-ms">
              <span class="text-body text-ink-muted" data-testid="inbox.unreadLabel">{{ copy.summary.unreadTally }}</span>
              <span class="ticks" aria-hidden="true">
                <span v-for="n in Math.min(store.unreadTotal, 20)" :key="n" class="tick" :class="{ fifth: n % 5 === 0 }" />
              </span>
              <span v-if="latest" class="figures truncate text-meta text-ink-faint" data-testid="inbox.unreadFrom">
                {{ copy.summary.unreadFrom(latest.name, latest.time) }}
              </span>
            </span>
            <span class="flex shrink-0 items-center gap-xs">
              <span class="text-figure text-ink tabular-nums" data-testid="inbox.unreadCount">{{ store.unreadTotal }}</span>
              <UiIcon v-if="newestUnread" name="chevron" :size="15" class="text-ink-ghost" />
            </span>
          </component>

          <!-- 4 · The conversations, as Libellus rows. -->
          <section key="conversations" data-testid="inbox.conversations">
            <div class="flex h-(--size-touch) items-center justify-between">
              <h2 class="eyebrow">{{ copy.conversations.heading }}</h2>
              <span class="eyebrow text-ink-faint">{{ store.conversations.length }}</span>
            </div>

            <!-- A member who left (#21) has no id any more: her conversation is keyed by its own. -->
            <UiListMotion v-if="store.conversations.length" tag="ul" class="flex flex-col">
              <li
                v-for="conversation in store.conversations"
                :key="conversation.memberId ?? `departed:${conversation.conversationId}`"
                class="row flex items-center gap-ms py-ms"
                data-testid="inbox.conversation"
                :data-conversation-id="conversation.conversationId"
                :data-member-id="conversation.memberId"
                :data-unread="conversation.unread"
                :data-departed="conversation.departed || undefined"
                :aria-busy="conversation.pending || undefined"
              >
                <span v-if="conversation.departed" class="shrink-0" data-testid="inbox.conversationAvatar">
                  <MemberAvatar :member-id="null" :name="conversation.name" size="lg" />
                </span>
                <button
                  v-else
                  type="button"
                  class="relative z-10 shrink-0 rounded-pill"
                  :aria-label="copy.requests.openSheet(conversation.name)"
                  data-testid="inbox.conversationAvatar"
                  @click="openMember(conversation.memberId)"
                >
                  <MemberAvatar :member-id="conversation.memberId" :name="conversation.name" :photo="conversation.avatarUrl" size="lg" />
                </button>

                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="flex min-w-0 items-center gap-xs">
                    <NuxtLink
                      v-if="openable(conversation)"
                      :to="`/friends/${conversation.conversationId}`"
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
            </UiListMotion>

            <p v-else class="flex flex-col gap-xxs py-sm" data-testid="inbox.noConversations">
              <span class="book-title text-callout">{{ copy.conversations.none }}</span>
              <span class="text-subhead text-ink-muted">{{ copy.conversations.noneText }}</span>
            </p>
          </section>

          <!-- 5 · Who she might like, each on the cover of a book, as Home's shelf. -->
          <section v-if="suggestions.length" key="suggestions" data-testid="inbox.suggestions">
            <div class="flex h-(--size-touch) items-center">
              <h2 class="eyebrow">{{ matchingCopy.suggestions.title }}</h2>
            </div>
            <ul class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-md">
              <li v-for="one in suggestions" :key="one.memberId" class="flex w-(--size-cover-lg) shrink-0">
                <button
                  type="button"
                  class="flex w-full flex-col gap-sm text-left"
                  :aria-label="copy.requests.openSheet(one.name)"
                  data-testid="inbox.suggestion"
                  :data-member-id="one.memberId"
                  @click="openMember(one.memberId)"
                >
                  <span class="relative">
                    <UiCover
                      v-if="one.book"
                      :title="one.book.title"
                      :authors="one.book.author ? [one.book.author] : []"
                      :src="one.book.cover"
                      size="lg"
                      decorative
                    />
                    <span
                      v-else
                      class="flex aspect-2/3 w-(--size-cover-lg) items-center justify-center rounded-cover bg-fill edge-faint"
                    >
                      <MemberAvatar :member-id="one.memberId" :name="one.name" :photo="one.avatarUrl" size="lg" solid />
                    </span>
                    <span v-if="one.book" class="face absolute -right-xxs -bottom-xs">
                      <MemberAvatar :member-id="one.memberId" :name="one.name" :photo="one.avatarUrl" size="sm" solid />
                    </span>
                  </span>
                  <span class="flex min-w-0 flex-col gap-xxs">
                    <span class="truncate text-caption font-medium text-ink">{{ one.name }}</span>
                    <span v-if="one.line" class="line-clamp-2 text-meta text-ink-faint">
                      <template v-for="(part, index) in sentenceParts(one.line)" :key="index">
                        <span v-if="part.title" class="book-title">{{ part.text }}</span>
                        <template v-else>{{ part.text }}</template>
                      </template>
                    </span>
                  </span>
                </button>
              </li>
            </ul>
          </section>

          <!-- 6 · The list alternative to the map: everybody, one row that unfolds. -->
          <section key="members">
            <button
              type="button"
              class="flex min-h-(--size-touch) w-full items-center gap-ms border-t-(length:--stroke-hairline) border-hairline py-ms text-left"
              data-testid="inbox.allMembers"
              :aria-expanded="membersOpen"
              aria-controls="inbox-members"
              @click="toggleMembers"
            >
              <UiIcon name="people" class="text-ink-muted" />
              <span class="min-w-0 flex-1 truncate text-body">{{ copy.members.heading }}</span>
              <UiIcon name="chevron" :size="15" bold class="chev -mr-xs text-ink-ghost" :class="membersOpen && 'rotate-90'" />
            </button>
            <UiReveal id="inbox-members" :show="membersOpen" data-testid="inbox.memberList">
              <p v-if="map.status === 'loading' && !everybody.length" class="py-sm text-caption text-ink-faint" role="status">
                {{ copy.members.loading }}
              </p>
              <p v-else-if="map.status === 'error' && !everybody.length" class="flex items-center gap-sm py-sm text-caption text-ink-muted">
                {{ copy.members.loadFailed }}
                <UiButton tone="plain" size="sm" @click="map.load()">{{ copy.members.retry }}</UiButton>
              </p>
              <p v-else-if="map.status === 'ready' && !everybody.length" class="py-sm text-caption text-ink-faint">
                {{ copy.members.none }}
              </p>
              <ul v-else class="flex flex-col">
                <li v-for="m in everybody" :key="m.id" class="row">
                  <button
                    type="button"
                    class="flex w-full items-center gap-ms py-sm text-left"
                    :aria-label="memberLabel(m)"
                    data-testid="inbox.member"
                    :data-member-id="m.id"
                    @click="openMember(m.id)"
                  >
                    <MemberAvatar :member-id="m.id" :name="m.name" :photo="m.avatarUrl" size="md" />
                    <span class="flex min-w-0 flex-1 flex-col">
                      <span class="flex min-w-0 items-center gap-xs">
                        <span class="truncate text-body">{{ m.name }}</span>
                        <MemberHostBadge v-if="m.isHost" />
                      </span>
                      <span class="figures truncate text-meta text-ink-faint">{{ m.city }}</span>
                    </span>
                  </button>
                </li>
              </ul>
            </UiReveal>
          </section>
        </UiListMotion>
      </div>
    </ShellGate>
  </div>
</template>

<style scoped>
/* Libellus' inset divider: a hairline under the text from the second row on. */
.row {
  position: relative;
}
.row + .row::before {
  position: absolute;
  top: 0;
  right: 0;
  left: calc(var(--size-cover-sm) + var(--spacing-ms));
  height: var(--stroke-hairline);
  content: '';
  background: var(--color-hairline);
}

/* The whole row opens the chat; the face in it opens her profile instead. */
.link::after {
  position: absolute;
  inset: 0;
  content: '';
}

/* Home's tally marks, in the accent. */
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

/* Unread: the accent as a small dot at the end of the row. */
.unread {
  width: var(--spacing-sm);
  height: var(--spacing-sm);
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
}

/* The faces she asked, overlapping as a small stack; a face on a cover is cut out of it. */
.stack > * + * {
  margin-left: calc(-1 * var(--spacing-ms));
}
.stack > *,
.face > * {
  box-shadow: 0 0 0 2px var(--color-surface);
}

/* A row that unfolds turns its chevron with it. */
.chev {
  transition: rotate var(--duration-standard) var(--ease-standard);
}
</style>
