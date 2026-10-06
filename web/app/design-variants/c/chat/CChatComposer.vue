<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { MESSAGE_MAX } from '~/data/chat'
import { PHOTO_ACCEPT } from '~/data/chatPhoto'
import { chat } from '~/copy/chat'
import CIcon from '../ui/CIcon.vue'

// The composer in layout C: Libellus' search palette's query row (`shell/SearchOverlay.vue`) —
// a glass capsule floating over the page where the tab bar floats, `--size-query` high, the
// quiet controls on the lead and the field beside them. "Foto", "GIF" and "Nummer teilen" are
// round quiet buttons in the lead, and they step aside while she writes, exactly as the
// palette's tabs step aside for the query. Send is Libellus' one lit action: ink on the glass.
//
// Everything it does is `components/chat/ChatComposer.vue`'s: the same model, the same hidden
// file input, the same five-line growth, Return sends on a desktop keyboard only, and a tap on
// send keeps the keyboard up (the field keeps the focus).
const text = defineModel<string>({ required: true })
const emit = defineEmits<{ send: []; sharePhone: []; photo: [file: File]; gif: [] }>()

const picker = ref<HTMLInputElement | null>(null)
function picked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // The same photo may be picked again later.
  input.value = ''
  if (file) emit('photo', file)
}

const field = ref<HTMLTextAreaElement | null>(null)
const canSend = computed(() => text.value.trim().length > 0)

/** The lead is there while there is nothing to send and nobody is typing. */
const focused = ref(false)
const leadShown = computed(() => !focused.value && text.value.length === 0)

const MAX_LINES = 5

/** The field as tall as its text, at most five lines. */
function grow() {
  const el = field.value
  if (!el) return
  const style = getComputedStyle(el)
  const line = Number.parseFloat(style.lineHeight) || 24
  const chrome =
    Number.parseFloat(style.paddingTop) +
    Number.parseFloat(style.paddingBottom) +
    Number.parseFloat(style.borderTopWidth) +
    Number.parseFloat(style.borderBottomWidth)
  const max = line * MAX_LINES + chrome
  el.style.height = 'auto'
  const wanted = el.scrollHeight + Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth)
  el.style.height = `${Math.min(wanted, max)}px`
  el.style.overflowY = wanted > max ? 'auto' : 'hidden'
}

watch(text, () => nextTick(grow))
onMounted(grow)

function submit() {
  if (!canSend.value) return
  emit('send')
}

let desktop = false
onMounted(() => {
  desktop = window.matchMedia('(hover: hover) and (pointer: fine)').matches
})

function onKey(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !desktop) return
  event.preventDefault()
  submit()
}

defineExpose({ focus: () => field.value?.focus() })
</script>

<template>
  <form
    class="capsule glass edge relative flex min-h-(--size-query) items-end gap-sm rounded-xl py-sm pr-sm pl-ms shadow-palette"
    data-testid="chat.composer"
    @submit.prevent="submit"
  >
    <!-- The lead: the three quiet ways of sending something that is not words. -->
    <Transition name="c-lead">
      <div v-if="leadShown" class="flex shrink-0 items-center gap-sm pb-xs">
        <button
          type="button"
          class="quiet"
          :aria-label="chat.composer.photoLabel"
          data-testid="chat.photo"
          @click="picker?.click()"
        >
          <!-- A camera on Libellus' 24 grid (its icon set has none). -->
          <svg
            viewBox="0 0 24 24"
            width="17"
            height="17"
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            :style="{ strokeWidth: 'var(--stroke-icon)' }"
            aria-hidden="true"
          >
            <path d="M4.5 8.5h3l1.3-2h6.4l1.3 2h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z" />
            <circle cx="12" cy="13" r="3.2" />
          </svg>
        </button>
        <button
          type="button"
          class="quiet figures text-meta font-medium"
          :aria-label="chat.composer.gifLabel"
          data-testid="chat.gifButton"
          @click="emit('gif')"
        >
          {{ chat.composer.gif }}
        </button>
        <button
          type="button"
          class="quiet"
          :aria-label="chat.composer.sharePhone"
          data-testid="chat.sharePhone"
          @click="emit('sharePhone')"
        >
          <!-- A handset, on the same grid. -->
          <svg
            viewBox="0 0 24 24"
            width="17"
            height="17"
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            :style="{ strokeWidth: 'var(--stroke-icon)' }"
            aria-hidden="true"
          >
            <path
              d="M6.2 4.5h2.4l1.5 3.6-1.8 1.4a10.5 10.5 0 0 0 4.7 4.7l1.4-1.8 3.6 1.5v2.4a1.6 1.6 0 0 1-1.8 1.6A13.8 13.8 0 0 1 4.6 6.3a1.6 1.6 0 0 1 1.6-1.8z"
            />
          </svg>
        </button>
        <span class="h-ml w-(--stroke-hairline) shrink-0 self-center bg-hairline-strong" aria-hidden="true" />
      </div>
    </Transition>

    <input
      ref="picker"
      type="file"
      :accept="PHOTO_ACCEPT"
      class="sr-only"
      tabindex="-1"
      aria-hidden="true"
      data-testid="chat.photoInput"
      @change="picked"
    />
    <label for="chat-input" class="sr-only">{{ chat.composer.label }}</label>
    <textarea
      id="chat-input"
      ref="field"
      v-model="text"
      rows="1"
      :maxlength="MESSAGE_MAX"
      :placeholder="chat.composer.placeholder"
      enterkeyhint="send"
      autocomplete="off"
      class="field min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-sm text-body text-ink caret-accent outline-none placeholder:text-ink-faint"
      data-testid="chat.input"
      @focus="focused = true"
      @blur="focused = false"
      @keydown="onKey"
    />
    <button
      type="submit"
      class="send flex size-(--size-button-md) shrink-0 items-center justify-center rounded-pill"
      :class="canSend ? 'bg-ink text-on-ink shadow-button' : 'bg-fill-strong text-ink-ghost'"
      :aria-label="chat.composer.send"
      :aria-disabled="!canSend || undefined"
      data-testid="chat.send"
      @pointerdown.prevent
    >
      <CIcon name="send" :size="18" />
    </button>
  </form>
</template>

<style scoped>
/* The glass is the page's chrome, not a card: it blurs what scrolls under it. */
.capsule {
  background-color: var(--color-glass);
}

/* A quiet round control, 32 drawn, the finger's 44 around it (Libellus' palette does the same). */
.quiet {
  position: relative;
  display: flex;
  width: var(--size-button-sm);
  height: var(--size-button-sm);
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--color-fill);
  color: var(--color-ink-muted);
}
.quiet::after {
  position: absolute;
  inset: -6px;
  content: '';
}
.quiet:active {
  background: var(--color-fill-strong);
}
.quiet:focus-visible,
.send:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
}

.send {
  transition:
    background-color var(--duration-quick) var(--ease-standard),
    color var(--duration-quick) var(--ease-standard);
}

.field {
  line-height: var(--text-body--line-height);
}

/* The lead steps aside while she writes (docs/MOTION.md: short, quiet). */
.c-lead-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    translate var(--duration-standard) var(--ease-standard);
}
.c-lead-leave-active {
  transition:
    opacity var(--duration-exit) var(--ease-exit),
    translate var(--duration-exit) var(--ease-exit);
}
.c-lead-enter-from,
.c-lead-leave-to {
  opacity: 0;
  translate: calc(-1 * var(--spacing-sm)) 0;
}

@media (prefers-reduced-motion: reduce) {
  .c-lead-enter-from,
  .c-lead-leave-to {
    translate: none;
  }
}
</style>
