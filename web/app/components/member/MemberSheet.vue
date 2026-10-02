<script setup lang="ts">
import { DrawerContent, DrawerDescription, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle } from 'vaul-vue'
import { genreNames } from '~/copy/genres'
import { member as copy } from '~/copy/member'
import { useMemberStore } from '~/stores/member'

// The profile sheet (#12, docs/DESIGN.md §5/§7): a bottom sheet with drag-to-
// dismiss physics from `vaul-vue`, the grabber, and the two detents `medium`
// (opens here, the map stays in view) and `large`. It carries a screen's
// `surface`, not `surfaceLowest`, so the white Kacheln of the body still read.
//
// Content: the head (face at 96, name in Lora italic, "34 · Leipzig"), the same
// `ProfileBody` as "Mein Profil" in the Kacheln layout, and the pinned action
// area underneath. The ⋯ menu (block, report) belongs to M4 and is left out.
// A member's phone number or private fields never get here: `getMemberProfile`
// does not return them.
defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const store = useMemberStore()

// Fractions of the screen that show. The sheet is a full-height surface slid down
// to a detent, so `large` is a little under 1: the map keeps a strip above it, and
// Vaul only lets a sheet be dragged down from where it is slid down a little.
const MEDIUM = 0.5
const LARGE = 0.92
const detents = [MEDIUM, LARGE]
const detent = ref<number | string>(MEDIUM)

// Every member opens at medium, whatever the last one was left at.
watch(
  () => store.id,
  () => (detent.value = MEDIUM),
)

const large = computed(() => detent.value === LARGE)

const p = computed(() => store.profile)
const meta = computed(() => (p.value ? `${p.value.age} · ${p.value.city}` : null))
const genres = computed(() => (p.value ? genreNames(p.value.genres, p.value.genreOther) : []))
</script>

<template>
  <DrawerRoot
    :open="open"
    :snap-points="detents"
    :active-snap-point="detent"
    :fade-from-index="0"
    :close-threshold="0.3"
    @update:open="emit('update:open', $event)"
    @update:active-snap-point="detent = $event"
  >
    <DrawerPortal>
      <DrawerOverlay class="member-overlay fixed inset-0 z-40 bg-ink/35" />
      <DrawerContent
        class="member-sheet fixed inset-x-0 bottom-0 z-50 mx-auto max-w-(--size-max-content) rounded-t-(--radius-sheet-large) bg-surface shadow-chrome outline-none"
        data-testid="member.sheet"
        :data-detent="large ? 'large' : 'medium'"
        :style="{ '--detent-medium': MEDIUM, '--detent-large': LARGE }"
      >
        <DrawerTitle class="sr-only">{{ copy.sheetLabel(p?.name ?? null) }}</DrawerTitle>
        <DrawerDescription class="sr-only">{{ copy.grabber }}</DrawerDescription>

        <!-- Only the part of the sheet that is on screen: the sheet is slid down to its detent,
             so the pinned action must sit at the bottom of the visible part. -->
        <div class="member-visible flex flex-col" :class="large ? 'member-visible-large' : 'member-visible-medium'">
          <div class="flex shrink-0 justify-center pt-sm pb-xs" aria-hidden="true">
            <span class="h-xs w-xl rounded-pill bg-outline" data-testid="member.grabber" />
          </div>

          <div
            class="min-h-0 flex-1 overscroll-contain"
            :class="large ? 'overflow-y-auto' : 'overflow-y-hidden'"
            data-testid="member.scroll"
          >
            <!-- Profile -->
            <template v-if="p">
              <header class="flex flex-col items-center px-screen pt-sm text-center">
                <ProfileAvatar :member-id="p.id" :name="p.name" :photo="p.avatarUrl" size="xl" />
                <h2 class="mt-sm font-serif text-title font-medium break-words text-ink italic" data-testid="member.name">
                  {{ p.name }}
                </h2>
                <p class="text-label tabular-nums text-ink-muted" data-testid="member.meta">{{ meta }}</p>
              </header>
              <div class="px-screen pt-md pb-md" data-testid="member.body">
                <ProfileBody
                  layout="kacheln"
                  :weekends="p.weekendTitles"
                  :genres="genres"
                  :hate="p.hateBooks"
                  :top="p.topBooks"
                  :about="p.bio"
                />
              </div>
            </template>

            <!-- Loading: static blocks, no shimmer (docs/MOTION.md) -->
            <div v-else-if="store.status === 'loading'" class="px-screen pt-sm" :aria-label="copy.loading" role="status" data-testid="member.skeleton">
              <div class="flex flex-col items-center">
                <div class="size-(--size-avatar-xl) rounded-pill bg-surface-container" />
                <div class="mt-sm h-lg w-(--size-max-content) max-w-1/2 rounded-md bg-surface-container" />
                <div class="mt-xs h-md w-xxl rounded-md bg-surface-container" />
              </div>
              <div class="mt-md flex flex-col gap-sm">
                <div class="h-xxl rounded-xl bg-surface-container" />
                <div class="h-xxl rounded-xl bg-surface-container" />
              </div>
            </div>

            <!-- Not to be seen (unfinished, gone, later: blocked): calm, and a way out -->
            <div v-else-if="store.status === 'unavailable'" class="flex flex-col items-center px-screen pt-lg pb-lg text-center" data-testid="member.unavailable">
              <h2 class="font-serif text-heading font-medium text-ink italic">{{ copy.unavailable.title }}</h2>
              <p class="mt-sm text-body text-ink-muted">{{ copy.unavailable.text }}</p>
              <AppButton tone="tertiary" :block="false" class="mt-md" data-testid="member.close" @click="emit('update:open', false)">
                {{ copy.unavailable.close }}
              </AppButton>
            </div>

            <!-- Could not be loaded (offline, server) -->
            <div v-else-if="store.status === 'error'" class="flex flex-col gap-md px-screen pt-md pb-md" data-testid="member.loadError">
              <ErrorBanner>{{ store.error }}</ErrorBanner>
              <AppButton tone="secondary" data-testid="member.retry" @click="store.open(store.id!)">
                {{ copy.loadFailed.retry }}
              </AppButton>
            </div>
          </div>

          <MemberConnect v-if="store.status === 'loading' || store.status === 'ready'" class="shrink-0" />
        </div>
      </DrawerContent>
    </DrawerPortal>
  </DrawerRoot>
</template>

<style>
/* The sheet is a full-height surface that Vaul slides down to the detent. */
.member-sheet {
  height: 100dvh;
}
/* What is on screen: its detent's share of the screen, so the pinned action sits
   at the bottom of what can be seen. Moves with the detent over `standard`, in
   step with the sheet's own slide. */
.member-visible {
  transition: height var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1);
}
.member-visible-medium {
  height: calc(var(--detent-medium) * 100dvh);
}
.member-visible-large {
  height: calc(var(--detent-large) * 100dvh);
}

/* docs/MOTION.md, "Settle": the sheet arrives with a slide and a fade over
   `standard` (easeOutQuint) and leaves over `exit` (ease-in), faster. Vaul sets
   its own 0.5 s on the element, hence the !important. The drag physics (where it
   lands after a release) stay Vaul's. */
.member-sheet {
  transition:
    transform var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1),
    opacity var(--duration-standard) ease-out !important;
  animation: member-settle-in var(--duration-standard) ease-out;
}
.member-sheet[data-state='closed'] {
  opacity: 0;
  transition:
    transform var(--duration-exit) ease-in,
    opacity var(--duration-exit) ease-in !important;
}
.member-overlay {
  transition: opacity var(--duration-standard) ease-out !important;
}
.member-overlay[data-state='closed'] {
  transition: opacity var(--duration-exit) ease-in !important;
}
@keyframes member-settle-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

/* Reduce Motion: no slide, a fade. The jump of the transform is held back for
   as long as the fade takes, so a dismissal still fades out. */
@media (prefers-reduced-motion: reduce) {
  .member-sheet {
    transition:
      opacity var(--duration-standard) ease-out,
      transform 0s !important;
  }
  .member-sheet[data-state='closed'] {
    transition:
      opacity var(--duration-exit) ease-in,
      transform 0s linear var(--duration-exit) !important;
  }
  .member-visible {
    transition: none;
  }
}
</style>
