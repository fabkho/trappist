<script setup lang="ts">
import type { UiTab } from '#ui/components/ui/TabBar.vue'
import { feed as feedCopy } from '~/copy/feed'
import { inbox as inboxCopy } from '~/copy/inbox'
import { orga as orgaCopy } from '~/copy/orga'
import { shell } from '~/copy/shell'
import { useFeedStore } from '~/stores/feed'
import { useInboxStore } from '~/stores/inbox'
import { useOrgaStore } from '~/stores/orga'
import { useRealtimeStore } from '~/stores/realtime'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

// Bookretreats' tabs on the layer's floating glass tab bar (UiTabBar, Libellus'
// own): Karte · Friends · Feed · Profil, and Orga for admins (docs/DESIGN.md §5). No
// avatar in a header: Profil is a tab (the owner). The bar slides away while
// she reads down and comes back on a short scroll up; the tab already showing,
// tapped again, scrolls back to the top. Labels are for assistive tech only.
//
// The Profil tab shows her own face, like Instagram's: her photo or her initials (MemberAvatar,
// small, with the avatar's hairline ring), and the active tab is a ring in ink around it. Before her
// profile has loaded it is the neutral face (the outline of a person in the same circle). The tab's
// label stays "Profil" (assistive tech reads the link's name, the face is decoration). The name comes from the
// content, a visually hidden "Profil" next to the face, and the link carries an empty `aria-label`
// (accname ignores an empty one): the face's initials are visible text, and an `aria-label` that does not
// contain them fails WCAG 2.5.3 (Label in Name; axe `label-content-name-mismatch`). A base fix would be a
// UiTabBar that leaves the `aria-label` off a tab whose icon slot is drawn.
//
// Karte and Friends stay reachable while the profile is unfinished — they open
// on their locked state — so a locked tab is a link with a lock on it, not a
// dead control. The test ids keep the tab's old key (`tabs.inbox`, `tabs.inboxDot`,
// `tabs.inboxLocked`): the route is `/friends`, the store is still the inbox's.
const route = useRoute()
const profile = useProfileStore()

/** How old the Feed's and the Orga's dot may be before a tab change reads it again (r10: the database's load). */
const DOT_FRESH_MS = 60_000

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

// Friends itself is read as soon as the browser is idle (usePreloadFriends), so
// the tab opens on its data instead of skeletons.
const preload = usePreloadFriends()
let stopFollowing: (() => void) | null = null
watch(
  [memberId, locked, () => profile.isComplete],
  ([id, isLocked, complete]) => {
    stopFollowing?.()
    stopFollowing = null
    preload.cancel()
    if (id && !isLocked) {
      stopFollowing = inbox.follow(id, () => route.path === '/friends', { poll: false })
      // Only once her profile is known to be finished: before that Friends is the locked state.
      if (complete) preload.schedule(id)
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  stopFollowing?.()
  preload.cancel()
})

// Live: the member's channel (stores/realtime.ts) patches the inbox as messages,
// reads and requests happen, and a resync after a drop or a return to the app
// reads it again: the whole inbox on Friends, the dot's counts elsewhere (r10).
const realtime = useRealtimeStore()
const stopLive = [
  realtime.on('message.new', (event) => inbox.applyEvent(event)),
  realtime.on('message.read', (event) => inbox.applyEvent(event)),
  realtime.on('inbox.changed', (event) => inbox.applyEvent(event)),
  realtime.on('resync', () => inbox.resync(route.path === '/friends')),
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

// The dot on Feed: an announcement of the Orga (the pinned post) she has not seen on this device, and only that.
// Which post is pinned is read again on tab changes at most once a minute (r10: `feed_pinned` builds the whole
// post), and when the live channel resyncs; on the Feed its own read brings the pinned post along.
const feed = useFeedStore()
const showFeedDot = computed(() => !locked.value && feed.announcementUnseen)
watch(
  [memberId, locked, () => route.path] as const,
  ([id, isLocked, path]) => {
    if (id && !isLocked && path !== '/feed') void feed.refreshPinned(id, { ifOlderThan: DOT_FRESH_MS })
  },
  { immediate: true },
)
onBeforeUnmount(
  realtime.on('resync', () => memberId.value && !locked.value && route.path !== '/feed' && void feed.refreshPinned(memberId.value)),
)

// The last tab, Orga (spec 4.6, #23): only for admins (`my_role()`, read with the
// profile by the route middleware), never behind the profile gate — an admin
// without a profile uses it too. Its dot: a report is open. Read again on tab
// changes at most once a minute, like the Feed's dot.
const orgaStore = useOrgaStore()
const showOrgaDot = computed(() => orgaStore.reportsOpen > 0)
watch(
  () => [route.path, orgaStore.isAdmin] as const,
  ([path, isAdmin]) => {
    if (isAdmin && path !== '/orga') void orgaStore.refreshDot({ ifOlderThan: DOT_FRESH_MS })
  },
  { immediate: true },
)

const tabs = computed<UiTab[]>(() => {
  const gated = (
    key: string,
    to: string,
    label: string,
    icon: UiTab['icon'],
    dot: boolean,
    news: (tab: string) => string = inboxCopy.tabNews,
  ): UiTab => ({
    key,
    to,
    icon,
    label,
    testid: `tabs.${key}`,
    locked: locked.value,
    dot,
    ariaLabel: locked.value ? shell.tabs.locked(label) : dot ? news(label) : label,
  })
  return [
    gated('karte', '/karte', shell.tabs.karte, 'map', false),
    gated('inbox', '/friends', shell.tabs.inbox, 'people', showDot.value),
    gated('feed', '/feed', shell.tabs.feed, 'feed', showFeedDot.value, feedCopy.tabNews),
    { key: 'profil', to: '/profil', icon: 'person', label: shell.tabs.profil, ariaLabel: '', testid: 'tabs.profil' },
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
  <UiTabBar :items="tabs" :label="shell.tabs.label" data-testid="tabs.bar">
    <template #icon-profil="{ active }">
      <span class="face" :class="active && 'active'" data-testid="tabs.profilFace">
        <MemberAvatar
          :member-id="profile.profile?.id ?? null"
          :name="profile.profile?.name"
          :photo="profile.profile?.avatarUrl"
          size="xs"
        />
      </span>
      <span class="sr-only">{{ shell.tabs.profil }}</span>
    </template>
  </UiTabBar>
</template>

<style scoped>
/* Her face where the icon would be (the icon is 26, the face 30: the same visual weight). The active
   tab is a ring in ink, Instagram's way, a gap of the glass between it and the face; an outline, so
   the face does not move when the ring comes and goes. */
.face {
  display: flex;
  border-radius: var(--radius-pill);
  outline: var(--stroke-focus) solid transparent;
  outline-offset: var(--spacing-xxs);
  transition: outline-color var(--duration-quick) var(--ease-standard);
}
.face.active {
  outline-color: var(--color-ink);
}
</style>
