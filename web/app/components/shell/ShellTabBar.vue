<script setup lang="ts">
import type { UiTab } from '#ui/components/ui/TabBar.vue'
import { inbox as inboxCopy } from '~/copy/inbox'
import { orga as orgaCopy } from '~/copy/orga'
import { shell } from '~/copy/shell'
import { useInboxStore } from '~/stores/inbox'
import { useOrgaStore } from '~/stores/orga'
import { useRealtimeStore } from '~/stores/realtime'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

// Bookretreats' tabs on the layer's floating glass tab bar (UiTabBar, Libellus'
// own): Karte · Friends · Profil, and Orga for admins (docs/DESIGN.md §5). No
// avatar in a header: Profil is a tab (the owner). The bar slides away while
// she reads down and comes back on a short scroll up; the tab already showing,
// tapped again, scrolls back to the top. Labels are for assistive tech only.
//
// Karte and Friends stay reachable while the profile is unfinished — they open
// on their locked state — so a locked tab is a link with a lock on it, not a
// dead control. The test ids keep the tab's old key (`tabs.inbox`, `tabs.inboxDot`,
// `tabs.inboxLocked`): the route is `/friends`, the store is still the inbox's.
const route = useRoute()
const profile = useProfileStore()

// Locked only once a loaded profile is unfinished; before that, or when
// it could not be loaded, the tabs look open and the screens say what is wrong.
const locked = computed(() => profile.profile != null && !profile.isComplete)

// The dot on Friends: something unread, or a request waiting. The inbox store
// keeps the counts; here they are only kept current while the tabs are on
// screen — it reads the counts again on every tab change, when the app comes
// back to the foreground and on a slow clock (live events: store).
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
      stopFollowing = inbox.follow(id, () => route.path === '/friends', { poll: false })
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

// The Friends page reads the whole inbox itself; any other page only the counts,
// which is what makes the dot drop after a chat was read.
watch(
  () => route.path,
  (path) => {
    if (path !== '/friends' && memberId.value && !locked.value) void inbox.refreshSummary()
  },
)

// The 4th tab, Orga (spec 4.6, #23): only for admins (`my_role()`, read with the
// profile by the route middleware), never behind the profile gate — an admin
// without a profile uses it too. Its dot: a report is open. Read again on every
// tab change, like the inbox's counts.
const orgaStore = useOrgaStore()
const showOrgaDot = computed(() => orgaStore.reportsOpen > 0)
watch(
  () => [route.path, orgaStore.isAdmin] as const,
  ([path, isAdmin]) => {
    if (isAdmin && path !== '/orga') void orgaStore.refreshDot()
  },
  { immediate: true },
)

const tabs = computed<UiTab[]>(() => {
  const gated = (key: string, to: string, label: string, icon: UiTab['icon'], dot: boolean): UiTab => ({
    key,
    to,
    icon,
    label,
    testid: `tabs.${key}`,
    locked: locked.value,
    dot,
    ariaLabel: locked.value ? shell.tabs.locked(label) : dot ? inboxCopy.tabNews(label) : label,
  })
  return [
    gated('karte', '/karte', shell.tabs.karte, 'map', false),
    gated('inbox', '/friends', shell.tabs.inbox, 'people', showDot.value),
    { key: 'profil', to: '/profil', icon: 'person', label: shell.tabs.profil, testid: 'tabs.profil' },
    ...(orgaStore.isAdmin
      ? [
          {
            key: 'orga',
            to: '/orga',
            icon: 'orga',
            label: orgaCopy.tab,
            testid: 'tabs.orga',
            dot: showOrgaDot.value,
            ariaLabel: showOrgaDot.value ? orgaCopy.tabNews(orgaCopy.tab) : orgaCopy.tab,
          } satisfies UiTab,
        ]
      : []),
  ]
})
</script>

<template>
  <UiTabBar :items="tabs" :label="shell.tabs.label" data-testid="tabs.bar" />
</template>
