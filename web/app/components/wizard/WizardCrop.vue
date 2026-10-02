<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'

/**
 * The square crop over the whole screen: the picture under a round mask (the
 * avatar is a circle, the upload a square), moved with one finger or the
 * mouse, zoomed with two fingers, the wheel or the slider. "Übernehmen" cuts
 * the square out, scales it to ≤ 1024 px and hands a JPEG back.
 */
const props = defineProps<{ image: HTMLImageElement }>()
const emit = defineEmits<{ cancel: []; confirm: [photo: Blob] }>()

const frame = useTemplateRef<HTMLElement>('frame')
const title = useTemplateRef<HTMLElement>('title')
// The square's width, observed, so the picture follows a rotated phone.
const size = ref(0)
const crop = useCrop(() => Math.max(1, size.value))
const working = ref(false)

let observer: ResizeObserver | undefined
let returnFocus: HTMLElement | null = null

// A modal over the whole app: the rest is inert (out of reach for focus and
// screen readers) while it is open, Escape cancels, and focus comes back to
// where it was.
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && !working.value) emit('cancel')
}

onMounted(() => {
  size.value = frame.value?.clientWidth ?? 0
  crop.open({ width: props.image.naturalWidth, height: props.image.naturalHeight })
  observer = new ResizeObserver(([entry]) => {
    const next = entry?.contentRect.width ?? 0
    const previous = size.value
    size.value = next
    crop.resize(previous, next)
  })
  if (frame.value) observer.observe(frame.value)

  returnFocus = document.activeElement as HTMLElement | null
  document.getElementById('__nuxt')?.setAttribute('inert', '')
  window.addEventListener('keydown', onKey)
  title.value?.focus()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('keydown', onKey)
  document.getElementById('__nuxt')?.removeAttribute('inert')
  returnFocus?.focus?.()
})

const placement = computed(() => crop.placement())

const zoom = computed({
  get: () => crop.state.zoom,
  set: (value: number) => crop.setZoom(Number(value)),
})

async function confirm() {
  const rect = crop.rect()
  if (!rect || working.value) return
  working.value = true
  try {
    emit('confirm', await renderCrop(props.image, rect))
  } finally {
    working.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      class="screen-inset fixed inset-0 z-50 flex flex-col bg-surface"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wizard-crop-title"
      data-testid="wizardCrop.dialog"
    >
      <header class="flex flex-col gap-xs pt-sm">
        <h2
          id="wizard-crop-title"
          ref="title"
          tabindex="-1"
          class="font-serif text-title font-medium text-ink italic focus:outline-none"
        >
          {{ copy.photo.crop.title }}
        </h2>
        <p class="text-body text-ink-muted">{{ copy.photo.crop.hint }}</p>
      </header>

      <div class="flex flex-1 flex-col justify-center gap-lg">
        <div
          ref="frame"
          class="relative aspect-square w-full touch-none overflow-hidden rounded-xl bg-surface-high select-none"
          role="img"
          :aria-label="copy.photo.crop.area"
          data-testid="wizardCrop.area"
          @pointerdown="crop.onPointerDown"
          @pointermove="crop.onPointerMove"
          @pointerup="crop.onPointerUp"
          @pointercancel="crop.onPointerUp"
          @wheel="crop.onWheel"
        >
          <img
            v-if="placement"
            :src="image.src"
            alt=""
            draggable="false"
            class="pointer-events-none absolute top-0 left-0 max-w-none origin-top-left"
            :style="{
              width: `${placement.width}px`,
              height: `${placement.height}px`,
              transform: `translate(${placement.x}px, ${placement.y}px)`,
            }"
          />
          <!-- The circle the avatar will show; the corners stay visible but
               dimmed, since the upload itself is the whole square. -->
          <svg
            class="pointer-events-none absolute inset-0 size-full"
            viewBox="0 0 100 100"
            aria-hidden="true"
          >
            <path
              d="M0 0h100v100H0Z M50 0a50 50 0 1 0 0.001 0Z"
              fill-rule="evenodd"
              class="fill-surface/70"
            />
            <circle
              cx="50"
              cy="50"
              r="49.75"
              fill="none"
              class="stroke-surface-lowest"
              stroke-width="0.5"
            />
          </svg>
        </div>

        <div class="flex items-center gap-sm text-ink-muted">
          <button
            type="button"
            class="flex size-(--size-touch) items-center justify-center rounded-pill"
            :aria-label="`${copy.photo.crop.zoom} −`"
            data-testid="wizardCrop.zoomOut"
            @click="zoom = zoom - 0.25"
          >
            <WizardIcon name="minus" :size="20" />
          </button>
          <input
            v-model.number="zoom"
            type="range"
            min="1"
            :max="MAX_ZOOM"
            step="0.01"
            class="h-(--size-touch) flex-1 accent-accent"
            :aria-label="copy.photo.crop.zoom"
            data-testid="wizardCrop.zoom"
          />
          <button
            type="button"
            class="flex size-(--size-touch) items-center justify-center rounded-pill"
            :aria-label="`${copy.photo.crop.zoom} +`"
            data-testid="wizardCrop.zoomIn"
            @click="zoom = zoom + 0.25"
          >
            <WizardIcon name="plus" :size="20" />
          </button>
        </div>
      </div>

      <footer class="flex flex-col gap-xs">
        <AppButton :busy="working" data-testid="wizardCrop.confirm" @click="confirm">
          {{ copy.photo.crop.confirm }}
        </AppButton>
        <AppButton
          tone="tertiary"
          :disabled="working"
          data-testid="wizardCrop.cancel"
          @click="emit('cancel')"
        >
          {{ copy.photo.crop.cancel }}
        </AppButton>
      </footer>
    </div>
  </Teleport>
</template>
