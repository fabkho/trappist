<script setup lang="ts">
import { useListSelection } from '~/composables/useListSelection'
import { hasCommunityUnread, useCommunityGlobeDot } from '~/composables/useCommunityGlobeDot'
import { filterChats, foldText, pinAction } from '~/data/chatListPure'
import { groups as groupsCopy } from '~/copy/groups'
import { inbox as copy } from '~/copy/inbox'
import { aboutHer, andSentence, matching as matchingCopy, reasonSentence, sentenceParts } from '~/copy/matching'
import { shell } from '~/copy/shell'
import { coverFrom, reasonBook, type Reason } from '~/data/matching'
import SearchPill from '~/components/inbox/SearchPill.vue'
import FeatureIntroSheet from '~/components/shell/FeatureIntroSheet.vue'
import { useFeatureIntro } from '~/composables/useFeatureIntro'
import { currentFeatureIntro } from '~/copy/featureIntro'
import { useGroupNewStore } from '~/stores/groupNew'
import { useInboxStore } from '~/stores/inbox'
import { useMapStore } from '~/stores/map'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

// Friends (SPEC.md §4.4, docs/matching/decision.md; the tab was the Inbox) in
// layout C, Libellus' Home: no hero, the list starts at the top, with what
// matters now, in this order:
//
// 1. "Wartet auf dich": the first request as Home's Currently reading card, a
//    raised card with her face, "möchte dich kennenlernen", what connects you
//    („Was euch verbindet“, `shared_with()`) with the cover of the book you
//    share, and Annehmen / Ablehnen. Everybody else who asked follows as rows,
//    answered right there.
// 2. "Von dir angefragt": the requests she sent, one row of faces that unfolds
//    (UiReveal) into rows she can take back.
// 3. Gespräche: one list, every chat by its latest message, newest first (the order and the
//    live move-up are the store's, `stores/inbox.ts` / `data/inbox.ts`); her unread ones
//    carry their marker in it (a dot, the name in semibold, the line in ink) — there is no
//    unread section of its own (owner's round r10, „wie bei WhatsApp“).
// 4. „Vielleicht passt ihr zusammen“ as Home's shelf: a cover each (the book you
//    share, else one she loves) with her face on it (`member_suggestions()`).
//    No number, never a ranking: six faces, best first, nothing more.
// 5. „Alle Mitglieder“: the list alternative to the map (docs/DESIGN.md §10),
//    one row that unfolds into every member she can see.
//
// An unfinished profile sees the locked state (ShellGate). Every tap is
// forwarded to the store; this renders what it holds. `/friends/<id>` is the chat.
// The test ids keep the old name (`inbox.*`).
definePageMeta({ layout: 'tabs' })
useHead({ title: shell.tabs.inbox })

const store = useInboxStore()
const groupNew = useGroupNewStore()
const session = useSessionStore()
const profile = useProfileStore()
const route = useRoute()
const router = useRouter()

const memberId = computed(() => session.user?.id ?? profile.profile?.id ?? null)

// The little dot on the globe (Communities): the one-time discovery hint until she has opened that screen on this
// device, then unread messages in any community she is in.
const communityGlobeDot = useCommunityGlobeDot()
const communitiesUnseen = computed(() => {
  const id = memberId.value
  const discoveryHint = id ? !communityGlobeDot.beenVisited(id) : true
  return discoveryHint || hasCommunityUnread(store.conversations)
})

// The one-time „Gut zu wissen“ introduction (copy/featureIntro.ts): shown once per member and device, once the inbox
// is ready and there is at least one selectable chat row (a 1:1 or group with a conversation id). If the inbox
// arrives without one, it waits for the first row. Dismissing marks it seen and never touches the globe dot above.
const featureIntro = useFeatureIntro()
const introOpen = ref(false)
const hasSelectableRow = computed(() =>
  store.visibleConversations.some((row) => (row.kind === 'direct' || row.kind === 'group') && row.conversationId !== ''),
)
watch(
  [memberId, () => store.status === 'ready', hasSelectableRow],
  ([id, ready, row]) => {
    if (!id || !ready || !row || introOpen.value) return
    if (!featureIntro.beenSeen(currentFeatureIntro.id, id)) introOpen.value = true
  },
  { immediate: true },
)
function dismissIntro() {
  featureIntro.markSeen(currentFeatureIntro.id, memberId.value)
  introOpen.value = false
}

// ------------------------------------------------------- search + selection

// The list's local search and multi-select (docs/plans/chat-list-and-communities.md, L5, F6b): no toolbar row, no
// server query. A typed query leaves selection mode; Escape or the header's cancel exits it.
const selection = useListSelection()
const query = ref('')
const searching = computed(() => foldText(query.value).length > 0)
const confirmOpen = ref(false)

watch(query, (value) => {
  if (value.trim()) selection.clear()
})
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && selection.selecting.value && !confirmOpen.value) selection.clear()
}
onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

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
      loadSuggestions()
    }
  },
)

/** „Beitreten“ on an invitation: she is in, and the chat opens. */
async function joinInvitation(postId: string) {
  const conversation = await store.joinInvitation(postId)
  if (conversation) await router.push(`/friends/${conversation}`)
}

function openMember(id: string | null) {
  if (!id) return
  void router.replace({ query: { ...route.query, mitglied: id } })
}

// --------------------------------------------------------------- the head

// ------------------------------------------------------------- the states

const loading = computed(() => store.isEmpty && (store.status === 'idle' || store.status === 'loading'))
const failed = computed(() => store.isEmpty && store.status === 'error')
const empty = computed(() => store.isEmpty && store.status === 'ready')
const content = computed(() => !store.isEmpty)

// -------------------------------------------------------- conversations

type Conversation = (typeof store.conversations)[number]
type DirectRow = Extract<Conversation, { kind: 'direct' }>
type GroupRow = Extract<Conversation, { kind: 'group' }>

/** Search is local and only looks at her own list entries: 1:1 chats (hidden ones too), groups and communities. */
const directRows = computed<DirectRow[]>(() =>
  searching.value
    ? filterChats(store.conversations.filter((c): c is DirectRow => c.kind === 'direct'), query.value)
    : store.visibleConversations.filter((c): c is DirectRow => c.kind === 'direct'),
)
const groupRows = computed<GroupRow[]>(() =>
  searching.value
    ? filterChats(store.conversations.filter((c): c is GroupRow => c.kind === 'group'), query.value)
    : store.visibleConversations.filter((c): c is GroupRow => c.kind === 'group'),
)
const searchHasResults = computed(() => directRows.value.length > 0 || groupRows.value.length > 0)

/** The selected chats: the confirm sheet's wording and the pin action read their kind and pin state. */
const selectedRows = computed(() => store.conversations.filter((c) => selection.selectedIds.value.includes(c.conversationId)))
const pinnedById = computed<Record<string, boolean>>(() => Object.fromEntries(store.conversations.map((c) => [c.conversationId, c.pinned])))
const pinMode = computed(() => pinAction(selection.selectedIds.value, pinnedById.value))
const pinLabel = computed(() => (pinMode.value === 'unpin' ? copy.selection.unpin : copy.selection.pin))

async function pinSelected() {
  const ids = [...selection.selectedIds.value]
  if (!ids.length) return
  await store.setPinnedMany(ids, pinMode.value === 'pin')
}

/** The group whose info is open (a tap on a group row's face). */
const groupInfoId = ref<string | null>(null)
const groupInfoOpen = computed({
  get: () => groupInfoId.value !== null,
  set: (open: boolean) => !open && (groupInfoId.value = null),
})
// The sheet keeps its group through the exit motion.
const groupInfoKept = ref<string | null>(null)
watch(groupInfoId, (next) => next && (groupInfoKept.value = next))

// ------------------------------------------------------------ sent requests

const sentOpen = ref(false)
watch(
  () => store.outgoing.length,
  (count) => {
    if (!count) sentOpen.value = false
  },
)

// ---------------------------------------- „Was euch verbindet“, suggestions

/** Her own books, where the stored cover of a book you share is found. */
const myBooks = computed(() => {
  const mine = profile.profile
  return mine ? [mine.topBooks, mine.hateBooks, mine.more.subBooks] : []
})

const firstRequest = computed(() => store.incoming[0] ?? null)
const restRequests = computed(() => store.incoming.slice(1))

// What you share with the first one who asked: read when she comes to the top.
watch(
  () => firstRequest.value?.memberId ?? null,
  (id) => {
    if (id) void store.loadShared(id)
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
  const id = firstRequest.value?.memberId
  const reasons = ((id && store.shared[id]) || []).filter((r) => r.kind !== 'spark').slice(0, 2)
  if (!reasons[0]) return null
  return {
    lead: sentenceParts(reasonSentence(reasons[0])),
    more: reasons[1] ? andSentence(reasons[1]) : null,
    book: bookOf(reasons),
  }
})

/** Everybody already in her lists, and she herself: no suggestion for them (the database knows, but answers just given may not have reached it). */
const known = computed(() => {
  const ids = new Set<string>()
  if (memberId.value) ids.add(memberId.value)
  for (const request of store.incoming) ids.add(request.memberId)
  for (const request of store.outgoing) ids.add(request.memberId)
  for (const conversation of store.conversations) if (conversation.memberId) ids.add(conversation.memberId)
  return ids
})

/** One cover on the shelf: who, why in a line, and the book on it (else a quiet board with her face). */
const suggestions = computed(() =>
  store.suggestions
    .filter((one) => !known.value.has(one.memberId))
    .map(({ memberId: id, reasons, profile: her }) => {
      const first = her.topBooks[0]
      return {
        memberId: id,
        name: her.name,
        avatarUrl: her.avatarUrl,
        line: aboutHer(reasons),
        // The book you share; where what you share is no book, the first one she loves, so the
        // shelf is covers all the way.
        book:
          bookOf(reasons, her.topBooks, her.hateBooks, her.more.subBooks) ??
          (first ? { title: first.title, author: first.author, cover: first.cover ?? null } : null),
      }
    }),
)

function loadSuggestions() {
  if (profile.isComplete) void store.loadSuggestions()
}
watch(
  () => [profile.isComplete, store.status === 'ready'] as const,
  ([complete, ready], before) => {
    if (complete && ready && !(before?.[0] && before?.[1])) loadSuggestions()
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
</script>

<template>
  <div class="bar-top">
    <ShellGate kind="inbox">
      <header class="flex min-h-(--size-touch) items-center justify-between gap-ms" data-testid="inbox.header">
        <template v-if="selection.selecting.value">
          <h1 class="truncate text-large-title" data-testid="inbox.selectionCount">{{ copy.selection.count(selection.count.value) }}</h1>
          <div class="flex shrink-0 items-center gap-xs">
            <button
              type="button"
              class="flex size-(--size-touch) items-center justify-center rounded-pill border border-hairline-strong text-ink"
              :aria-label="pinLabel"
              :title="pinLabel"
              data-testid="inbox.selectionPin"
              @click="pinSelected"
            >
              <UiIcon name="pin" :size="20" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="flex size-(--size-touch) items-center justify-center rounded-pill border border-hairline-strong text-error"
              :aria-label="copy.selection.delete"
              :title="copy.selection.delete"
              data-testid="inbox.selectionDelete"
              @click="confirmOpen = true"
            >
              <UiIcon name="trash" :size="20" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="flex size-(--size-touch) items-center justify-center rounded-pill border border-hairline-strong text-ink"
              :aria-label="copy.selection.cancel"
              :title="copy.selection.cancel"
              data-testid="inbox.selectionCancel"
              @click="selection.clear()"
            >
              <UiIcon name="close" :size="20" aria-hidden="true" />
            </button>
          </div>
        </template>
        <template v-else>
          <h1 class="truncate text-large-title" data-testid="inbox.title">{{ copy.title }}</h1>
          <div class="flex shrink-0 items-center gap-xs">
            <NuxtLink
              to="/communities"
              class="relative flex size-(--size-touch) items-center justify-center rounded-pill border border-hairline-strong text-ink"
              :aria-label="copy.communities"
              :title="copy.communities"
              data-testid="inbox.communities"
            >
              <UiIcon name="globe" :size="20" aria-hidden="true" />
              <span
                v-if="communitiesUnseen"
                class="pointer-events-none absolute -top-xxs -right-xxs size-sm rounded-pill bg-accent ring-2 ring-surface"
                aria-hidden="true"
                data-testid="inbox.communitiesDot"
              />
            </NuxtLink>
            <button
              type="button"
              class="flex size-(--size-touch) items-center justify-center rounded-pill border border-hairline-strong text-ink"
              :aria-label="groupsCopy.new.button"
              :title="groupsCopy.new.button"
              data-testid="inbox.newGroup"
              @click="groupNew.show()"
            >
              <UiIcon name="plus" :size="20" aria-hidden="true" />
            </button>
          </div>
        </template>
      </header>

      <SearchPill
        v-model="query"
        class="mt-ms"
        testid="inbox.search"
        :placeholder="copy.search.placeholder"
        :clear-label="copy.search.clear"
      />

      <div v-if="loading" class="mt-lg flex flex-col gap-lg" role="status" :aria-label="copy.loading" data-testid="inbox.skeleton">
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

      <div v-else-if="failed" class="mt-lg flex flex-col gap-md">
        <ErrorBanner data-testid="inbox.error">{{ store.error ?? copy.loadFailed }}</ErrorBanner>
        <UiButton tone="secondary" size="md" data-testid="inbox.retry" @click="store.load()">{{ copy.retry }}</UiButton>
      </div>

      <div v-else-if="empty && !searching" class="pt-xl">
        <UiEmptyState screen="inbox" :title="copy.empty.title" :text="copy.empty.text">
          <UiButton size="md" data-testid="inbox.toMap" @click="navigateTo('/karte')">{{ copy.empty.toMap }}</UiButton>
        </UiEmptyState>
      </div>

      <div v-else class="mt-lg flex flex-col gap-lg">
        <ErrorBanner v-if="store.actionError" data-testid="inbox.actionError">{{ store.actionError }}</ErrorBanner>

        <template v-if="searching">
          <div v-if="searchHasResults" class="flex flex-col" data-testid="inbox.searchResults">
            <InboxChatSections
              :direct="directRows"
              :groups="groupRows"
              :selection="selection"
              @open-member="openMember"
              @group-info="groupInfoId = $event"
            />
          </div>
          <p v-else class="py-sm text-subhead text-ink-muted" data-testid="inbox.searchNone">{{ copy.search.none }}</p>
        </template>

        <template v-else>
        <!-- Push notifications, asked once after her first request or message (#18). -->
        <InboxPushPrompt />

        <UiListMotion class="flex flex-col gap-lg" data-testid="inbox.content">
          <!-- 1 · The one thing that waits: her first request, on a raised card. -->
          <section v-if="firstRequest || store.invitations.length" key="incoming" data-testid="inbox.incoming">
            <div class="flex h-(--size-touch) items-center justify-between">
              <h2 class="eyebrow">{{ copy.requests.waiting }}</h2>
              <span class="eyebrow text-ink-faint">{{ store.incoming.length + store.invitations.length }}</span>
            </div>

            <article
              v-if="firstRequest"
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
                  data-testid="inbox.requestMember"
                  @click="openMember(firstRequest.memberId)"
                >
                  <MemberAvatar :member-id="firstRequest.memberId" :name="firstRequest.name" :photo="firstRequest.avatarUrl" size="xl" />
                  <span class="sr-only">{{ copy.requests.openSheet(firstRequest.name) }}</span>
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
                  data-testid="inbox.requestMember"
                  @click="openMember(request.memberId)"
                >
                  <MemberAvatar :member-id="request.memberId" :name="request.name" :photo="request.avatarUrl" size="lg" />
                  <span class="sr-only">{{ copy.requests.openSheet(request.name) }}</span>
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

            <!-- A call's group she is invited to (D24, mock g17): beside the requests, answered right there. -->
            <UiListMotion v-if="store.invitations.length" tag="ul" class="flex flex-col" data-testid="inbox.invitations">
              <InboxInvitation
                v-for="invitation in store.invitations"
                :key="invitation.postId"
                :invitation="invitation"
                @join="joinInvitation(invitation.postId)"
                @later="store.dismissInvitation(invitation.postId)"
                @open="router.push(`/feed/${invitation.postId}`)"
              />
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
                    data-testid="inbox.sentMember"
                    @click="openMember(request.memberId)"
                  >
                    <MemberAvatar :member-id="request.memberId" :name="request.name" :photo="request.avatarUrl" size="md" />
                    <span class="sr-only">{{ copy.requests.openSheet(request.name) }}</span>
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

          <!-- 3 · Every chat: flat sections „Gespräche“ and „Gruppen“, no card fills or dividers (mock m1c). -->
          <InboxChatSections
            v-if="directRows.length || groupRows.length"
            :direct="directRows"
            :groups="groupRows"
            :selection="selection"
            @open-member="openMember"
            @group-info="groupInfoId = $event"
          />
          <p v-else class="flex flex-col gap-xxs py-sm" data-testid="inbox.noConversations">
            <span class="book-title text-callout">{{ copy.conversations.none }}</span>
            <span class="text-subhead text-ink-muted">{{ copy.conversations.noneText }}</span>
          </p>

          <!-- 4 · „Vorschläge · Alle Mitglieder“: the suggestion shelf and the list alternative to the map, one section as in mock m1c. -->
          <section key="people" data-testid="inbox.people">
            <div class="flex h-(--size-touch) items-center">
              <h2 class="eyebrow" data-testid="inbox.peopleHeading">{{ copy.members.combinedHeading }}</h2>
            </div>
            <div v-if="suggestions.length" data-testid="inbox.suggestions">
              <ul class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-md">
                <li v-for="one in suggestions" :key="one.memberId" class="flex w-(--size-cover-lg) shrink-0">
                  <button
                    type="button"
                    class="relative flex w-full flex-col gap-sm text-left"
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
                    <!-- `relative` on the button keeps this inside the row's scroller: a visually hidden box of a card
                         out of sight would widen the page. -->
                    <span class="sr-only">{{ copy.requests.openHint }}</span>
                  </button>
                </li>
              </ul>
            </div>
            <div class="flex flex-col rounded-lg bg-fill p-xs edge-faint">
              <button
                type="button"
                class="flex min-h-(--size-touch) w-full items-center gap-ms rounded-md px-xs text-left"
                data-testid="inbox.allMembers"
                :aria-expanded="membersOpen"
                aria-controls="inbox-members"
                @click="toggleMembers"
              >
                <span class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-surface text-ink-muted edge-faint" aria-hidden="true">
                  <UiIcon name="people" :size="18" />
                </span>
                <span class="min-w-0 flex-1 truncate text-body">{{ copy.members.more }}</span>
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
            </div>
          </section>
        </UiListMotion>
        </template>
      </div>
    </ShellGate>
    <GroupNewSheet />
    <!-- A group row's face opens its info (members, management, leave). -->
    <ChatGroupInfo v-if="groupInfoKept" v-model:open="groupInfoOpen" :conversation-id="groupInfoKept" />
    <InboxSelectionConfirm v-model:open="confirmOpen" :rows="selectedRows" @done="selection.clear()" />
    <FeatureIntroSheet v-if="memberId" v-model:open="introOpen" :intro="currentFeatureIntro" @dismiss="dismissIntro" />
  </div>
</template>

<style scoped>
/* Libellus' inset divider: a hairline under the text from the second row on. */
.row {
  position: relative;
  container-type: inline-size;
}
/* The face is a 40 px circle and the control around it a 44 px target, laid over the row's own padding (WCAG 2.5.8). */
.face-hit {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  margin: -2px;
}
/* And the name may take two lines before it is cut, the time column keeps its width (rem in a container query follows the
   font size: the row is 22 rem wide at 100 %, 11 rem at 200 %). */
@container (max-width: 17rem) {
  .text-column :deep(.link),
  .text-column :deep([data-testid='inbox.conversationName']) {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
    overflow-wrap: anywhere;
  }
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
