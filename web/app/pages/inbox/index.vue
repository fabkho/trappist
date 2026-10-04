<script setup lang="ts">
import { activityLabel } from '~/components/inbox/time'
import { inbox as copy } from '~/copy/inbox'
import { shell } from '~/copy/shell'
import { useInboxStore } from '~/stores/inbox'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

// Inbox (SPEC.md §4.4, #15), Bento (docs/DESIGN.md §7): two summary tiles, the
// requests waiting for her answer, the ones she sent, then the conversations as
// compact tiles by last activity. An unfinished profile sees the locked state
// (ShellGate). Every tap is forwarded to the store; this renders what it holds.
// `/inbox/<conversationId>` (the chat) is its own page.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'tab', mode: 'out-in' } })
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

function openMember(id: string) {
  void router.replace({ query: { ...route.query, mitglied: id } })
}

const latest = computed(() => {
  const row = store.latestUnread
  return row?.lastMessage ? { name: row.name, time: activityLabel(row.lastMessage.at) } : null
})
const loading = computed(() => store.isEmpty && (store.status === 'idle' || store.status === 'loading'))
const failed = computed(() => store.isEmpty && store.status === 'error')
const empty = computed(() => store.isEmpty && store.status === 'ready')
const content = computed(() => !store.isEmpty)

/**
 * A leaving block comes out of the flow (so the rest can slide into its gap)
 * but stays where it is: an absolutely positioned child of a flex column would
 * jump to the top, so its place is pinned before it goes.
 */
function pin(element: Element) {
  const el = element as HTMLElement
  el.style.top = `${el.offsetTop}px`
  el.style.left = `${el.offsetLeft}px`
  el.style.width = `${el.offsetWidth}px`
}
</script>

<template>
  <div>
    <ShellGate kind="inbox">
      <ShellNavBar :title="copy.title" />

      <InboxSkeleton v-if="loading" />

      <div v-else-if="failed" class="flex flex-col gap-md">
        <ErrorBanner data-testid="inbox.error">{{ store.error ?? copy.loadFailed }}</ErrorBanner>
        <AppButton tone="secondary" data-testid="inbox.retry" @click="store.load()">
          {{ copy.retry }}
        </AppButton>
      </div>

      <div v-else-if="empty" class="pt-xxl" data-testid="inbox.empty">
        <ShellEmptyState icon="inbox" :title="copy.empty.title" :text="copy.empty.text">
          <AppButton :block="false" data-testid="inbox.toMap" @click="navigateTo('/karte')">
            {{ copy.empty.toMap }}
          </AppButton>
        </ShellEmptyState>
      </div>

      <div v-else-if="content" class="flex flex-col gap-md">
        <ErrorBanner v-if="store.actionError" data-testid="inbox.actionError">{{ store.actionError }}</ErrorBanner>
        <!-- Push notifications, asked once after her first request or message (#18). -->
        <InboxPushPrompt />

        <TransitionGroup tag="div" name="inbox-block" @before-leave="pin" class="relative flex flex-col gap-md" data-testid="inbox.content">
          <InboxSummary
            key="summary"
            :unread="store.unreadTotal"
            :latest="latest"
            :requests="store.incoming"
          />

          <section v-if="store.incoming.length" key="incoming" class="flex flex-col gap-sm" data-testid="inbox.incoming">
            <div class="flex items-center gap-sm">
              <SectionLabel class="min-w-0 flex-1">{{ copy.requests.incoming }}</SectionLabel>
              <span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ store.incoming.length }}</span>
            </div>
            <TransitionGroup tag="ul" name="inbox-row" class="relative flex flex-col gap-sm" @before-leave="pin">
              <li v-for="request in store.incoming" :key="request.connectionId">
                <InboxRequestTile
                  :request="request"
                  @accept="store.accept(request.connectionId)"
                  @decline="store.decline(request.connectionId)"
                  @member="openMember(request.memberId)"
                />
              </li>
            </TransitionGroup>
          </section>

          <section v-if="store.outgoing.length" key="outgoing" class="flex flex-col gap-sm" data-testid="inbox.outgoing">
            <div class="flex items-center gap-sm">
              <SectionLabel class="min-w-0 flex-1">{{ copy.requests.outgoing }}</SectionLabel>
              <span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ store.outgoing.length }}</span>
            </div>
            <TransitionGroup tag="ul" name="inbox-row" class="relative flex flex-col gap-sm" @before-leave="pin">
              <li v-for="request in store.outgoing" :key="request.connectionId">
                <InboxSentTile
                  :request="request"
                  :confirming="store.confirmingWithdraw === request.connectionId"
                  @ask="store.askWithdraw(request.connectionId)"
                  @keep="store.keepRequest()"
                  @withdraw="store.withdraw(request.connectionId)"
                  @member="openMember(request.memberId)"
                />
              </li>
            </TransitionGroup>
          </section>

          <section key="conversations" class="flex flex-col gap-sm" data-testid="inbox.conversations">
            <div class="flex items-center gap-sm">
              <SectionLabel class="min-w-0 flex-1">{{ copy.conversations.heading }}</SectionLabel>
              <span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ store.conversations.length }}</span>
            </div>
            <!-- A member who left (#21) has no id any more: her conversation is keyed by its own. -->
            <TransitionGroup v-if="store.conversations.length" tag="ul" name="inbox-row" class="relative flex flex-col gap-sm" @before-leave="pin">
              <li v-for="conversation in store.conversations" :key="conversation.memberId ?? `departed:${conversation.conversationId}`">
                <InboxConversationTile :conversation="conversation" @member="openMember(conversation.memberId)" />
              </li>
            </TransitionGroup>
            <AppTile v-else tone="quiet" class="text-center" data-testid="inbox.noConversations">
              <p class="font-serif text-body font-medium text-ink italic">{{ copy.conversations.none }}</p>
              <p class="mt-xs text-caption text-ink-muted">{{ copy.conversations.noneText }}</p>
            </AppTile>
          </section>
        </TransitionGroup>
      </div>
    </ShellGate>
  </div>
</template>

<style scoped>
/* docs/MOTION.md. A row or a block that appears settles in (opacity and a short
   rise, `standard`, ease-out); one that goes quietly fades (`exit`, ease-in) and
   the rest slide into the gap (`move`, `standard`). The leaving element comes
   out of the flow, or nothing below it could move; Vue gives it the move class
   too, so `leave-active` is written after `move` and wins. */
.inbox-row-move,
.inbox-block-move {
  transition: transform var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1);
}
.inbox-row-enter-active,
.inbox-block-enter-active {
  transition:
    opacity var(--duration-standard) ease-out,
    transform var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1);
}
.inbox-row-leave-active,
.inbox-block-leave-active {
  position: absolute;
  transition: opacity var(--duration-exit) ease-in;
}
.inbox-row-enter-from,
.inbox-block-enter-from {
  opacity: 0;
  transform: translateY(var(--spacing-sm));
}
.inbox-row-leave-to,
.inbox-block-leave-to {
  opacity: 0;
}

/* Reduce Motion keeps the crossfade, drops every movement. */
@media (prefers-reduced-motion: reduce) {
  .inbox-row-enter-from,
  .inbox-block-enter-from {
    transform: none;
  }
  .inbox-row-move,
  .inbox-block-move {
    transition: none;
  }
}
</style>
