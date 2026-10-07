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
// Content: the head (face at 96, name in the serif italic, "34 · Leipzig"), the same
// `ProfileBody` as "Mein Profil" in the Kacheln layout, and the pinned action
// area underneath, and the ⋯ menu (block, report; `components/safety/`) in the
// corner of the head.
// A member's phone number or private fields never get here: `getMemberProfile`
// does not return them.
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ 'update:open': [open: boolean] }>()

const store = useMemberStore()

// `large` is a share of the screen: a little under 1, so the map keeps a strip
// above it (and Vaul only lets a sheet be dragged down from where it is slid
// down a little). `medium` is no share at all: it is exactly the grabber, the
// head and the action footer, so the first tile, right under the head, lies
// just behind the footer and not even its top edge shows (DESIGN.md §5). Those
// three are measured and the detent is set in px, again whenever one of them
// changes size: a resize that wraps the name, the fonts arriving, another
// connect state. Vaul takes px detents as strings.
const LARGE = 0.92
const grabber = ref<HTMLElement | null>(null)
const head = ref<HTMLElement | null>(null)
const actions = ref<{ $el: HTMLElement } | null>(null)
/** The footer's height: the content leaves that much room at its end, so the last tile scrolls clear of it. */
const footerHeight = ref(0)

// The last measure, kept across members, so the next sheet starts where the last one stood.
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
  // Whole pixels, rounded down: a part of a pixel too many would show the top edge of a tile;
  // one too few only takes it off the head's bottom padding.
  // Never as tall as large: on a very small screen the two would be one.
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

// The action footer (DESIGN.md §5) stands still at the bottom of the screen
// while the sheet moves under it between medium and large: the cards are pulled
// up from behind it. It has to live inside the sheet (the dialog: focus, the
// screen reader, a tap on it is no tap outside), and Vaul moves the sheet with a
// transform, so the footer is moved back by the same amount: `--sheet-shift`,
// the sheet's own offset, set the moment Vaul sets it (a MutationObserver runs
// before the frame is drawn) and eased with the same transition, so the two add
// up to nothing at every instant. Below medium the shift stops at medium's
// offset: dragged towards closing, the footer goes down with the sheet. While the
// sheet comes in or leaves, the shift holds, so both move together.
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

// MOTION.md "Settle": the sheet rises from below and fades in over `standard`
// (easeOutQuint), the dim fades in alongside; Reduce Motion: the fade alone. Vaul
// puts the sheet straight at its detent before the first frame, so there is no
// change for a transition to follow: the rise is played from below to wherever
// the sheet stands (an implicit end keyframe), every time a sheet appears — a
// tapped face, a link with `?mitglied=`, a reload. It ends where Vaul has the
// detent even if medium is measured anew while it plays. Leaving is CSS (`exit`).
const SETTLE = 'cubic-bezier(0.22, 1, 0.36, 1)'
function settle() {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const standard = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--duration-standard')) || 0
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

// Closing by dragging, as on iOS (docs/parity.md, Profil-Sheet). Vaul closes from
// its lowest detent only on a flick; a slow drag, however far, settles back. So
// the release is looked at first: when the sheet has been dragged more than
// CLOSE_SHARE of medium's height below medium (from either detent), it closes,
// whatever the speed, and leaves from where the finger let go. Vaul never sees
// that release, which leaves it thinking a drag is on; the next sheet therefore
// gets a fresh Vaul (`generation`). Everything else (a short drag springs back,
// a flick closes or goes to the next detent, a drag from large ends at the
// nearer detent) stays Vaul's.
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

// At large, content that has been scrolled down scrolls back up under the finger
// before the sheet moves: Vaul leaves alone what is marked `data-vaul-no-drag`.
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
      <DrawerOverlay class="member-overlay fixed inset-0 z-40 bg-ink/35" />
      <DrawerContent
        class="member-sheet fixed inset-x-0 bottom-0 z-50 mx-auto max-w-(--size-max-content) rounded-t-(--radius-sheet-large) bg-surface shadow-chrome outline-none"
        data-testid="member.sheet"
        :data-detent="level"
        :style="{ '--detent-medium': medium, '--detent-large': LARGE }"
      >
        <DrawerTitle class="sr-only">{{ copy.sheetLabel(p?.name ?? null) }}</DrawerTitle>
        <DrawerDescription class="sr-only">{{ copy.grabber }}</DrawerDescription>

        <!-- The part of the sheet that can come on screen: large's height. At medium the sheet is
             slid further down and the content below the head lies behind the footer. -->
        <div class="member-visible relative flex flex-col">
          <!-- The ⋯ menu (block, report): in the head's corner, level with the grabber. It is no drag handle. -->
          <SafetyMenuButton
            v-if="p"
            :member-id="p.id"
            :name="p.name"
            class="absolute top-xs right-xs z-10"
            data-vaul-no-drag
            data-testid="member.menu"
          />
          <div ref="grabber" class="flex shrink-0 justify-center pt-sm pb-xs" aria-hidden="true" @pointerdown="press" @click="toggle">
            <span class="h-xs w-xl rounded-pill bg-outline" data-testid="member.grabber" />
          </div>

          <div
            ref="scroll"
            class="min-h-0 flex-1 overscroll-contain"
            :class="large ? 'overflow-y-auto' : 'overflow-y-hidden'"
            :data-vaul-no-drag="large && scrolled ? '' : undefined"
            data-testid="member.scroll"
            @scroll.passive="onScroll"
          >
            <div :style="{ paddingBottom: `${footerHeight}px` }" data-testid="member.content">
              <!-- Profile: the head, and the tiles right under it, behind the footer until the sheet is pulled up. -->
              <template v-if="p">
                <header ref="head" class="flex flex-col items-center px-screen pt-sm pb-md text-center" data-testid="member.head">
                  <ProfileAvatar :member-id="p.id" :name="p.name" :photo="p.avatarUrl" size="xl" />
                  <h2 class="mt-sm font-serif text-title font-medium break-words text-ink italic" data-testid="member.name">
                    {{ p.name }}
                  </h2>
                  <MemberHostBadge v-if="p.isHost" class="mt-xs" />
                  <p class="text-label tabular-nums text-ink-muted" data-testid="member.meta">{{ meta }}</p>
                </header>
                <div class="px-screen pb-md" data-testid="member.body">
                  <ProfileBody
                    layout="kacheln"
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

              <!-- Loading: static blocks, no shimmer (docs/MOTION.md). The head's blocks stand on
                   the same lines as the real head, so medium keeps its height when she arrives. -->
              <div v-else-if="store.status === 'loading'" :aria-label="copy.loading" role="status" data-testid="member.skeleton">
                <div ref="head" class="flex flex-col items-center px-screen pt-sm pb-md">
                  <div class="size-(--size-avatar-xl) rounded-pill bg-surface-container" />
                  <div class="mt-sm flex w-full items-center justify-center font-serif text-title">
                    &#8203;<span class="h-lg w-1/2 rounded-md bg-surface-container" />
                  </div>
                  <div class="flex w-full items-center justify-center text-label">
                    &#8203;<span class="h-md w-xxl rounded-md bg-surface-container" />
                  </div>
                </div>
                <div class="flex flex-col gap-sm px-screen">
                  <div class="h-xxl rounded-xl bg-surface-container" />
                  <div class="h-xxl rounded-xl bg-surface-container" />
                </div>
              </div>

              <!-- Not to be seen (unfinished, gone, later: blocked): calm, and a way out -->
              <div v-else-if="store.status === 'unavailable'" ref="head" class="flex flex-col items-center px-screen pt-lg pb-lg text-center" data-testid="member.unavailable">
                <h2 class="font-serif text-heading font-medium text-ink italic">{{ copy.unavailable.title }}</h2>
                <p class="mt-sm text-body text-ink-muted">{{ copy.unavailable.text }}</p>
                <AppButton tone="tertiary" :block="false" class="mt-md" data-testid="member.close" @click="emit('update:open', false)">
                  {{ copy.unavailable.close }}
                </AppButton>
              </div>

              <!-- Could not be loaded (offline, server) -->
              <div v-else-if="store.status === 'error'" ref="head" class="flex flex-col gap-md px-screen pt-md pb-md" data-testid="member.loadError">
                <ErrorBanner>{{ store.error }}</ErrorBanner>
                <AppButton tone="secondary" data-testid="member.retry" @click="store.open(store.id!)">
                  {{ copy.loadFailed.retry }}
                </AppButton>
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
/* What can come on screen: large's share of it. Pulled up from medium, the
   content under the head comes out from behind the footer, with the finger. */
.member-visible {
  height: calc(var(--detent-large) * 100dvh);
}

/* The footer, moved back by the sheet's own offset (see the script) with the
   sheet's own transition, so it stands still while the sheet moves. Not while a
   finger drags (no transition then), and not while the sheet leaves. */
.member-footer {
  transform: translate3d(0, calc(-1 * var(--sheet-shift, 0px)), 0);
  transition: transform var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1);
}
.member-sheet.vaul-dragging .member-footer,
.member-sheet[data-state='closed'] .member-footer {
  transition: none;
}

/* docs/MOTION.md, "Settle": the sheet arrives with a slide and a fade over
   `standard` (easeOutQuint; played in the script) and leaves over `exit`
   (ease-in), faster. Moves between detents take `standard` as well. Vaul sets its
   own 0.5 s on the element, hence the !important. The drag physics (where it
   lands after a release) stay Vaul's; while a finger holds it, it follows the
   finger with nothing in between. */
.member-sheet {
  transition:
    transform var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1),
    opacity var(--duration-standard) ease-out !important;
}
.member-sheet.vaul-dragging {
  transition: none !important;
}
/* Leaving: down and out from wherever it is (no `from`: the keyframes start at
   its current place), so a sheet dragged down leaves from under the finger. An
   animation, not a transition: the dialog stays in the page until it ends.
   Vaul names its own slide for a closing sheet, hence the !important. */
.member-sheet[data-state='closed'] {
  transition: none !important;
  animation: member-leave var(--duration-exit) ease-in forwards !important;
}
.member-overlay {
  transition: opacity var(--duration-standard) ease-out !important;
}
.member-overlay[data-state='closed'] {
  transition: none !important;
  animation: member-dim-out var(--duration-exit) ease-in forwards !important;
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
      opacity var(--duration-standard) ease-out,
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
