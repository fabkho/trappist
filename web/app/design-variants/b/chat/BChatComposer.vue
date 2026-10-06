<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { MESSAGE_MAX } from '~/data/chat'
import { PHOTO_ACCEPT } from '~/data/chatPhoto'
import { chat } from '~/copy/chat'

// The composer of design language B (layout-sketches/b-4-chat.png, "3 · Bühne"): it no longer
// stands on a bar of its own but floats where the tab bar floats — a glass capsule with the
// field and the round send button in it. The quick actions ("Foto", "GIF", "Nummer teilen")
// are small glass chips above the capsule and step aside as soon as she writes or taps into
// the field, so the thread keeps the room.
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

/** The chips are there while there is nothing to send and nobody is typing. */
const focused = ref(false)
const chipsShown = computed(() => !focused.value && text.value.length === 0)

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
  <div class="b-composer" data-testid="chat.composer">
    <Transition name="b-chips">
      <div v-if="chipsShown" class="b-composer__chips">
        <button
          type="button"
          class="b-composer__chip"
          :aria-label="chat.composer.photoLabel"
          data-testid="chat.photo"
          @click="picker?.click()"
        >
          <ChatIcon name="photo" size="xs" />
          {{ chat.composer.photo }}
        </button>
        <button
          type="button"
          class="b-composer__chip"
          :aria-label="chat.composer.gifLabel"
          data-testid="chat.gifButton"
          @click="emit('gif')"
        >
          {{ chat.composer.gif }}
        </button>
        <button type="button" class="b-composer__chip" data-testid="chat.sharePhone" @click="emit('sharePhone')">
          <ChatIcon name="phone" size="xs" />
          {{ chat.composer.sharePhone }}
        </button>
      </div>
    </Transition>

    <input
      ref="picker"
      type="file"
      :accept="PHOTO_ACCEPT"
      class="b-composer__hidden"
      tabindex="-1"
      aria-hidden="true"
      data-testid="chat.photoInput"
      @change="picked"
    />

    <form class="b-composer__capsule" @submit.prevent="submit">
      <label for="chat-input" class="b-composer__hidden">{{ chat.composer.label }}</label>
      <textarea
        id="chat-input"
        ref="field"
        v-model="text"
        rows="1"
        :maxlength="MESSAGE_MAX"
        :placeholder="chat.composer.placeholder"
        enterkeyhint="send"
        autocomplete="off"
        class="b-composer__field"
        data-testid="chat.input"
        @focus="focused = true"
        @blur="focused = false"
        @keydown="onKey"
      />
      <button
        type="submit"
        class="b-composer__send"
        :class="{ 'b-composer__send--off': !canSend }"
        :aria-label="chat.composer.send"
        :aria-disabled="!canSend || undefined"
        data-testid="chat.send"
        @pointerdown.prevent
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 19V5M6 11l6-6 6 6" />
        </svg>
      </button>
    </form>
  </div>
</template>

<style scoped>
.b-composer {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--spacing-sm);
}

/* Not a pixel on the screen, but there for the keyboard and the screen reader. */
.b-composer__hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

.b-composer__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-xs) 6px;
}
.b-composer__chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--radius-pill);
  font-family: var(--font-sans);
  font-size: var(--text-caption);
  font-weight: 500;
  color: var(--color-ink);
  background: color-mix(in srgb, var(--color-surface-lowest) 72%, transparent);
  -webkit-backdrop-filter: blur(18px) saturate(1.6);
  backdrop-filter: blur(18px) saturate(1.6);
  box-shadow:
    inset 0 0 0 0.5px color-mix(in srgb, var(--color-ink) 14%, transparent),
    0 6px 18px color-mix(in srgb, var(--color-ink) 10%, transparent);
}
.b-composer__chip:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.b-composer__capsule {
  display: flex;
  align-items: flex-end;
  gap: var(--spacing-sm);
  min-height: 50px;
  padding: 6px 6px 6px 18px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--color-surface-lowest) 72%, transparent);
  -webkit-backdrop-filter: blur(22px) saturate(1.6);
  backdrop-filter: blur(22px) saturate(1.6);
  box-shadow:
    inset 0 0 0 0.5px color-mix(in srgb, var(--color-ink) 14%, transparent),
    0 12px 30px color-mix(in srgb, var(--color-ink) 14%, transparent);
}
.b-composer__field {
  flex: 1;
  min-width: 0;
  min-height: 38px;
  padding: 8px 0;
  border: 0;
  margin: 0;
  background: transparent;
  resize: none;
  overflow: hidden;
  font-family: var(--font-sans);
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  color: var(--color-ink);
}
.b-composer__field::placeholder {
  color: var(--color-ink-faint);
}
.b-composer__field:focus {
  outline: none;
}
.b-composer__send {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
  color: var(--color-on-accent);
  transition:
    background-color var(--duration-quick) ease-out,
    color var(--duration-quick) ease-out;
}
.b-composer__send--off {
  background: var(--color-surface-high);
  color: var(--color-ink-faint);
}
.b-composer__send svg {
  width: 18px;
  height: 18px;
}
.b-composer__send:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

/* The chips step aside while she writes (docs/MOTION.md: quiet, short). */
.b-chips-enter-active {
  transition:
    opacity var(--duration-standard) ease-out,
    transform var(--duration-standard) ease-out;
}
.b-chips-leave-active {
  transition:
    opacity var(--duration-exit) ease-in,
    transform var(--duration-exit) ease-in;
}
.b-chips-enter-from,
.b-chips-leave-to {
  opacity: 0;
  transform: translateY(6px);
}
</style>
