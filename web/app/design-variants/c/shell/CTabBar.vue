<script setup lang="ts">
import { inbox as inboxCopy } from '~/copy/inbox'
import { orga as orgaCopy } from '~/copy/orga'
import { shell } from '~/copy/shell'
import { useInboxStore } from '~/stores/inbox'
import { useOrgaStore } from '~/stores/orga'
import { useRealtimeStore } from '~/stores/realtime'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'
import CIcon from '../ui/CIcon.vue'

// Layout C's tab bar: Libellus' own (`components/shell/TabBar.vue`) — a small glass capsule
// floating over the content with nothing behind it (no fade, no scroll edge: its glass, edge and
// shadow set it apart), at iOS 26's proportions: 62 tall, 72 per tab, 26 px icons, `floatAbove`
// off the screen edge, and it slides away while the member reads down and comes back on a short
// scroll up. The current tab is full ink with a bolder stroke and a lamp dot, the others recede.
//
// Bookretreats' tabs: Karte, Friends, Profil (plus Orga for admins). Libellus opens the profile
// from an avatar in the header instead; the owner turned that down (it fights the map's filter
// chips), so Profil is a tab as today. Everything else is ShellTabBar's logic, forked unchanged: the inbox follow,
// the realtime events, the dots, the locked state and the Orga dot.
const route = useRoute()
const profile = useProfileStore()

// Locked only once a loaded profile is unfinished; before that, or when it could not be loaded,
// the tabs look open and the screens say what is wrong.
const locked = computed(() => profile.profile != null && !profile.isComplete)

// The dot on Friends: something unread, or a request waiting.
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

// Live: the member's channel patches the inbox as messages, reads and requests happen.
const realtime = useRealtimeStore()
const stopLive = [
  realtime.on('message.new', (event) => inbox.applyEvent(event)),
  realtime.on('message.read', (event) => inbox.applyEvent(event)),
  realtime.on('inbox.changed', (event) => inbox.applyEvent(event)),
  realtime.on('resync', () => inbox.resync()),
]
onBeforeUnmount(() => stopLive.forEach((stop) => stop()))

// The Friends page reads the whole inbox itself; any other page only the counts.
watch(
  () => route.path,
  (path) => {
    if (path !== '/inbox' && memberId.value && !locked.value) void inbox.refreshSummary()
  },
)

// Orga (spec 4.6): only for admins, never behind the profile gate. Its dot: a report is open.
const orgaStore = useOrgaStore()
const showOrgaDot = computed(() => orgaStore.reportsOpen > 0)
watch(
  () => [route.path, orgaStore.isAdmin] as const,
  ([path, isAdmin]) => {
    if (isAdmin && path !== '/orga') void orgaStore.refreshDot()
  },
  { immediate: true },
)

type TabItem = { key: 'karte' | 'inbox' | 'profil' | 'orga'; to: string; label: string; gated: boolean }
const items = computed<TabItem[]>(() => [
  { key: 'karte', to: '/karte', label: shell.tabs.karte, gated: true },
  { key: 'inbox', to: '/inbox', label: 'Friends', gated: true },
  { key: 'profil', to: '/profil', label: shell.tabs.profil, gated: false },
  ...(orgaStore.isAdmin ? [{ key: 'orga', to: '/orga', label: orgaCopy.tab, gated: false } as const] : []),
])
const icons = { karte: 'map', inbox: 'people', profil: 'person', orga: 'orga' } as const

function ariaLabel(item: TabItem): string {
  if (item.gated && locked.value) return shell.tabs.locked(item.label)
  if (item.key === 'inbox' && showDot.value) return inboxCopy.tabNews(item.label)
  if (item.key === 'orga' && showOrgaDot.value) return orgaCopy.tabNews(item.label)
  return item.label
}

const isActive = (to: string) => route.path === to || route.path.startsWith(`${to}/`)

// The bar slides away while the page scrolls down and comes back on a short scroll up, at the
// top and at the end of the page (Libellus' useHideOnScroll, docs/MOTION.md "Tab bar away").
// Never with Reduce Motion on, and never once focus is in the bar.
const REVEAL = 24
const away = ref(false)
let last = 0
function onScroll() {
  const y = window.scrollY
  const end = document.documentElement.scrollHeight - window.innerHeight - 2
  if (y <= 0 || y >= end) away.value = false
  else if (y > last + 6) away.value = true
  else if (y < last - REVEAL) away.value = false
  last = y
}
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  last = window.scrollY
  window.addEventListener('scroll', onScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
const reveal = () => (away.value = false)

/** The tab already showing, tapped again: back to its top, as iOS does. */
function tapped(event: MouseEvent, to: string) {
  if (!isActive(to)) return
  event.preventDefault()
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <nav
    :aria-label="shell.tabs.label"
    class="bar float-bottom glass fixed left-1/2 z-20 flex -translate-x-1/2 rounded-pill px-xs edge shadow-float"
    :class="away && 'away'"
    :data-away="away || undefined"
    data-testid="tabs.bar"
    @focusin="reveal"
  >
    <NuxtLink
      v-for="item in items"
      :key="item.key"
      :to="item.to"
      :aria-label="ariaLabel(item)"
      :aria-current="isActive(item.to) ? 'page' : undefined"
      :data-testid="`tabs.${item.key}`"
      class="tab"
      :class="item.gated && locked ? 'text-ink-ghost' : isActive(item.to) ? 'text-ink' : 'text-ink-faint'"
      @click="tapped($event, item.to)"
    >
      <span class="relative flex">
        <CIcon :name="icons[item.key]" :bold="isActive(item.to)" />
        <span
          v-if="item.key === 'inbox' && showDot"
          class="news"
          data-testid="tabs.inboxDot"
          aria-hidden="true"
        />
        <span v-if="item.key === 'orga' && showOrgaDot" class="news" data-testid="tabs.orgaDot" aria-hidden="true" />
        <span
          v-if="item.gated && locked"
          class="absolute -right-sm -bottom-xs flex items-center justify-center rounded-pill bg-surface text-ink-faint"
          :data-testid="`tabs.${item.key}Locked`"
        >
          <CIcon name="lock" :size="12" bold />
        </span>
      </span>
      <span class="sr-only">{{ item.label }}</span>
      <span class="dot" :class="isActive(item.to) ? 'opacity-100' : 'opacity-0'" aria-hidden="true" />
    </NuxtLink>
  </nav>
</template>

<style scoped>
/* iOS 26's tab bar, from Libellus' tokens only: a 62 pt capsule of 72 pt tabs with 26 px icons. */
.tab {
  position: relative;
  display: flex;
  width: var(--size-tab);
  height: var(--size-tab-bar);
  align-items: center;
  justify-content: center;
  transition: color var(--duration-quick) var(--ease-standard);
}

.tab svg {
  width: var(--size-tab-icon);
  height: var(--size-tab-icon);
}

/* Away and back: down past the screen edge and out, transform and opacity only. */
.bar {
  transition:
    transform var(--duration-standard) var(--ease-standard),
    opacity var(--duration-standard) var(--ease-standard);
}

.bar.away {
  pointer-events: none;
  opacity: 0;
  transform: translate(-50%, calc(100% + var(--float-bottom)));
  transition-duration: var(--duration-exit);
  transition-timing-function: var(--ease-exit);
}

/* 6 under the icon (`xs` + `xxs`), less the dot's own `xs`. */
.dot {
  position: absolute;
  bottom: calc((var(--size-tab-bar) - var(--size-tab-icon)) / 2 - var(--spacing-xs) * 2 - var(--spacing-xxs));
  width: var(--spacing-xs);
  height: var(--spacing-xs);
  border-radius: var(--radius-pill);
  background: var(--color-accent);
  transition: opacity var(--duration-quick) var(--ease-standard);
}

/* Something waits in that tab: the lamp as a small dot on the icon's shoulder. */
.news {
  position: absolute;
  top: -1px;
  right: -2px;
  width: var(--spacing-sm);
  height: var(--spacing-sm);
  border-radius: var(--radius-pill);
  background: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-surface);
}
</style>
