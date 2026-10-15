<script setup lang="ts">
import { chat } from '~/copy/chat'

// A picture of the chat, full screen (a tap on it in the thread): the image as
// large as the screen allows on a dark ground, "Schließen" in the corner, Esc
// and a tap beside the image close it too. Shown from the same short-lived URL
// the thread has (fifteen minutes); nothing is downloaded or saved. One that
// fails to load is asked for again (`failed`, the thread signs it anew — the
// audit of 2026-10-14 counted 14 chat photos whose URL had run out).
const props = defineProps<{ url: string | null; label: string }>()
const emit = defineEmits<{ close: []; failed: [] }>()

const closer = ref<HTMLButtonElement | null>(null)

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') emit('close')
}

watch(
  () => props.url,
  (url) => {
    if (url) nextTick(() => closer.value?.focus())
  },
  { immediate: true },
)
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Transition name="chat-viewer">
    <div
      v-if="url"
      class="chat-viewer fixed inset-0 z-50 flex items-center justify-center bg-ink"
      role="dialog"
      aria-modal="true"
      :aria-label="chat.viewer.label"
      data-testid="chat.viewer"
      @click.self="emit('close')"
    >
      <img :src="url" :alt="label" class="size-full object-contain" data-testid="chat.viewerImage" @error="emit('failed')" />
      <button
        ref="closer"
        type="button"
        class="chat-viewer-close absolute right-0 top-0 flex size-(--size-touch) items-center justify-center rounded-pill bg-ink/60 text-on-ink focus-visible:outline-2 focus-visible:outline-on-ink"
        :aria-label="chat.viewer.close"
        data-testid="chat.viewerClose"
        @click="emit('close')"
      >
        <ChatIcon name="close" />
      </button>
    </div>
  </Transition>
</template>

<style>
.chat-viewer {
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
}
.chat-viewer-close {
  margin-top: calc(env(safe-area-inset-top) + var(--spacing-sm));
  margin-right: calc(env(safe-area-inset-right) + var(--spacing-sm));
}
/* An overlay: it fades in over `standard`, out over `exit` (docs/MOTION.md). */
.chat-viewer-enter-active {
  transition: opacity var(--duration-standard) var(--ease-standard);
}
.chat-viewer-leave-active {
  transition: opacity var(--duration-exit) var(--ease-exit);
}
.chat-viewer-enter-from,
.chat-viewer-leave-to {
  opacity: 0;
}
</style>
