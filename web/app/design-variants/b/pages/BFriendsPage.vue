<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { activityLabel } from '~/components/inbox/time'
import { genreNames } from '~/copy/genres'
import { inbox as copy } from '~/copy/inbox'
import { member as memberCopy } from '~/copy/member'
import { shell } from '~/copy/shell'
import { DELETED_MEMBER_NAME } from '~/data/chat'
import type { Book } from '~/data/profile'
import { createMembers, type MapMember, type MemberProfile } from '~/data/members'
import { useInboxStore } from '~/stores/inbox'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'
import BCover from '../kit/BCover.vue'
import BFigure from '../kit/BFigure.vue'
import BHead from '../kit/BHead.vue'
import BHero from '../kit/BHero.vue'
import BLabel from '../kit/BLabel.vue'
import BRow from '../kit/BRow.vue'
import BShelf from '../kit/BShelf.vue'
import BStack from '../kit/BStack.vue'
import { reasonsBetween, summary, type Reason, type Side } from '../kit/reasons'

// "Friends" in design language B (layout-sketches/friends.png, column "B · Heute", and
// b-1-leute.png): today's date over the big title, then the one thing that waits — her first
// incoming request as the hero, with her face, the reason you two fit and the two answers.
// Under it "Ungelesen" as a figure, the conversations as rows (no tiles), the sent requests as
// one row of stacked faces that opens, and members she might like as covers on a shelf.
// The logic is pages/inbox/index.vue's, unchanged; only the presentation is new.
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
const empty = computed(() => store.isEmpty && store.status === 'ready')
const content = computed(() => !store.isEmpty)

// ------------------------------------------------------------------ the head

/** "Dienstag · 6. Oktober" — the eyebrow of a tab in language B. */
const today = computed(() => {
  const now = new Date()
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...options }).format(now)
  return `${part({ weekday: 'long' })} · ${part({ day: 'numeric', month: 'long' })}`
})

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

// ------------------------------------------------------------- sent requests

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

/** My side of a reason, from my own profile (as BProfileBody builds it). */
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

const firstRequest = computed(() => store.incoming[0] ?? null)
const restRequests = computed(() => store.incoming.slice(1))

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

/** The title set in Lora inside a reason: the sentence split before the book. */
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
  for (const request of store.incoming) ids.add(request.memberId)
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
    if (reasons.length) picked.push({ member: m, reasons, book: reasons.find((r) => r.book)?.book ?? null })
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
      <BHead :eyebrow="today" title="Friends" />

      <InboxSkeleton v-if="loading" />

      <div v-else-if="failed" class="b-friends__stack">
        <ErrorBanner data-testid="inbox.error">{{ store.error ?? copy.loadFailed }}</ErrorBanner>
        <AppButton tone="secondary" data-testid="inbox.retry" @click="store.load()">
          {{ copy.retry }}
        </AppButton>
      </div>

      <div v-else-if="empty" class="b-friends__empty" data-testid="inbox.empty">
        <ShellEmptyState icon="inbox" :title="copy.empty.title" :text="copy.empty.text">
          <AppButton :block="false" data-testid="inbox.toMap" @click="navigateTo('/karte')">
            {{ copy.empty.toMap }}
          </AppButton>
        </ShellEmptyState>
      </div>

      <div v-else-if="content" class="b-friends" data-testid="inbox.content">
        <ErrorBanner v-if="store.actionError" class="b-friends__banner" data-testid="inbox.actionError">
          {{ store.actionError }}
        </ErrorBanner>
        <!-- Push notifications, asked once after her first request or message (#18). -->
        <InboxPushPrompt />

        <!-- 1 · The one thing that waits: her first request, whole. -->
        <section v-if="firstRequest" data-testid="inbox.incoming">
          <BLabel :count="store.incoming.length">Wartet auf dich</BLabel>
          <BHero
            :member-id="firstRequest.memberId"
            :name="firstRequest.name"
            data-testid="inbox.request"
            :data-member-id="firstRequest.memberId"
          >
            <button
              type="button"
              class="b-friends__who"
              :aria-label="copy.requests.openSheet(firstRequest.name)"
              data-testid="inbox.requestMember"
              @click="openMember(firstRequest.memberId)"
            >
              <AppAvatar
                :member-id="firstRequest.memberId"
                :name="firstRequest.name"
                :photo="firstRequest.avatarUrl ?? undefined"
                size="lg"
              />
              <span class="b-friends__whoText">
                <span class="b-friends__whoName">
                  <span class="b-friends__nameBig" data-testid="inbox.requestName">{{ firstRequest.name }}</span>
                  <MemberHostBadge v-if="firstRequest.isHost" />
                </span>
                <span class="b-friends__cap">{{ firstRequest.city }} · möchte dich kennenlernen</span>
              </span>
            </button>

            <div v-if="heroShared && heroLead" class="b-friends__well">
              <BCover
                v-if="heroShared.book"
                :title="heroShared.book.title"
                :author="heroShared.book.author"
                size="sm"
              />
              <p class="b-friends__wellText">
                <span class="b-friends__wellLabel">Was euch verbindet</span>
                <span>
                  {{ heroLead.lead
                  }}<i v-if="heroLead.book" class="b-friends__i">{{ heroLead.book }}</i
                  >{{ heroLead.tail }}
                </span>
                <span v-if="heroShared.more" class="b-friends__wellMore">{{ heroShared.more }}</span>
              </p>
            </div>

            <div class="b-friends__acts">
              <AppButton :block="false" data-testid="inbox.accept" @click="store.accept(firstRequest.connectionId)">
                {{ copy.requests.accept }}
              </AppButton>
              <AppButton
                tone="tertiary"
                :block="false"
                data-testid="inbox.decline"
                @click="store.decline(firstRequest.connectionId)"
              >
                {{ copy.requests.decline }}
              </AppButton>
            </div>
          </BHero>

          <!-- Everybody else who asked: rows under the hero, answered right there. -->
          <ul v-if="restRequests.length" class="b-friends__list b-friends__list--more">
            <li v-for="request in restRequests" :key="request.connectionId">
              <BRow class="b-friends__row" data-testid="inbox.request" :data-member-id="request.memberId">
                <template #lead>
                  <button
                    type="button"
                    class="b-friends__face"
                    :aria-label="copy.requests.openSheet(request.name)"
                    data-testid="inbox.requestMember"
                    @click="openMember(request.memberId)"
                  >
                    <AppAvatar
                      :member-id="request.memberId"
                      :name="request.name"
                      :photo="request.avatarUrl ?? undefined"
                      size="md"
                    />
                  </button>
                </template>
                <span class="b-friends__name" data-testid="inbox.requestName">{{ request.name }}</span>
                <span class="b-friends__prev">{{ request.city }} · möchte dich kennenlernen</span>
                <template #end>
                  <span class="b-friends__smallActs">
                    <button
                      type="button"
                      class="b-friends__small b-friends__small--yes"
                      data-testid="inbox.accept"
                      @click="store.accept(request.connectionId)"
                    >
                      {{ copy.requests.accept }}
                    </button>
                    <button
                      type="button"
                      class="b-friends__small"
                      data-testid="inbox.decline"
                      @click="store.decline(request.connectionId)"
                    >
                      {{ copy.requests.decline }}
                    </button>
                  </span>
                </template>
              </BRow>
            </li>
          </ul>
        </section>

        <!-- 2 · What is unread, as a figure. -->
        <BFigure
          v-if="store.unreadTotal > 0"
          first
          class="b-friends__figure"
          label="Ungelesen"
          :value="store.unreadTotal"
          :caption="latest ? copy.summary.unreadFrom(shortName(latest.name), latest.time) : null"
          :to="newestUnread"
          data-testid="inbox.unread"
        />

        <!-- 3 · The conversations, as rows. -->
        <section data-testid="inbox.conversations">
          <BLabel :count="store.conversations.length">{{ copy.conversations.heading }}</BLabel>
          <!-- A member who left (#21) has no id any more: her conversation is keyed by its own. -->
          <ul v-if="store.conversations.length" class="b-friends__list">
            <li
              v-for="conversation in store.conversations"
              :key="conversation.memberId ?? `departed:${conversation.conversationId}`"
            >
              <BRow
                class="b-friends__row"
                data-testid="inbox.conversation"
                :data-conversation-id="conversation.conversationId"
                :data-member-id="conversation.memberId"
                :data-unread="conversation.unread"
                :data-departed="conversation.departed || undefined"
                :aria-busy="conversation.pending || undefined"
              >
                <template #lead>
                  <span v-if="conversation.departed" data-testid="inbox.conversationAvatar">
                    <AppAvatar :member-id="null" :name="conversation.name" size="md" />
                  </span>
                  <button
                    v-else
                    type="button"
                    class="b-friends__face"
                    :aria-label="copy.requests.openSheet(conversation.name)"
                    data-testid="inbox.conversationAvatar"
                    @click="openMember(conversation.memberId)"
                  >
                    <AppAvatar
                      :member-id="conversation.memberId"
                      :name="conversation.name"
                      :photo="conversation.avatarUrl ?? undefined"
                      size="md"
                    />
                  </button>
                </template>

                <span class="b-friends__nameLine">
                  <NuxtLink
                    v-if="openable(conversation)"
                    :to="`/inbox/${conversation.conversationId}`"
                    class="b-friends__name b-friends__link"
                    :aria-label="conversationLabel(conversation)"
                    data-testid="inbox.conversationLink"
                  >
                    {{ conversation.name }}
                  </NuxtLink>
                  <span v-else class="b-friends__name" data-testid="inbox.conversationName">{{ conversation.name }}</span>
                  <MemberHostBadge v-if="conversation.isHost && !conversation.departed" />
                </span>
                <span
                  class="b-friends__prev"
                  :class="{ 'b-friends__prev--unread': conversation.unread }"
                  data-testid="inbox.conversationPreview"
                >
                  {{ preview(conversation) }}
                </span>

                <template #end>
                  <span class="b-friends__meta">
                    <span class="b-friends__time" data-testid="inbox.conversationTime">{{ time(conversation) }}</span>
                    <span
                      v-if="conversation.unread"
                      class="b-friends__dot"
                      data-testid="inbox.unreadBadge"
                      aria-hidden="true"
                    />
                  </span>
                </template>
              </BRow>
            </li>

            <!-- 4 · Everything she asked for herself: one row of faces that opens. -->
            <li v-if="store.outgoing.length">
              <BRow
                button
                class="b-friends__row"
                :last="!sentOpen"
                chevron
                data-testid="inbox.outgoing"
                :aria-expanded="sentOpen"
                @click="sentOpen = !sentOpen"
              >
                <template #lead>
                  <BStack
                    :faces="store.outgoing.map((r) => ({ memberId: r.memberId, name: r.name, photo: r.avatarUrl }))"
                  />
                </template>
                <span class="b-friends__plain">{{ copy.requests.outgoing }}</span>
                <template #end>
                  <span class="b-friends__count">{{ store.outgoing.length }}</span>
                </template>
              </BRow>
            </li>
          </ul>

          <p v-else class="b-friends__none" data-testid="inbox.noConversations">
            <span class="b-friends__noneTitle">{{ copy.conversations.none }}</span>
            <span class="b-friends__cap">{{ copy.conversations.noneText }}</span>
          </p>
        </section>

        <!-- The sent requests, opened: each one can be taken back here. -->
        <ul v-if="sentOpen && store.outgoing.length" class="b-friends__list b-friends__list--sent">
          <li v-for="request in store.outgoing" :key="request.connectionId">
            <BRow class="b-friends__row" data-testid="inbox.sent" :data-member-id="request.memberId">
              <template #lead>
                <button
                  type="button"
                  class="b-friends__face"
                  :aria-label="copy.requests.openSheet(request.name)"
                  data-testid="inbox.sentMember"
                  @click="openMember(request.memberId)"
                >
                  <AppAvatar
                    :member-id="request.memberId"
                    :name="request.name"
                    :photo="request.avatarUrl ?? undefined"
                    size="md"
                  />
                </button>
              </template>
              <span class="b-friends__name" data-testid="inbox.sentName">{{ request.name }}</span>
              <span class="b-friends__prev">{{ request.city }}</span>
              <template #end>
                <span v-if="store.confirmingWithdraw !== request.connectionId" class="b-friends__smallActs">
                  <button
                    type="button"
                    class="b-friends__small"
                    :aria-label="copy.requests.sentLabel(request.name)"
                    data-testid="inbox.sentButton"
                    @click="store.askWithdraw(request.connectionId)"
                  >
                    {{ copy.requests.withdraw }}
                  </button>
                </span>
                <span v-else class="b-friends__smallActs" role="group" :aria-label="copy.requests.withdrawAsk">
                  <span class="b-friends__ask" data-testid="inbox.withdrawAsk">{{ copy.requests.withdrawAsk }}</span>
                  <button
                    type="button"
                    class="b-friends__small"
                    data-testid="inbox.withdrawKeep"
                    @click="store.keepRequest()"
                  >
                    {{ copy.requests.keep }}
                  </button>
                  <button
                    type="button"
                    class="b-friends__small b-friends__small--no"
                    data-testid="inbox.withdrawConfirm"
                    @click="store.withdraw(request.connectionId)"
                  >
                    {{ copy.requests.withdraw }}
                  </button>
                </span>
              </template>
            </BRow>
          </li>
        </ul>

        <!-- 5 · Who she might like, each with the book that connects them. -->
        <section v-if="suggestions.length" data-testid="inbox.suggestions">
          <BLabel>
            Vielleicht passt ihr zusammen
            <template #end>
              <NuxtLink to="/karte" class="b-friends__all">Alle Mitglieder ›</NuxtLink>
            </template>
          </BLabel>
          <BShelf>
            <button
              v-for="one in suggestions"
              :key="one.member.id"
              type="button"
              class="b-friends__card"
              :aria-label="copy.requests.openSheet(one.member.name)"
              data-testid="inbox.suggestion"
              @click="openMember(one.member.id)"
            >
              <span class="b-friends__cardArt" :class="{ 'b-friends__cardArt--face': !one.book }">
                <BCover v-if="one.book" :title="one.book.title" :author="one.book.author" size="lg" />
                <AppAvatar
                  :member-id="one.member.id"
                  :name="one.member.name"
                  :photo="one.member.avatarUrl ?? undefined"
                  :size="one.book ? 'md' : 'xl'"
                  :class="one.book ? 'b-friends__cardFace' : ''"
                />
              </span>
              <span class="b-friends__name">{{ one.member.name }}</span>
              <span class="b-friends__cap">
                {{ one.member.city }} · {{ alsoLine(one.reasons).lead }}
                <i v-if="alsoLine(one.reasons).em" class="b-friends__i">{{ alsoLine(one.reasons).em }}</i>
              </span>
            </button>
          </BShelf>
        </section>
      </div>
    </ShellGate>
  </div>
</template>

<style scoped>
.b-friends {
  display: flex;
  flex-direction: column;
}
.b-friends__stack {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-md);
}
.b-friends__empty {
  padding-top: var(--spacing-xxl);
}
.b-friends__banner {
  margin-bottom: var(--spacing-md);
}

/* --- the hero: her face, the reason, the two answers --------------------- */
.b-friends__who {
  all: unset;
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.b-friends__who:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 3px;
  border-radius: var(--radius-md);
}
.b-friends__whoText {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}
.b-friends__whoName {
  display: flex;
  align-items: center;
  gap: var(--spacing-xs);
  min-width: 0;
}
.b-friends__nameBig {
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-title);
  line-height: var(--text-title--line-height);
  color: var(--color-ink);
  overflow-wrap: anywhere;
}
.b-friends__cap {
  display: block;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
}
.b-friends__well {
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
  margin-top: var(--spacing-md);
  padding: var(--spacing-sm);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-surface-low) 80%, transparent);
}
.b-friends__wellText {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
  color: var(--color-ink);
}
.b-friends__wellLabel {
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  font-weight: 600;
  color: var(--color-ink-muted);
}
.b-friends__wellMore {
  color: var(--color-ink-faint);
}
.b-friends__i {
  font-family: var(--font-serif);
  font-style: italic;
}
.b-friends__acts {
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-md);
}
.b-friends__acts > :first-child {
  flex: 1;
}

/* --- rows ---------------------------------------------------------------- */
.b-friends__list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.b-friends__list--more {
  margin-top: var(--spacing-sm);
}
.b-friends__list--sent {
  margin-top: calc(-1 * var(--spacing-xs));
  padding-left: var(--spacing-md);
}
.b-friends__row {
  position: relative;
}
.b-friends__face {
  all: unset;
  display: flex;
  cursor: pointer;
  position: relative;
  z-index: 1;
  -webkit-tap-highlight-color: transparent;
}
.b-friends__face:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
  border-radius: var(--radius-pill);
}
.b-friends__nameLine {
  display: flex;
  align-items: center;
  gap: var(--spacing-xs);
  min-width: 0;
}
.b-friends__name {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  color: var(--color-ink);
}
.b-friends__link {
  text-decoration: none;
}
.b-friends__link::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: var(--radius-sm);
}
.b-friends__link:focus-visible::after {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: -2px;
}
.b-friends__plain {
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  color: var(--color-ink);
}
.b-friends__prev {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
}
.b-friends__prev--unread {
  font-weight: 500;
  color: var(--color-ink);
}
.b-friends__meta {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--spacing-sm);
  align-self: flex-start;
  padding-top: 3px;
}
.b-friends__time {
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.b-friends__dot {
  width: 9px;
  height: 9px;
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
}
.b-friends__count {
  flex-shrink: 0;
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
  font-variant-numeric: tabular-nums;
}
.b-friends__figure {
  margin-top: var(--spacing-lg);
}

/* --- the small answers in a row ------------------------------------------ */
.b-friends__smallActs {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: var(--spacing-xs);
  position: relative;
  z-index: 1;
}
.b-friends__ask {
  font-size: var(--text-caption);
  color: var(--color-ink-muted);
  white-space: nowrap;
}
.b-friends__small {
  all: unset;
  display: inline-flex;
  min-height: 34px;
  align-items: center;
  padding: 0 var(--spacing-md);
  border-radius: var(--radius-pill);
  font-size: var(--text-caption);
  font-weight: 500;
  color: var(--color-accent);
  white-space: nowrap;
  cursor: pointer;
}
.b-friends__small--yes {
  background: var(--color-accent);
  color: var(--color-on-accent);
}
.b-friends__small--no {
  color: var(--color-error);
}
.b-friends__small:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
}

/* --- no conversations yet ------------------------------------------------- */
.b-friends__none {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: var(--spacing-sm) 0 var(--spacing-md);
}
.b-friends__noneTitle {
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-body);
  color: var(--color-ink);
}

/* --- suggestions ---------------------------------------------------------- */
.b-friends__all {
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
  text-decoration: none;
  white-space: nowrap;
}
.b-friends__card {
  all: unset;
  display: flex;
  width: 150px;
  flex-shrink: 0;
  flex-direction: column;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
.b-friends__card:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 3px;
  border-radius: var(--radius-md);
}
.b-friends__cardArt {
  position: relative;
  display: block;
  height: 144px;
  margin-bottom: var(--spacing-sm);
}
.b-friends__cardArt--face {
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-lg);
  background: var(--color-surface-low);
}
.b-friends__cardFace {
  position: absolute;
  left: 66px;
  bottom: -6px;
  box-shadow: 0 0 0 3px var(--color-surface);
}
</style>
