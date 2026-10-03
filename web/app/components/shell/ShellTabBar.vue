<script setup lang="ts">
import { inbox as inboxCopy } from '~/copy/inbox'
import { shell } from '~/copy/shell'
import { useInboxStore } from '~/stores/inbox'
import { useRealtimeStore } from '~/stores/realtime'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

// The floating pill (docs/DESIGN.md §5): `surfaceLowest` at 92 % over a blur,
// the only translucent surface in the app. Karte and Inbox stay reachable while
// the profile is unfinished — they open on their locked state — so a locked tab
// is a link with a lock on it, not a dead control.
const route = useRoute()
const profile = useProfileStore()

// Locked only once a loaded profile is unfinished; before that, or when
// it could not be loaded, the tabs look open and the screens say what is wrong.
const locked = computed(() => profile.profile != null && !profile.isComplete)

// The dot on Inbox (docs/DESIGN.md §5): something unread, or a request waiting.
// The inbox store keeps the counts; here they are only kept current while the
// tabs are on screen — it reads the counts again on every tab change, when the
// app comes back to the foreground and on a slow clock (live events: store).
const inbox = useInboxStore()
const session = useSessionStore()
const memberId = computed(() => session.user?.id ?? profile.profile?.id ?? null)
const showDot = computed(() => !locked.value && inbox.hasNews)

let stopFollowing: (() => void) | null = null
watch(
  [memberId, locked],
  ([id, isLocked]) => {
    stopFollowing?.()
    stopFollowing = null
    if (id && !isLocked) {
      stopFollowing = inbox.follow(id, () => route.path === '/inbox', { poll: false })
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => stopFollowing?.())

// Live: the member's channel (stores/realtime.ts) patches the inbox as messages,
// reads and requests happen, and a resync after a drop reads it again.
const realtime = useRealtimeStore()
const stopLive = [
  realtime.on('message.new', (event) => inbox.applyEvent(event)),
  realtime.on('message.read', (event) => inbox.applyEvent(event)),
  realtime.on('inbox.changed', (event) => inbox.applyEvent(event)),
  realtime.on('resync', () => inbox.resync()),
]
onBeforeUnmount(() => stopLive.forEach((stop) => stop()))

// The Inbox page reads the whole inbox itself; any other page only the counts,
// which is what makes the dot drop after a chat was read.
watch(
  () => route.path,
  (path) => {
    if (path !== '/inbox' && memberId.value && !locked.value) void inbox.refreshSummary()
  },
)

const items = [
  { key: 'karte', to: '/karte', icon: 'map', label: shell.tabs.karte, gated: true },
  { key: 'inbox', to: '/inbox', icon: 'inbox', label: shell.tabs.inbox, gated: true },
  { key: 'profil', to: '/profil', icon: 'person', label: shell.tabs.profil, gated: false },
] as const

const isActive = (to: string) => route.path === to || route.path.startsWith(`${to}/`)
</script>

<template>
  <nav
    :aria-label="shell.tabs.label"
    class="tab-bar fixed inset-x-md z-20 mx-auto flex h-(--size-row-min) max-w-(--size-max-content) items-center rounded-pill bg-surface-lowest/92 shadow-chrome backdrop-blur-md"
    data-testid="tabs.bar"
  >
    <NuxtLink
      v-for="item in items"
      :key="item.key"
      :to="item.to"
      :aria-label="
        item.gated && locked
          ? shell.tabs.locked(item.label)
          : item.key === 'inbox' && showDot
            ? inboxCopy.tabNews(item.label)
            : item.label
      "
      :aria-current="isActive(item.to) ? 'page' : undefined"
      :data-testid="`tabs.${item.key}`"
      class="flex min-h-(--size-touch) flex-1 flex-col items-center justify-center gap-xs rounded-pill focus-visible:outline-2 focus-visible:outline-accent"
      :class="
        item.gated && locked
          ? 'text-ink-faint opacity-60'
          : isActive(item.to)
            ? 'text-accent'
            : 'text-ink-faint'
      "
    >
      <span class="relative">
        <ShellIcon :name="item.icon" :stroke="isActive(item.to) ? 1.8 : 1.5" />
        <span
          v-if="item.key === 'inbox' && showDot"
          class="absolute -top-xs -right-xs size-sm rounded-pill bg-accent ring-2 ring-surface-lowest"
          data-testid="tabs.inboxDot"
        />
        <span
          v-if="item.gated && locked"
          class="absolute -right-sm -bottom-xs flex items-center justify-center rounded-pill bg-surface-lowest text-ink-muted"
          :data-testid="`tabs.${item.key}Locked`"
        >
          <ShellIcon name="lock" size="xs" :stroke="2" />
        </span>
      </span>
      <span class="text-overline font-semibold tracking-overline uppercase">{{ item.label }}</span>
    </NuxtLink>
  </nav>
</template>

<style scoped>
/* The home indicator is the device's: the pill floats `md` above it. */
.tab-bar {
  bottom: calc(env(safe-area-inset-bottom) + var(--spacing-md));
}
</style>
