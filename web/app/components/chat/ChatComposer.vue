<script setup lang="ts">
import { MESSAGE_MAX } from '~/data/chat'
import { PHOTO_ACCEPT } from '~/data/chatPhoto'
import { chat } from '~/copy/chat'

// The composer in layout C: Libellus' search palette's query row — a glass
// capsule floating over the page where the tab bar floats, holding only the
// field and send (the one lit action: ink on the glass, nothing drawn while
// there is nothing to send). "Foto" (her gallery: the phone's own picker),
// "GIF" (our GIF picker; keyboard GIFs cannot work, Chrome on Android refuses
// inserting images from the keyboard into a web page) and "Nummer teilen"
// float above it as small glass pills, as Libellus floats its filter chips,
// and stay there while she writes (the owner: they never step aside). Sending
// never waits: the store shows the message at once.
//
// The field grows with what she writes up to five lines, then scrolls. Return
// sends on a desktop keyboard only (a fine pointer that can hover); on a phone
// it is a new line, and the button sends. A tap on the button keeps the
// keyboard up (the field keeps the focus), so she can write the next one.
const text = defineModel<string>({ required: true })
/** `gifs`: KLIPY is configured (NUXT_PUBLIC_KLIPY_KEY); without it there is no GIF button. */
const props = withDefaults(defineProps<{ gifs?: boolean }>(), { gifs: true })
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
  <div class="flex flex-col gap-sm">
    <!-- The three ways of sending something that is not words, floating above the field. -->
    <div class="flex gap-sm" data-testid="chat.actions">
      <button type="button" class="pill glass edge" :aria-label="chat.composer.photoLabel" data-testid="chat.photo" @click="picker?.click()">
        <UiIcon name="camera" :size="16" />
        <span aria-hidden="true">{{ chat.composer.photo }}</span>
      </button>
      <button v-if="props.gifs" type="button" class="pill glass edge" :aria-label="chat.composer.gifLabel" data-testid="chat.gifButton" @click="emit('gif')">
        <span class="gif" aria-hidden="true">{{ chat.composer.gif }}</span>
      </button>
      <button type="button" class="pill glass edge" :aria-label="chat.composer.sharePhone" data-testid="chat.sharePhone" @click="emit('sharePhone')">
        <!-- A handset, on the same grid. -->
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" :style="{ strokeWidth: 'var(--stroke-icon)' }" aria-hidden="true">
            <path d="M6.2 4.5h2.4l1.5 3.6-1.8 1.4a10.5 10.5 0 0 0 4.7 4.7l1.4-1.8 3.6 1.5v2.4a1.6 1.6 0 0 1-1.8 1.6A13.8 13.8 0 0 1 4.6 6.3a1.6 1.6 0 0 1 1.6-1.8z" />
          </svg>
        <span aria-hidden="true">{{ chat.composer.sharePhone }}</span>
      </button>
    </div>

    <form class="capsule glass edge relative flex items-end gap-xs pl-md shadow-palette" data-testid="chat.composer" @submit.prevent="submit">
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
        class="field min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-body text-ink caret-accent outline-none placeholder:text-ink-faint"
        data-testid="chat.input"
        @keydown="onKey"
      />
      <button
        type="submit"
        class="send flex size-(--size-button-md) shrink-0 items-center justify-center rounded-pill"
        :class="canSend ? 'bg-ink text-on-ink shadow-button' : 'text-ink-ghost'"
        :aria-label="chat.composer.send"
        :aria-disabled="!canSend || undefined"
        data-testid="chat.send"
        @pointerdown.prevent
      >
        <UiIcon name="send" :size="18" class="send-icon" />
      </button>
    </form>
  </div>
</template>

<style scoped>
/* The glass is the page's chrome, not a card: it blurs what scrolls under it. A pill while it
   holds one line, rounder corners than a card once it grows.
   The send button keeps the same room of glass above, below and beside it (`--composer-inset`),
   so it is centred while the field holds one line and, as the field grows, stays in the capsule's
   lower round end, concentric with it (its radius plus the inset is the capsule's), level with
   the last line (test round 2: it sat 2 px low before). */
.capsule {
  --composer-inset: calc((var(--size-composer) - var(--size-button-md)) / 2);
  min-height: var(--size-composer);
  padding-top: var(--composer-inset);
  padding-right: var(--composer-inset);
  padding-bottom: var(--composer-inset);
  border-radius: calc(var(--size-composer) / 2);
  background-color: var(--color-glass);
}

/* A floating action: Libellus' filter chip on glass, 34 drawn, the finger's 44 around it. */
.pill {
  position: relative;
  transition: transform var(--duration-instant) var(--ease-standard);
  display: inline-flex;
  height: 34px;
  align-items: center;
  gap: 6px;
  padding: 0 var(--spacing-ms);
  border: 0;
  border-radius: var(--radius-pill);
  background-color: var(--color-glass);
  box-shadow: var(--shadow-button);
  color: var(--color-ink-muted);
  font-size: var(--text-caption);
  line-height: 1;
  white-space: nowrap;
}
.pill::after {
  position: absolute;
  inset: -5px 0;
  content: '';
}
.pill:active {
  color: var(--color-ink);
  transform: scale(0.97);
}
.gif {
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.08em;
}
.pill:focus-visible,
.send:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
}

/* The paper plane's weight sits up and to the right of its box (its strokes' centre is 0.6 px
   right of and 0.8 px above the box's at 18 px): drawn that much back, it reads centred. */
.send-icon {
  translate: -3.5% 4.5%;
}
.send {
  transition:
    background-color var(--duration-quick) var(--ease-standard),
    color var(--duration-quick) var(--ease-standard);
}

/* Centred on the send button while it holds one line (as high as the button). */
.field {
  padding-block: calc((var(--size-button-md) - var(--text-body--line-height)) / 2);
  line-height: var(--text-body--line-height);
}
</style>
