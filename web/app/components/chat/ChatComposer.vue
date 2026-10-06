<script setup lang="ts">
import { MESSAGE_MAX } from '~/data/chat'
import { PHOTO_ACCEPT } from '~/data/chatPhoto'
import { chat } from '~/copy/chat'

// The composer (prototype "Inbox · Chat"): the chat's quick actions as quiet
// chips above the field — "Foto" (her gallery: the phone's own picker), "GIF"
// (our GIF picker; keyboard GIFs cannot work, Chrome on Android refuses
// inserting images from the keyboard into a web page) and "Nummer teilen"; the field grows with what
// she writes up to five lines, then scrolls; the send button is the accent
// circle. Sending never waits: the store shows the message at once.
//
// Return sends on a desktop keyboard only (a fine pointer that can hover); on
// a phone it is a new line, and the button sends. A tap on the button keeps the
// keyboard up (the field keeps the focus), so she can write the next one.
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
  <footer
    class="chat-composer shrink-0 border-t-(length:--stroke-hairline) border-outline/60 bg-surface px-md pt-sm"
    data-testid="chat.composer"
  >
    <div class="mx-auto max-w-(--size-max-content)">
      <div class="mb-sm flex flex-wrap items-center gap-xs">
        <button
          type="button"
          class="flex min-h-(--size-touch) items-center"
          :aria-label="chat.composer.photoLabel"
          data-testid="chat.photo"
          @click="picker?.click()"
        >
          <span class="flex items-center gap-xs rounded-pill bg-surface-low px-sm py-xs text-caption font-medium text-ink-muted">
            <ChatIcon name="photo" size="xs" />
            {{ chat.composer.photo }}
          </span>
        </button>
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
        <button
          type="button"
          class="flex min-h-(--size-touch) items-center"
          :aria-label="chat.composer.gifLabel"
          data-testid="chat.gifButton"
          @click="emit('gif')"
        >
          <span class="flex items-center rounded-pill bg-surface-low px-sm py-xs text-caption font-semibold text-ink-muted">
            {{ chat.composer.gif }}
          </span>
        </button>
        <button
          type="button"
          class="flex min-h-(--size-touch) items-center"
          data-testid="chat.sharePhone"
          @click="emit('sharePhone')"
        >
          <span class="flex items-center gap-xs rounded-pill bg-surface-low px-sm py-xs text-caption font-medium text-ink-muted">
            <ChatIcon name="phone" size="xs" />
            {{ chat.composer.sharePhone }}
          </span>
        </button>
      </div>

      <form class="flex items-end gap-sm" @submit.prevent="submit">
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
          class="min-h-(--size-touch) flex-1 resize-none overflow-hidden rounded-bubble border-(length:--stroke-hairline) border-outline bg-surface-lowest px-md py-sm text-body text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
          data-testid="chat.input"
          @keydown="onKey"
        />
        <button
          type="submit"
          class="flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill transition-colors duration-(--duration-quick) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          :class="canSend ? 'bg-accent text-on-accent' : 'bg-surface-high text-ink-faint'"
          :aria-label="chat.composer.send"
          :aria-disabled="!canSend || undefined"
          data-testid="chat.send"
          @pointerdown.prevent
        >
          <ChatIcon name="send" size="sm" />
        </button>
      </form>
    </div>
  </footer>
</template>

<style>
/* The home indicator's room, unless the keyboard covers it (`data-keyboard` on the chat). */
.chat-composer {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-sm));
  padding-left: calc(env(safe-area-inset-left) + var(--spacing-md));
  padding-right: calc(env(safe-area-inset-right) + var(--spacing-md));
}
[data-keyboard] .chat-composer {
  padding-bottom: var(--spacing-sm);
}
</style>
