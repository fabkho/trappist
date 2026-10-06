<script setup lang="ts">
// Libellus' bottom sheet (`components/ui/Sheet.vue`), ported for layout C: it rises over a scrim
// with a grabber and a title row — a text Cancel at the top left (never a round ✕), the title in
// the middle, the sheet's one action at the right in the lamp colour, and a hairline under that
// row once the content scrolls. Closed by Cancel, a tap on the scrim, Escape or a swipe down.
// Geometry from Libellus' measured iOS 26 sheet: grabber 36 × 5, 5 below the top edge; the title
// row 44 high starting `md` below it; `md` to the content and `md` under it above the bottom
// inset; at its tallest it stops `sm` under the status bar.
//
// While it is open the rest of the app is out of reach (`inert`), the page does not scroll, and
// focus is inside it; closing gives focus back to what opened it (./useModalLayer.ts).
import { useModalLayer } from './useModalLayer'

const open = defineModel<boolean>('open', { required: true })

withDefaults(
  defineProps<{ title: string; testid: string; action?: string; actionDisabled?: boolean; cancel?: string }>(),
  { action: undefined, actionDisabled: false, cancel: 'Abbrechen' },
)
const emit = defineEmits<{ action: [] }>()

function close() {
  open.value = false
}

// --------------------------------------------------------------- swipe down

/** How far it has to travel down before it lets go, or how fast a short flick has to be. */
const DISMISS_DISTANCE = 80
const DISMISS_VELOCITY = 0.5
const offset = ref(0)
const dragging = ref(false)
let start: { y: number; time: number; id: number } | null = null

function onPointerdown(event: PointerEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, button, a, [data-no-swipe]')) return
  for (let el = target; el && el !== event.currentTarget; el = el.parentElement) if (el.scrollTop > 0) return
  start = { y: event.clientY, time: event.timeStamp, id: event.pointerId }
  dragging.value = true
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}
function onPointermove(event: PointerEvent) {
  if (!start || event.pointerId !== start.id) return
  offset.value = Math.max(0, event.clientY - start.y)
}
function end(event: PointerEvent) {
  if (!start || event.pointerId !== start.id) return
  const distance = Math.max(0, event.clientY - start.y)
  const velocity = distance / Math.max(1, event.timeStamp - start.time)
  start = null
  dragging.value = false
  offset.value = 0
  if (distance > DISMISS_DISTANCE || (distance > 12 && velocity > DISMISS_VELOCITY)) close()
}
const handlers = { pointerdown: onPointerdown, pointermove: onPointermove, pointerup: end, pointercancel: end }

const panelStyle = computed(() =>
  offset.value ? { transform: `translateY(${offset.value}px)`, transition: dragging.value ? 'none' : undefined } : {},
)

// ------------------------------------------------------------- the layer

const scrim = useTemplateRef<HTMLElement>('scrim')
const panel = useTemplateRef<HTMLElement>('panel')
const body = useTemplateRef<HTMLElement>('body')
const { afterLeave } = useModalLayer(open, {
  elements: () => [scrim.value, panel.value],
  initialFocus: () => panel.value?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.value,
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') close()
}
watch(open, (isOpen) => {
  if (!import.meta.client) return
  if (isOpen) window.addEventListener('keydown', onKeydown)
  else window.removeEventListener('keydown', onKeydown)
})
onUnmounted(() => import.meta.client && window.removeEventListener('keydown', onKeydown))

/** The body is scrolled: a hairline under the header keeps the rows from running into it. */
const scrolled = ref(false)
function onScroll() {
  scrolled.value = (body.value?.scrollTop ?? 0) > 0
}

const titleId = useId()
</script>

<template>
  <Teleport to="body">
    <Transition name="scrim">
      <div
        v-if="open"
        ref="scrim"
        class="fixed inset-0 z-40 touch-none bg-scrim"
        aria-hidden="true"
        :data-testid="`${testid}.scrim`"
        @click="close"
      />
    </Transition>
    <Transition name="sheet" @after-leave="afterLeave">
      <section
        v-if="open"
        ref="panel"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
        class="sheet safe-bottom fixed inset-x-0 bottom-0 z-50 mx-auto flex w-full max-w-(--size-max-content) flex-col rounded-t-sheet bg-surface-sheet shadow-sheet outline-none"
        :style="panelStyle"
        :data-testid="testid"
        v-on="handlers"
      >
        <header
          class="relative box-content grid h-(--size-touch) shrink-0 touch-none grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-sm px-ml pt-md"
        >
          <span
            class="pointer-events-none absolute inset-x-0 top-(--spacing-grabber) mx-auto h-(--size-grabber-height) w-(--size-grabber) rounded-pill bg-ink-ghost"
            aria-hidden="true"
          />
          <div class="grid justify-items-start">
            <button
              type="button"
              class="col-start-1 row-start-1 -ml-sm min-h-(--size-touch) px-sm text-body text-ink-muted hover:text-ink"
              :data-testid="`${testid}.cancel`"
              @click="close"
            >
              {{ cancel }}
            </button>
            <span v-if="action" class="invisible col-start-1 row-start-1 -ml-sm px-sm text-body font-semibold" aria-hidden="true">
              {{ action }}
            </span>
          </div>
          <h2 :id="titleId" class="min-w-0 truncate text-center text-body font-semibold" :data-testid="`${testid}.sheetTitle`">
            {{ title }}
          </h2>
          <div class="grid justify-items-end">
            <button
              v-if="action"
              type="button"
              :disabled="actionDisabled"
              class="col-start-1 row-start-1 -mr-sm min-h-(--size-touch) px-sm text-body font-semibold text-accent-ink disabled:text-ink-ghost"
              :data-testid="`${testid}.action`"
              @click="emit('action')"
            >
              {{ action }}
            </button>
            <span class="invisible col-start-1 row-start-1 -mr-sm px-sm text-body" aria-hidden="true">{{ cancel }}</span>
          </div>
          <span
            class="rule pointer-events-none absolute inset-x-0 bottom-0 h-(--stroke-hairline) bg-hairline-strong"
            :class="scrolled && 'on'"
            aria-hidden="true"
          />
        </header>
        <div
          ref="body"
          class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-ml pt-md pb-md"
          @scroll.passive="onScroll"
        >
          <slot />
        </div>
      </section>
    </Transition>
  </Teleport>
</template>

<style scoped>
.sheet {
  max-height: calc(100dvh - var(--bar-top) - var(--spacing-sm));
  transition: transform var(--duration-sheet) var(--ease-sheet);
}

.sheet-enter-active {
  transition: transform var(--duration-sheet) var(--ease-sheet);
}
.sheet.sheet-leave-active {
  transition: transform var(--duration-sheet-exit) var(--ease-exit);
}
.sheet-enter-from,
.sheet-leave-to {
  transform: translateY(100%);
}

/* The header's hairline shows once the body has scrolled under it. */
.rule {
  opacity: 0;
  transition: opacity var(--duration-quick) var(--ease-standard);
}
.rule.on {
  opacity: 1;
}

.scrim-enter-active {
  transition: opacity var(--duration-sheet) var(--ease-standard);
}
.scrim-leave-active {
  transition: opacity var(--duration-sheet-exit) var(--ease-exit);
}
.scrim-enter-from,
.scrim-leave-to {
  opacity: 0;
}
</style>
