<script setup lang="ts">
import { DrawerContent, DrawerDescription, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle } from 'vaul-vue'
import { genreNames } from '~/copy/genres'
import { member as copy } from '~/copy/member'
import { useMemberStore } from '~/stores/member'
import { CLOSE_SHARE, LARGE, closesOnRelease, mediumHeight, scrimAt } from './detents'
import { settle } from '#layers/ui/app/utils/sheetDrag'
import type { Book } from '~/data/profile'

// The profile sheet (#12, docs/DESIGN.md §5/§7; layout C): Libellus' sheet chrome
// (`surfaceSheet`, the sheet corners, the grabber, the scrim) with drag-to-dismiss
// physics from `vaul-vue` and the two detents `medium` (opens here: grabber, head
// and footer, the map stays in view) and `large` (everything).
//
// Content: the same head (ProfileHead, the owner's option 4) and body (ProfileBody)
// as Mein Profil, with „Was euch verbindet“ from `sharedWith()` (the member store),
// the pinned action footer underneath (MemberConnect: the connect states), and the
// ⋯ menu (block, report; `components/safety/`) in the corner of the head.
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
  const parts = [grabber.value, head.value, footer].map((el) => (el ? el.getBoundingClientRect().height : 0))
  // Whole pixels, rounded down, and never as tall as large (detents.ts).
  const next = mediumHeight(parts, window.innerHeight)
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

// docs/MOTION.md, Sheet: the sheet rises from below the screen edge over
// `sheet` on the `sheet` curve, the scrim fades in alongside; Reduce Motion: a
// crossfade over `standard` (Web Animations, which the global 1 ms rule does not
// touch). Vaul puts the sheet straight at its detent before the first frame, so
// there is no change for a transition to follow: the rise is played from below
// to wherever the sheet stands (an implicit end keyframe), every time a sheet
// appears — a tapped face, a link with `?mitglied=`, a reload. It ends where Vaul
// has the detent even if medium is measured anew while it plays. Leaving is CSS
// (`sheetExit`).
function motionTokens() {
  return {
    reduced: prefersReducedMotion(),
    sheet: durationToken('sheet'),
    standard: durationToken('standard'),
    easeSheet: easingToken('sheet'),
    easeStandard: easingToken('standard'),
  }
}
watch(
  grabber,
  (el) => {
    const sheet = el?.closest<HTMLElement>('[data-vaul-drawer]')
    if (!sheet) return
    const t = motionTokens()
    const overlay = document.querySelector<HTMLElement>('.member-overlay')
    if (t.reduced) {
      sheet.animate([{ opacity: 0, offset: 0 }], { duration: t.standard, easing: t.easeStandard })
      overlay?.animate([{ opacity: 0, offset: 0 }], { duration: t.standard, easing: t.easeStandard })
      return
    }
    sheet.animate([{ transform: 'translate3d(0, 100%, 0)', offset: 0 }], { duration: t.sheet, easing: t.easeSheet })
    overlay?.animate([{ opacity: 0, offset: 0 }], { duration: t.sheet, easing: t.easeSheet })
  },
  { flush: 'post' },
)

// Closing by dragging, as on iOS (docs/parity.md, Profil-Sheet). Vaul closes from
// its lowest detent only on a flick; a slow drag, however far, settles back. So
// the release is looked at first: when the sheet has been dragged more than
// CLOSE_SHARE (detents.ts) of medium's height below medium (from either detent), it closes,
// whatever the speed, and leaves from where the finger let go. Vaul never sees
// that release, which leaves it thinking a drag is on; the next sheet therefore
// gets a fresh Vaul (`generation`). Everything else (a short drag springs back,
// a flick closes or goes to the next detent, a drag from large ends at the
// nearer detent) stays Vaul's.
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
  if (!closesOnRelease(sheet.getBoundingClientRect().top, window.innerHeight, mediumPx.value)) return
  event.stopPropagation()
  stale = true
  emit('update:open', false)
}
onMounted(() => window.addEventListener('pointerup', release, true))
onBeforeUnmount(() => window.removeEventListener('pointerup', release, true))

// A drag WebKit turns into a native one — a text selection somewhere in the page,
// dragged with the sheet — takes the pointer sequence with it: no pointermove, no
// pointerup, so Vaul never sees the release and the sheet stays in `vaul-dragging`:
// it follows no finger again, the detent it was left at is where it stays, and the
// next drag jumps back to the detent it thinks it is at. Seen in CI (Linux WebKit),
// and only there: the flow's first drag across the head selects (65 characters),
// the next one on the grabber drags that selection and ends in `dragstart`
// (the sheet drag flow, since removed from e2e: docs/plans/ci-cost.md; the drag across the
// dim below selects the map's labels the same way). Nothing in the app is a drag
// source, so no native drag starts while the sheet is open.
function noNativeDrag(event: DragEvent) {
  event.preventDefault()
}
watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) document.addEventListener('dragstart', noNativeDrag, true)
    else document.removeEventListener('dragstart', noNativeDrag, true)
  },
  { immediate: true },
)
onBeforeUnmount(() => document.removeEventListener('dragstart', noNativeDrag, true))

// At large, content that has been scrolled down scrolls back up under the finger
// before the sheet moves: Vaul leaves alone what is marked `data-vaul-no-drag`.
const scrolled = ref(false)
function onScroll(event: Event) {
  scrolled.value = (event.target as HTMLElement).scrollTop > 0
}
watch(large, (isLarge) => {
  if (!isLarge) scrolled.value = false
})

// A finger in the content, the iOS way (@fabkho/ui, composables/useSheetTouch.ts, docs/parity.md,
// Profil-Sheet): content scrolled down scrolls under a downward drag, and at its top the same drag
// moves the sheet to the lower detent or closes it; an upward drag at medium grows the sheet first,
// then scrolls. A pan on the scroller is the browser's, which cancels the pointer Vaul listens to,
// so for a touch in the content the sheet is moved here (the transform Vaul would write) and Vaul is
// told to keep its hands off (`data-vaul-no-drag` for the length of the touch). The grabber, a mouse
// and a pen stay Vaul's. `position` is how far the sheet stands below large.
//
// While the finger holds the sheet, sheet, footer and scrim follow it with no transition: the class
// `member-touching` (the style below), as `vaul-dragging` does for Vaul's own drag. An inline
// `transition: none` is not enough: the sheet's transition is `!important`, and without it every
// move started a new `sheet`-long transition from where the last one stood, so the sheet trailed
// the finger and stood still between jumps (r10: up to 258 px behind it in WebKit).
const largeTop = () => window.innerHeight * (1 - LARGE)
const mediumPosition = () => window.innerHeight - mediumPx.value - largeTop()
let touchSheet: HTMLElement | null = null
let touchOverlay: HTMLElement | null = null
let touchPosition = 0
function placeSheet(position: number) {
  if (!touchSheet) return
  touchPosition = position
  touchSheet.style.transform = `translate3d(0, ${largeTop() + position}px, 0)`
  // The scrim thins out below medium, as Vaul's does (fade-from-index 0).
  if (touchOverlay) touchOverlay.style.opacity = String(scrimAt(position, mediumPosition(), mediumPx.value))
}
/** Marks the finger's hold on the sheet (and its scrim) for the style: no transition while it lasts. */
function holding(on: boolean) {
  touchSheet?.classList.toggle('member-touching', on)
  touchOverlay?.classList.toggle('member-touching', on)
}
const touch = useSheetTouch({
  start() {
    touchSheet = grabber.value?.closest<HTMLElement>('[data-vaul-drawer]') ?? null
    touchOverlay = document.querySelector<HTMLElement>('.member-overlay')
    touchPosition = touchSheet ? touchSheet.getBoundingClientRect().top - largeTop() : 0
    scroll.value?.setAttribute('data-vaul-no-drag', '')
  },
  position: () => touchPosition,
  max: () => window.innerHeight,
  claim: () => holding(true),
  move: placeSheet,
  release(position, velocity) {
    const sheet = touchSheet
    if (!sheet) return
    // Let go of: the sheet eases to its detent (or leaves, its own animation) from where it stands.
    holding(false)
    const target = settle(position, velocity, { mediumPosition: mediumPosition(), mediumHeight: mediumPx.value, closeShare: CLOSE_SHARE })
    if (target === 'close') {
      // Leaves from where the finger let go; Vaul never saw the drag, and starts afresh next time (`release` above).
      stale = true
      emit('update:open', false)
      return
    }
    const resting = target === 'large' ? 0 : mediumPosition()
    level.value = target
    sheet.style.transform = `translate3d(0, ${largeTop() + resting}px, 0)`
    // The dim back at its resting value — written, never taken away: with no inline opacity the
    // overlay falls back to Vaul's stylesheet, which hides it while the sheet stands above
    // `fadeFromIndex`, i.e. at large, and the dim was gone for good after a pull at the content's
    // top (r10; `scrimAt` says why).
    if (touchOverlay) touchOverlay.style.opacity = String(scrimAt(resting, mediumPosition(), mediumPx.value))
  },
  end() {
    if (!(large.value && scrolled.value)) scroll.value?.removeAttribute('data-vaul-no-drag')
    holding(false)
    touchSheet = touchOverlay = null
  },
})

// From one member to the next while the sheet is open: the new one fades in.
const scroll = ref<HTMLElement | null>(null)
watch(
  () => store.id,
  (id, before) => {
    if (!id || !before || !props.open) return
    const t = motionTokens()
    scroll.value?.animate([{ opacity: 0, offset: 0 }], { duration: t.standard, easing: t.easeStandard })
  },
)

const p = computed(() => store.profile)
const genres = computed(() => (p.value ? genreNames(p.value.genres, p.value.genreOther) : []))

// A tap on one of her books: the book sheet, kept set after closing so it can leave with its content. It lies
// outside the drawer, so a tap in it is a tap outside for Vaul: while it is open the drawer is not dismissible.
const openedBook = ref<Book | null>(null)
const bookOpen = ref(false)
function openBook(book: Book) {
  openedBook.value = book
  bookOpen.value = true
}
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
    :dismissible="!bookOpen"
    @update:open="emit('update:open', $event)"
    @update:active-snap-point="onDetent"
  >
    <DrawerPortal>
      <!-- Just under the layer's sheets (z 40 and 50): the "⋯" menu and the report sheet rise over this one. -->
      <DrawerOverlay class="member-overlay fixed inset-0 z-35 bg-scrim" />
      <DrawerContent
        class="member-sheet screen-bottom fixed inset-x-0 z-36 mx-auto max-w-(--size-max-content) rounded-t-sheet bg-surface-sheet shadow-sheet outline-none"
        data-testid="member.sheet"
        :data-detent="level"
        :style="{ '--detent-medium': medium, '--detent-large': LARGE }"
      >
        <DrawerTitle class="sr-only">{{ copy.sheetLabel(p?.name ?? null) }}</DrawerTitle>
        <DrawerDescription class="sr-only">{{ copy.grabber }}</DrawerDescription>
        <!-- Closing and the second detent without a drag (WCAG 2.5.7), for a screen reader and a keyboard: out of
             sight until one has the focus, then a pill at the top. The grabber below is the finger's way. -->
        <div class="member-assist" data-vaul-no-drag>
          <button type="button" data-testid="member.dismiss" @click="emit('update:open', false)">{{ copy.dismiss }}</button>
          <button type="button" :aria-expanded="large" data-testid="member.expand" @click="level = large ? 'medium' : 'large'">
            {{ large ? copy.collapse : copy.expand }}
          </button>
        </div>

        <!-- The part of the sheet that can come on screen: large's height. At medium the sheet is
             slid further down and the content below the head lies behind the footer. -->
        <div class="member-visible relative flex flex-col overflow-hidden rounded-t-sheet">
          <!-- The ⋯ menu (block, report): in the head's corner, level with the grabber. It is no drag handle. -->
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
            :class="large ? 'overflow-y-auto' : 'touch-none overflow-y-hidden'"
            :data-vaul-no-drag="large && scrolled ? '' : undefined"
            data-sheet-scroll
            data-testid="member.scroll"
            @scroll.passive="onScroll"
            v-on="touch.handlers"
          >
            <div :style="{ paddingBottom: `${footerHeight}px` }" data-testid="member.content">
              <!-- Her profile: the head (ProfileHead, as on Mein Profil), then the same body,
                   right under the head and behind the footer until the sheet is pulled up. -->
              <template v-if="p">
                <header ref="head" class="px-screen pt-ms pb-lg" data-testid="member.head">
                  <ProfileHead
                    :member-id="p.id"
                    :name="p.name"
                    :photo="p.avatarUrl"
                    :job="p.job"
                    :age="p.age"
                    :birthday="p.birthday"
                    :city="p.city"
                    :city2="p.city2"
                    :emojis="p.more.emojis"
                    :about="p.bio"
                    testid="member"
                  >
                    <MemberHostBadge v-if="p.isHost" class="mt-xs" />
                  </ProfileHead>
                </header>
                <div class="px-screen pb-md" data-testid="member.body">
                  <ProfileBody
                    :weekends="p.weekends"
                    :host="p.isHost"
                    :genres="genres"
                    :hate="p.hateBooks"
                    :top="p.topBooks"
                    :about="p.bio"
                    :more="p.more"
                    :handles="p.handles"
                    :shared="store.shared"
                    with-head
                    open-books
                    @open-book="openBook"
                  />
                </div>
              </template>

              <!-- Loading: Libellus' quiet placeholders in the wave, on the lines the real head
                   uses, so medium keeps its height when she arrives. -->
              <div v-else-if="store.status === 'loading'" :aria-label="copy.loading" role="status" data-testid="member.skeleton">
                <div ref="head" class="flex flex-col items-center px-screen pt-ms pb-lg">
                  <UiSkeleton class="size-(--size-cover-md) rounded-pill" />
                  <UiSkeleton class="mt-md h-lg w-1/2" :wave="0.1" />
                  <UiSkeleton class="mt-xs h-md w-xxl" :wave="0.2" />
                </div>
                <div class="flex flex-col gap-ms px-screen">
                  <UiSkeleton class="block h-xxl w-full" />
                  <UiSkeleton class="block h-xxl w-full" :wave="0.15" />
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
                <UiButton tone="secondary" size="md" class="mt-md" data-testid="member.close" @click="emit('update:open', false)">
                  {{ copy.unavailable.close }}
                </UiButton>
              </div>

              <!-- Could not be loaded (offline, server). -->
              <div v-else-if="store.status === 'error'" ref="head" class="flex flex-col gap-md px-screen pt-md pb-md" data-testid="member.loadError">
                <ErrorBanner>{{ store.error }}</ErrorBanner>
                <UiButton tone="secondary" size="md" data-testid="member.retry" @click="store.open(store.id!)">
                  {{ copy.loadFailed.retry }}
                </UiButton>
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
  <!-- A book of hers, over this sheet (outside its drawer, which holds the pointer: like the menu above). -->
  <ProfileBookSheet v-if="openedBook" v-model:open="bookOpen" :book="openedBook" />
</template>

<style>
/* Out of sight; a pill at the top of the sheet while one of the two has the focus. */
.member-assist button {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.member-assist button:focus-visible {
  top: var(--spacing-sm);
  left: var(--spacing-sm);
  z-index: 20;
  width: auto;
  height: auto;
  min-height: var(--size-touch);
  padding: 0 var(--spacing-md);
  overflow: visible;
  border-radius: var(--radius-pill);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-float);
  clip-path: none;
  color: var(--color-ink);
  font-size: var(--text-body);
  outline: var(--stroke-focus) solid var(--color-accent);
}

/* The sheet is a full-height surface that Vaul slides down to the detent, and its
   whole surface is a drag handle: nothing in it is text to select. A drag across the
   head would select her name and the line under it, and the next drag on the grabber
   would drag that selection instead of the sheet — a native drag, with no pointerup
   after it (the script's `noNativeDrag` says what that costs). Libellus' chrome is no
   document either: the chat's bubbles and every UiButton do the same. */
.member-sheet {
  height: 100dvh;
  user-select: none;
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
  transition: transform var(--duration-sheet) var(--ease-sheet);
}
.member-sheet.vaul-dragging .member-footer,
.member-sheet.member-touching .member-footer,
.member-sheet[data-state='closed'] .member-footer {
  transition: none;
}

/* docs/MOTION.md, Sheet: the sheet arrives over `sheet` on the `sheet` curve
   (played in the script) and leaves over `sheetExit` on the `exit` curve. Moves
   between detents take `sheet` as well. Vaul sets its own 0.5 s on the element,
   hence the !important. The drag physics (where it lands after a release) stay
   Vaul's; while a finger holds it, it follows the finger with nothing in between.
   With Reduce Motion the global rule makes every one of these 1 ms. */
.member-sheet {
  transition: transform var(--duration-sheet) var(--ease-sheet) !important;
}
/* A finger on the content holds it (`member-touching`, the script) as Vaul's drag on the grabber does. */
.member-sheet.vaul-dragging,
.member-sheet.member-touching {
  transition: none !important;
}
/* Leaving: down and out from wherever it is (no `from`: the keyframes start at
   its current place), so a sheet dragged down leaves from under the finger. An
   animation, not a transition: the dialog stays in the page until it ends.
   Vaul names its own slide for a closing sheet, hence the !important. */
.member-sheet[data-state='closed'] {
  transition: none !important;
  animation: member-leave var(--duration-sheet-exit) var(--ease-exit) forwards !important;
}
/* The dim over the map: a drag across it would select the labels behind (a selection
   that a later drag on the sheet can drag, and one that stays after the sheet closes). */
.member-overlay {
  transition: opacity var(--duration-sheet) var(--ease-sheet) !important;
  user-select: none;
}
/* Thinned out under a finger on the content below medium: with it, not after it. */
.member-overlay.member-touching {
  transition: none !important;
}
.member-overlay[data-state='closed'] {
  transition: none !important;
  animation: member-dim-out var(--duration-sheet-exit) var(--ease-exit) forwards !important;
}
@keyframes member-leave {
  to {
    transform: translate3d(0, 100%, 0);
  }
}
@keyframes member-dim-out {
  to {
    opacity: 0;
  }
}

/* Reduce Motion: the global rule, made to hold against Vaul's own !important
   above (the arrival's crossfade is the script's). */
@media (prefers-reduced-motion: reduce) {
  .member-sheet,
  .member-sheet[data-state='closed'],
  .member-overlay,
  .member-overlay[data-state='closed'],
  .member-footer {
    transition-duration: 1ms !important;
    animation-duration: 1ms !important;
  }
}
</style>
