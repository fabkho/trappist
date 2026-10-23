<script setup lang="ts">
import { photoCopy as copy } from '~/copy/photo'

/**
 * The crop over the whole screen, for a picture she picked (her profile photo, a group's picture): the base's `UiImageCrop`
 * under a title, with "Übernehmen" and "Abbrechen". "Übernehmen" cuts the square out, scales it to ≤ `output` px and hands a
 * JPEG back.
 *
 * Stays in the app although `UiImageCrop` took the geometry, the gestures and the slider out: what is left is this app's
 * dialog (its words, the `#__nuxt` it makes inert, `screen-inset`), which another app would write for itself.
 */
const props = withDefaults(
  defineProps<{ image: HTMLImageElement; shape?: 'round' | 'square'; output?: number; title?: string; hint?: string }>(),
  { shape: 'round', output: 1024, title: undefined, hint: undefined },
)
const emit = defineEmits<{ cancel: []; confirm: [photo: Blob] }>()

const title = useTemplateRef<HTMLElement>('title')
const cropper = useTemplateRef<{ crop: () => Promise<Blob | null> }>('cropper')
const working = ref(false)

let returnFocus: HTMLElement | null = null

// A modal over the whole app: the rest is inert (out of reach for focus and screen readers) while it is open, Escape
// cancels, and focus comes back to where it was.
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && !working.value) emit('cancel')
}

onMounted(() => {
  returnFocus = document.activeElement as HTMLElement | null
  document.getElementById('__nuxt')?.setAttribute('inert', '')
  window.addEventListener('keydown', onKey)
  title.value?.focus()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  document.getElementById('__nuxt')?.removeAttribute('inert')
  returnFocus?.focus?.()
})

async function confirm() {
  if (working.value) return
  working.value = true
  try {
    const photo = await cropper.value?.crop()
    if (photo) emit('confirm', photo)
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
      aria-labelledby="photo-crop-title"
      data-testid="wizardCrop.dialog"
    >
      <header class="flex flex-col gap-xs pt-sm">
        <h2 id="photo-crop-title" ref="title" tabindex="-1" class="text-large-title text-ink focus:outline-none">
          {{ props.title ?? copy.crop.title }}
        </h2>
        <p class="text-body text-ink-muted">{{ props.hint ?? copy.crop.hint }}</p>
      </header>

      <div class="flex flex-1 flex-col justify-center gap-lg">
        <UiImageCrop ref="cropper" :image="image" :shape="shape" :output="output" data-testid="wizardCrop.cropper" />
      </div>

      <footer class="flex flex-col gap-xs">
        <UiButton block :disabled="working" :aria-busy="working || undefined" data-testid="wizardCrop.confirm" @click="confirm">
          {{ copy.crop.confirm }}
        </UiButton>
        <UiButton tone="plain" block :disabled="working" data-testid="wizardCrop.cancel" @click="emit('cancel')">
          {{ copy.crop.cancel }}
        </UiButton>
      </footer>
    </div>
  </Teleport>
</template>
