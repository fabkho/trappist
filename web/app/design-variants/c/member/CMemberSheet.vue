<script setup lang="ts">
import { DrawerContent, DrawerDescription, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle } from 'vaul-vue'
import { genreNames } from '~/copy/genres'
import { member as copy } from '~/copy/member'
import { useMemberStore } from '~/stores/member'
import CAvatar from '../ui/CAvatar.vue'
import CButton from '../ui/CButton.vue'
import CAmbient from '../ui/CAmbient.vue'
import CProfileBody from '../profile/CProfileBody.vue'

// Another member's profile in layout C: Libellus' sheet over the map (or the Friends screen),
// holding the book-page look — the light of the book you share at the top, her face in a
// hairline ring, her name and one mono line, then the same body her own profile shows
// (CProfileBody).
//
// The chrome is Libellus' UiSheet: `surfaceSheet`, the 30 pt corners, the 36 × 5 grabber 5 below
// the top edge, a scrim, the shadow. The physics stay the original's and so does every action:
// this is `components/member/MemberSheet.vue` forked, with `vaul-vue`'s two detents (`medium`,
// measured from grabber + head + footer, and `large`), the footer that stands still while the
// sheet moves under it, the drag-to-close, the settle animation and the ⋯ menu. Libellus' own
// measured sheet (c/ui/CSheet.vue) has one height and no detents, so it could not carry this
// one; it is there for the sheets that come later.
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const store = useMemberStore()

// `large` is a share of the screen; `medium` is exactly the grabber, the head and the action
// footer, measured and set in px whenever one of them changes size.
const LARGE = 0.92
const grabber = ref<HTMLElement | null>(null)
const head = ref<HTMLElement | null>(null)
const actions = ref<{ $el: HTMLElement } | null>(null)
/** The footer's height: the content leaves that much room at its end. */
const footerHeight = ref(0)

const mediumPx = ref(lastMedium)
const medium = computed(() => `${mediumPx.value}px`)
const detents = computed(() => [medium.value, LARGE])

type Level = 'medium' | 'large'
const level = ref<Level>('medium')
const activeDetent = computed(() => (level.value === 'large' ? LARGE : medium.value))
const large = computed(() => level.value === 'large')

function onDetent(value: number | string | null) {
  level.value = value === LARGE ? 'large' : 'medium'
}

// Every member opens at medium, whatever the last one was left at.
watch(
  () => store.id,
  () => (level.value = 'medium'),
)

function measure() {
  if (!head.value) return
  const footer = actions.value?.$el ?? null
  footerHeight.value = footer ? Math.ceil(footer.getBoundingClientRect().height) : 0
  const parts = [grabber.value, head.value, footer]
  const height = parts.reduce((sum, el) => sum + (el ? el.getBoundingClientRect().height : 0), 0)
  const ceiling = Math.floor(window.innerHeight * (LARGE - 0.1))
  const next = Math.min(Math.floor(height), ceiling)
  if (next > 0 && next !== mediumPx.value) mediumPx.value = lastMedium = next
}

let observer: ResizeObserver | undefined
watch(
  [grabber, head, () => actions.value?.$el as HTMLElement | undefined],
  (elements) => {
    observer?.disconnect()
    observer ??= new ResizeObserver(measure)
    for (const el of elements) if (el instanceof HTMLElement) observer.observe(el)
    measure()
  },
  { flush: 'post' },
)
onMounted(() => void document.fonts?.ready.then(measure))
onBeforeUnmount(() => observer?.disconnect())

// The action footer stands still at the bottom of the screen while the sheet moves under it
// between medium and large: it is moved back by the sheet's own offset (`--sheet-shift`).
let sheetEl: HTMLElement | null = null
let styleObserver: MutationObserver | undefined
function offsetOf(sheet: HTMLElement): number | null {
  const match = /translate3d\(\s*[^,]+,\s*(-?[\d.]+)px/.exec(sheet.style.transform)
  return match ? Number(match[1]) : null
}
let placed: HTMLElement | null = null
function shiftFooter() {
  const footer = actions.value?.$el
  if (!sheetEl || !footer || sheetEl.getAttribute('data-state') === 'closed') return
  const atMedium = window.innerHeight - mediumPx.value
  const offset = offsetOf(sheetEl) ?? atMedium
  const shift = `${Math.min(offset, atMedium)}px`
  if (footer === placed) {
    footer.style.setProperty('--sheet-shift', shift)
    return
  }
  // A new footer (the sheet has just opened) is put in its place at once, not eased there.
  placed = footer
  footer.style.transition = 'none'
  footer.style.setProperty('--sheet-shift', shift)
  void footer.offsetHeight
  footer.style.removeProperty('transition')
}
watch(
  [grabber, () => actions.value?.$el as HTMLElement | undefined],
  ([el]) => {
    styleObserver?.disconnect()
    sheetEl = el?.closest<HTMLElement>('[data-vaul-drawer]') ?? null
    if (!sheetEl) return
    styleObserver = new MutationObserver(shiftFooter)
    styleObserver.observe(sheetEl, { attributes: true, attributeFilter: ['style'] })
    shiftFooter()
  },
  { flush: 'post' },
)
watch(mediumPx, shiftFooter, { flush: 'post' })
onMounted(() => window.addEventListener('resize', shiftFooter))
onBeforeUnmount(() => {
  styleObserver?.disconnect()
  window.removeEventListener('resize', shiftFooter)
})

// A tap on the grabber goes from one detent to the other; the end of a drag is no tap.
let pressedAt: { x: number; y: number } | null = null
function press(event: PointerEvent) {
  pressedAt = { x: event.clientX, y: event.clientY }
}
function toggle(event: MouseEvent) {
  const moved = pressedAt ? Math.hypot(event.clientX - pressedAt.x, event.clientY - pressedAt.y) : 0
  pressedAt = null
  if (moved > 8) return
  level.value = large.value ? 'medium' : 'large'
}

// The sheet rises from below and fades in over `standard`, the scrim with it; leaving is CSS.
const SETTLE = 'cubic-bezier(0.32, 0.72, 0, 1)'
function settle() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const standard = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--duration-sheet')) || 0
  return { reduced, standard }
}
watch(
  grabber,
  (el) => {
    const sheet = el?.closest<HTMLElement>('[data-vaul-drawer]')
    if (!sheet) return
    const { reduced, standard } = settle()
    const from = reduced ? { opacity: 0, offset: 0 } : { transform: 'translate3d(0, 100%, 0)', opacity: 0, offset: 0 }
    sheet.animate([from], { duration: standard, easing: SETTLE })
    document.querySelector<HTMLElement>('.member-overlay')?.animate([{ opacity: 0, offset: 0 }], { duration: standard, easing: 'ease-out' })
  },
  { flush: 'post' },
)

// Closing by dragging, as on iOS: dragged more than CLOSE_SHARE of medium below medium, it
// closes whatever the speed and leaves from where the finger let go.
const CLOSE_SHARE = 0.35
const generation = ref(0)
let stale = false
watch(
  () => props.open,
  (isOpen) => {
    if (isOpen && stale) {
      stale = false
      generation.value++
    }
  },
  { flush: 'pre' },
)
function release(event: PointerEvent) {
  const sheet = grabber.value?.closest<HTMLElement>('[data-vaul-drawer]')
  if (!sheet || !sheet.classList.contains('vaul-dragging')) return
  const below = sheet.getBoundingClientRect().top - (window.innerHeight - mediumPx.value)
  if (below <= mediumPx.value * CLOSE_SHARE) return
  event.stopPropagation()
  stale = true
  emit('update:open', false)
}
onMounted(() => window.addEventListener('pointerup', release, true))
onBeforeUnmount(() => window.removeEventListener('pointerup', release, true))

// At large, content that has been scrolled down scrolls back up under the finger before the
// sheet moves: Vaul leaves alone what is marked `data-vaul-no-drag`.
const scrolled = ref(false)
function onScroll(event: Event) {
  scrolled.value = (event.target as HTMLElement).scrollTop > 0
}
watch(large, (isLarge) => {
  if (!isLarge) scrolled.value = false
})

// From one member to the next while the sheet is open: the new one fades in.
const scroll = ref<HTMLElement | null>(null)
watch(
  () => store.id,
  (id, before) => {
    if (!id || !before || !props.open) return
    const { standard } = settle()
    scroll.value?.animate([{ opacity: 0, offset: 0 }], { duration: standard, easing: 'ease-out' })
  },
)

const p = computed(() => store.profile)
const meta = computed(() => (p.value ? `${p.value.age} · ${p.value.city}` : null))
const genres = computed(() => (p.value ? genreNames(p.value.genres, p.value.genreOther) : []))
/** The light over the head: the first book she loves, as a book page is lit by its cover. */
const light = computed(() => p.value?.topBooks[0]?.title ?? p.value?.name ?? null)
</script>

<script lang="ts">
/** Grabber, head and action area as last measured; a first guess before the first sheet. */
let lastMedium = 300
</script>

<template>
  <DrawerRoot
    :key="generation"
    :open="open"
    :snap-points="detents"
    :active-snap-point="activeDetent"
    :fade-from-index="0"
    :close-threshold="0.3"
    @update:open="emit('update:open', $event)"
    @update:active-snap-point="onDetent"
  >
    <DrawerPortal>
      <DrawerOverlay class="member-overlay fixed inset-0 z-40 bg-scrim" />
      <DrawerContent
        class="member-sheet fixed inset-x-0 bottom-0 z-50 mx-auto max-w-(--size-max-content) rounded-t-sheet bg-surface-sheet shadow-sheet outline-none"
        data-testid="member.sheet"
        :data-detent="level"
        :style="{ '--detent-medium': medium, '--detent-large': LARGE }"
      >
        <DrawerTitle class="sr-only">{{ copy.sheetLabel(p?.name ?? null) }}</DrawerTitle>
        <DrawerDescription class="sr-only">{{ copy.grabber }}</DrawerDescription>

        <!-- The part of the sheet that can come on screen: large's height. -->
        <div class="member-visible relative flex flex-col overflow-hidden rounded-t-sheet">
          <CAmbient v-if="p" :title="light" class="light" />

          <!-- The ⋯ menu (block, report): in the head's corner, level with the grabber. -->
          <SafetyMenuButton
            v-if="p"
            :member-id="p.id"
            :name="p.name"
            class="absolute top-sm right-xs z-10"
            data-vaul-no-drag
            data-testid="member.menu"
          />
          <div ref="grabber" class="relative flex shrink-0 justify-center pt-(--spacing-grabber) pb-sm" aria-hidden="true" @pointerdown="press" @click="toggle">
            <span class="h-(--size-grabber-height) w-(--size-grabber) rounded-pill bg-ink-ghost" data-testid="member.grabber" />
          </div>

          <div
            ref="scroll"
            class="relative min-h-0 flex-1 overscroll-contain"
            :class="large ? 'overflow-y-auto' : 'overflow-y-hidden'"
            :data-vaul-no-drag="large && scrolled ? '' : undefined"
            data-testid="member.scroll"
            @scroll.passive="onScroll"
          >
            <div :style="{ paddingBottom: `${footerHeight}px` }" data-testid="member.content">
              <!-- Her profile: the hero, then the same body her own Profil shows. -->
              <template v-if="p">
                <header ref="head" class="flex flex-col items-center px-screen pt-ms pb-lg text-center" data-testid="member.head">
                  <CAvatar :member-id="p.id" :name="p.name" :photo="p.avatarUrl" size="xl" class="shadow-cover" />
                  <h2 class="mt-md max-w-full truncate text-title" data-testid="member.name">{{ p.name }}</h2>
                  <MemberHostBadge v-if="p.isHost" class="mt-xs" />
                  <p class="figures mt-xs text-meta text-ink-faint" data-testid="member.meta">{{ meta }}</p>
                </header>
                <div class="px-screen pb-md" data-testid="member.body">
                  <CProfileBody
                    :weekends="p.weekendTitles"
                    :host="p.isHost"
                    :genres="genres"
                    :hate="p.hateBooks"
                    :top="p.topBooks"
                    :about="p.bio"
                    :more="p.more"
                    :handles="p.handles"
                  />
                </div>
              </template>

              <!-- Loading: Libellus' quiet placeholders in the wave, on the lines the real head uses. -->
              <div v-else-if="store.status === 'loading'" :aria-label="copy.loading" role="status" data-testid="member.skeleton">
                <div ref="head" class="flex flex-col items-center px-screen pt-ms pb-lg">
                  <span class="skeleton wave size-(--size-cover-md) rounded-pill" />
                  <span class="skeleton wave mt-md h-lg w-1/2" :style="{ '--wave': 0.1 }" />
                  <span class="skeleton wave mt-xs h-md w-xxl" :style="{ '--wave': 0.2 }" />
                </div>
                <div class="flex flex-col gap-ms px-screen">
                  <span class="skeleton wave block h-xxl w-full" />
                  <span class="skeleton wave block h-xxl w-full" :style="{ '--wave': 0.15 }" />
                </div>
              </div>

              <!-- Not to be seen (unfinished, gone, later: blocked): calm, and a way out. -->
              <div
                v-else-if="store.status === 'unavailable'"
                ref="head"
                class="flex flex-col items-center px-screen pt-lg pb-lg text-center"
                data-testid="member.unavailable"
              >
                <h2 class="book-title text-headline">{{ copy.unavailable.title }}</h2>
                <p class="mt-sm text-subhead text-ink-muted">{{ copy.unavailable.text }}</p>
                <CButton tone="secondary" size="md" class="mt-md" data-testid="member.close" @click="emit('update:open', false)">
                  {{ copy.unavailable.close }}
                </CButton>
              </div>

              <!-- Could not be loaded (offline, server). -->
              <div
                v-else-if="store.status === 'error'"
                ref="head"
                class="flex flex-col gap-md px-screen pt-md pb-md"
                data-testid="member.loadError"
              >
                <ErrorBanner>{{ store.error }}</ErrorBanner>
                <CButton tone="secondary" size="md" data-testid="member.retry" @click="store.open(store.id!)">
                  {{ copy.loadFailed.retry }}
                </CButton>
              </div>
            </div>
          </div>
        </div>

        <!-- The action footer: at the bottom of the screen, still while the sheet moves under it. -->
        <MemberConnect
          v-if="store.status === 'loading' || store.status === 'ready'"
          ref="actions"
          class="member-footer absolute inset-x-0 bottom-0 z-20"
          data-vaul-no-drag
        />
      </DrawerContent>
    </DrawerPortal>
  </DrawerRoot>
  <!-- The ⋯ menu's action sheet and report sheet, over this one (and over a chat). -->
  <SafetyHost />
</template>

<style>
/* The sheet is a full-height surface that Vaul slides down to the detent. */
.member-sheet {
  height: 100dvh;
}
/* What can come on screen: large's share of it. */
.member-visible {
  height: calc(var(--detent-large) * 100dvh);
}

/* The light of the book she loves, over the head only. */
.member-visible > .light {
  height: 320px;
}

/* The footer, moved back by the sheet's own offset with the sheet's own transition, so it
   stands still while the sheet moves. Not while a finger drags, and not while it leaves.

   Its content is Bookretreats' own MemberConnect (the Funkeln pill with its connect states,
   which has to keep working, down to its sparks): only its colours are brought into Libellus'
   language here — the one action of a sheet is ink on the room, not the lamp — and it stands on
   the sheet's own surface. Nothing of its motion is touched. */
.member-footer {
  --color-accent: var(--color-ink);
  --color-accent-soft: var(--color-fill-strong);
  --color-on-accent: var(--color-on-ink);
  --color-surface: var(--color-surface-sheet);
  --color-surface-high: var(--color-fill-strong);
  --color-surface-container: var(--color-fill);
  transform: translate3d(0, calc(-1 * var(--sheet-shift, 0px)), 0);
  transition: transform var(--duration-sheet) cubic-bezier(0.32, 0.72, 0, 1);
}
.member-sheet.vaul-dragging .member-footer,
.member-sheet[data-state='closed'] .member-footer {
  transition: none;
}

/* Libellus' sheet curve for the moves between detents (Vaul sets its own 0.5 s, hence the
   !important). The drag physics stay Vaul's. */
.member-sheet {
  transition:
    transform var(--duration-sheet) cubic-bezier(0.32, 0.72, 0, 1),
    opacity var(--duration-sheet) ease-out !important;
}
.member-sheet.vaul-dragging {
  transition: none !important;
}
/* Leaving: down and out from wherever it is, over `sheetExit`. */
.member-sheet[data-state='closed'] {
  transition: none !important;
  animation: member-leave var(--duration-sheet-exit) var(--ease-exit) forwards !important;
}
.member-overlay {
  transition: opacity var(--duration-sheet) ease-out !important;
}
.member-overlay[data-state='closed'] {
  transition: none !important;
  animation: member-dim-out var(--duration-sheet-exit) var(--ease-exit) forwards !important;
}
@keyframes member-leave {
  to {
    transform: translate3d(0, 100%, 0);
    opacity: 0;
  }
}
@keyframes member-dim-out {
  to {
    opacity: 0;
  }
}
@keyframes member-fade-out {
  to {
    opacity: 0;
  }
}

/* Reduce Motion: no slide, a fade, coming and going. */
@media (prefers-reduced-motion: reduce) {
  .member-sheet {
    transition:
      opacity var(--duration-sheet) ease-out,
      transform 0s !important;
  }
  .member-sheet[data-state='closed'] {
    animation-name: member-fade-out !important;
  }
  .member-footer {
    transition: none;
  }
}
</style>
