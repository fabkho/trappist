<script setup lang="ts">
import { shell } from '~/copy/shell'
import { useProfileStore } from '~/stores/profile'
import CAvatar from '../ui/CAvatar.vue'
import CTabBar from './CTabBar.vue'

// The signed-in shell in layout C: Libellus' tabs layout (`layouts/tabs.vue` + `shell/Header.vue`).
// A phone layout first; on a wide screen the same column of `maxContent` with hairlines left and
// right. The page's header is iOS's Large Title bar — under the safe area a 44 pt controls row
// with only the avatar at the trailing edge (it opens /profil, as Libellus' opens the Profile),
// then the title block: on Friends a mono date eyebrow over the greeting, as Libellus heads
// Home. The tab bar floats over it all with nothing behind it.
//
// The top scroll edge: a thin veil of the room colour at the very top once something has
// scrolled under it, so a status bar's clock stays legible. It never takes a tap.
//
// A pushed screen (`/profil`: CProfilPage) draws its own top bar over its light instead of the
// header, edge to edge; screens that are not rebuilt in C yet keep the column's padding and
// their own nav bar.
const route = useRoute()
const profile = useProfileStore()

/** Which tab's header this is; null for a pushed screen or a screen with a bar of its own. */
const screen = computed(() => {
  const path = route.path
  if (path === '/inbox') return 'friends' as const
  if (path === '/karte') return 'karte' as const
  if (path.startsWith('/orga')) return 'orga' as const
  return null
})
/** The Profile: lit by its own light, with its own top bar, edge to edge. */
const pushed = computed(() => route.path === '/profil')
// Karte keeps its own chrome for now (the map fills the screen and carries the weekend chips at
// the top): its Libellus header, the avatar floating over the map, comes with the map's own pass.
// Orga gets the avatar row but no title block yet: that screen still draws its own title.
const header = computed(() => screen.value === 'friends' || screen.value === 'orga')
const titleBlock = computed(() => screen.value === 'friends')

const name = computed(() => profile.profile?.name ?? null)
const firstName = computed(() => name.value?.trim().split(/\s+/)[0] ?? null)

// Home's greeting for the time of day, as Libellus heads Home with one.
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  clock = setInterval(() => (now.value = new Date()), 60_000)
})
onBeforeUnmount(() => clearInterval(clock))

const greeting = computed(() => {
  const hour = Number(
    new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: 'numeric', hour12: false }).format(now.value),
  )
  const part = hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend'
  return firstName.value ? `${part}, ${firstName.value}` : part
})

/** "Dienstag · 6. Okt." — the mono eyebrow over the greeting. */
const today = computed(() => {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...options }).format(now.value)
  return `${part({ weekday: 'long' })} · ${part({ day: 'numeric', month: 'short' })}`
})

const title = computed(() => (screen.value === 'friends' ? greeting.value : ''))
const eyebrow = computed(() => (screen.value === 'friends' ? today.value : null))

const initialsName = computed(() => name.value ?? '')

const scrolled = ref(false)
const measureScroll = () => (scrolled.value = window.scrollY > 0)
onMounted(() => {
  measureScroll()
  window.addEventListener('scroll', measureScroll, { passive: true })
})
onUnmounted(() => window.removeEventListener('scroll', measureScroll))
</script>

<template>
  <div
    class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface sm:border-x-(length:--stroke-hairline) sm:border-hairline"
  >
    <header v-if="header" class="bar-top relative z-20 px-screen" data-testid="shell.header">
      <div class="flex h-(--size-touch) items-center justify-end gap-sm">
        <NuxtLink
          to="/profil"
          :aria-label="shell.tabs.profil"
          class="-mr-sm flex size-(--size-touch) shrink-0 items-center justify-center"
          data-testid="shell.avatar"
        >
          <CAvatar :member-id="profile.profile?.id ?? null" :name="initialsName" :photo="profile.profile?.avatarUrl" />
        </NuxtLink>
      </div>
      <div v-if="titleBlock" class="flex min-w-0 flex-col gap-sm py-bar">
        <p v-if="eyebrow" class="eyebrow" data-testid="shell.date">{{ eyebrow }}</p>
        <h1
          class="truncate"
          :class="screen === 'friends' ? 'text-title' : 'text-large-title'"
          data-testid="shell.title"
        >
          {{ title }}
        </h1>
      </div>
    </header>

    <main class="clear-tab-bar flex-1" :class="!pushed && 'px-screen pt-lg'" :data-screen="screen ?? undefined">
      <slot />
    </main>

    <div
      class="scroll-edge pointer-events-none fixed inset-x-0 top-0 z-20"
      :class="scrolled ? 'opacity-100' : 'opacity-0'"
      aria-hidden="true"
      data-testid="shell.scrollEdge"
    />
    <CTabBar />
    <!-- The member sheet (`?mitglied=`), which renders CMemberSheet in this layout. -->
    <MemberSheetHost />
  </div>
</template>

<style scoped>
/* Solid room colour behind the status bar's glyphs (the top inset), then a short fade to
   nothing; the page shows through it unblurred. */
.scroll-edge {
  height: calc(var(--safe-area-top) + var(--spacing-ms));
  background: linear-gradient(
    to bottom,
    var(--color-surface) var(--safe-area-top),
    color-mix(in srgb, var(--color-surface) 70%, transparent) calc(var(--safe-area-top) + var(--spacing-xs)),
    transparent
  );
  transition: opacity var(--duration-quick) var(--ease-standard);
}
</style>

<style>
/* The page transitions the pages name (`tab`, `push`), in Libellus' manner: a crossfade, the
   outgoing page quicker than the incoming one; a pushed screen rises a little as it settles in. */
.tab-enter-active {
  transition: opacity var(--duration-standard) var(--ease-standard);
}
.tab-leave-active {
  transition: opacity var(--duration-exit) var(--ease-exit);
}
.tab-enter-from,
.tab-leave-to {
  opacity: 0;
}
.push-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    translate var(--duration-standard) var(--ease-standard);
}
.push-leave-active {
  transition: opacity var(--duration-exit) var(--ease-exit);
}
.push-enter-from {
  opacity: 0;
  translate: 0 var(--spacing-md);
}
.push-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .push-enter-from {
    translate: none;
  }
}
</style>
