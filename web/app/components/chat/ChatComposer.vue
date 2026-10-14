<script setup lang="ts">
import { MESSAGE_MAX } from '~/data/chat'
import { PHOTO_ACCEPT } from '~/data/chatPhoto'
import { chat } from '~/copy/chat'
import { clock, VOICE_MAX_MS, type PreparedVoice } from '~/data/chatVoice'
import { LIVE_BARS, useVoiceRecorder } from '~/composables/useVoiceRecorder'
import type { ItemQuote } from '~/stores/chat'

// The composer in layout C: Libellus' search palette's query row — a glass
// capsule floating over the page where the tab bar floats, holding only the
// field and send (the one lit action: ink on the glass, nothing drawn while
// there is nothing to send). "Foto" (her gallery: the phone's own picker),
// "GIF" (our GIF picker; keyboard GIFs cannot work, Chrome on Android refuses
// inserting images from the keyboard into a web page) and "Nummer teilen"
// float above it as small glass pills, as Libellus floats its filter chips.
// While the field has the keyboard (r8, iPhone test round) they fold away: the
// row's room goes to the thread and the capsule stands alone on the keyboard, as
// in iMessage. They come back when she leaves the field (a drag on the thread
// closes the keyboard, friends/[id].vue). Libellus has no composer to copy; its
// chips stay, but no keyboard shares its screen with a thread. Sending never
// waits: the store shows the message at once.
//
// Voice messages (r6): while the field is empty the microphone stands where send is. Tap to start
// (a tap to stop would be easy to miss on a hold, and two minutes is a long time to hold a thumb:
// it also works with VoiceOver and Switch Control, and the iPhone's long-press callout never gets in
// the way). The capsule then holds ✕ (throw away), the live bars, the timer and send; the floating
// pills give way to one line, „Aufnahme läuft“. Send posts it, at two minutes it stops by itself and
// still waits for ✕ or send.
//
// The field grows with what she writes up to five lines, then scrolls. Return
// sends on a desktop keyboard only (a fine pointer that can hover); on a phone
// it is a new line, and the button sends. A tap on the button keeps the
// keyboard up (the field keeps the focus), so she can write the next one.
//
// The Feed's comment bar is this same component (`comment`, owner's addition of 2026-10-13: not a new field): the
// capsule with the field and send and nothing else, no Foto / Nummer chips and no microphone (its one chip is „GIF“, F3). What it says
// (`placeholder`, `label`), how much it takes (`max`) and what its test ids start with (`testid`) come from the caller,
// and `note` is the one glass pill above it („Antwort an Dana ×“ / „Kommentar bearbeiten ×“) in the place of the chips.
// Chat passes none of it (its own addition is the quote, `quote`).
//
// Answering one message (owner's round r10, as in WhatsApp) is the chat's own shade of that: while she
// answers, the quote stands over the capsule — the accent stripe, who wrote it ("Du" for her own) and its
// first words — with the ✕ that takes it back. It stays while the keyboard is up (the chips fold away, the
// quote is what she is writing about), and the field keeps the focus through both.
const text = defineModel<string>({ required: true })
/** `gifs`: KLIPY is configured (NUXT_PUBLIC_KLIPY_KEY); without it there is no GIF button. */
const props = withDefaults(
  defineProps<{
    gifs?: boolean
    /** The Feed's comment bar: only the field and send. */
    comment?: boolean
    placeholder?: string
    label?: string
    max?: number
    /** The test ids' start: `chat` → `chat.input`, `chat.send`, `chat.composer`. */
    testid?: string
    /** A pill over the capsule (the comment bar's reply / edit mode) and what its ✕ says. */
    note?: string | null
    noteLabel?: string
    /** The message she answers, as the quote over the capsule (`chat.reply`); null when she answers nothing. */
    quote?: ItemQuote | null
  }>(),
  {
    gifs: true,
    comment: false,
    placeholder: undefined,
    label: undefined,
    max: MESSAGE_MAX,
    testid: 'chat',
    note: null,
    noteLabel: undefined,
    quote: null,
  },
)
const emit = defineEmits<{
  dismissNote: []
  send: []
  sharePhone: []
  photo: [file: File]
  gif: []
  /** A finished recording, to send. */
  voice: [voice: PreparedVoice]
  /** The microphone did not start, or the recording did not come out: the sentence. */
  voiceError: [message: string]
  /** She takes the quote back: the next message answers nothing. */
  cancelQuote: []
}>()

const recorder = useVoiceRecorder()
const recording = computed(() => recorder.state.value !== 'idle')
const timer = computed(() => clock(recorder.elapsedMs.value / 1000))
/** The live bars as a fixed row: the newest on the right, older ones scrolling off to the left. */
const liveBars = computed(() => {
  const latest = recorder.bars.value
  return Array.from({ length: LIVE_BARS }, (_, i) => latest[latest.length - LIVE_BARS + i] ?? 0)
})

async function startVoice() {
  const problem = await recorder.start()
  if (problem) emit('voiceError', chat.voice.problems[problem])
}
async function sendVoice() {
  const voice = await recorder.finish()
  if (voice) emit('voice', voice)
  else emit('voiceError', chat.voice.problems.failed)
}
watch(recording, (now) => {
  // The field leaves while recording, and an element that is removed sends no blur.
  if (now) focused.value = false
  else void nextTick(grow)
})

const picker = ref<HTMLInputElement | null>(null)
function picked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // The same photo may be picked again later.
  input.value = ''
  if (file) emit('photo', file)
}

const field = ref<HTMLTextAreaElement | null>(null)
/** The field has the focus (the keyboard is up): the chips fold away. */
const focused = ref(false)
const canSend = computed(() => text.value.trim().length > 0)
const placeholderText = computed(() => props.placeholder ?? chat.composer.placeholder)
const labelText = computed(() => props.label ?? chat.composer.label)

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

/**
 * Closes the keyboard, as a drag on the thread does (iMessage): not while a voice message is being
 * recorded or waits to be sent (the field is not there, and nothing may close under her thumb).
 */
function blur() {
  if (recording.value) return
  if (document.activeElement === field.value) field.value?.blur()
}

/** The ✕ takes the quote back and puts the focus where she is writing. */
function dropQuote() {
  emit('cancelQuote')
  void nextTick(() => field.value?.focus())
}

defineExpose({ focus: () => field.value?.focus(), blur })
</script>

<template>
  <div class="flex flex-col">
    <!-- The three ways of sending something that is not words, floating above the field. -->
    <div
      v-if="comment && (note || props.gifs)"
      class="actions"
      :data-folded="(!note && focused) || undefined"
      :inert="(!note && focused) || undefined"
      :data-testid="`${testid}.actions`"
    >
      <div class="actions-row flex gap-sm">
        <p v-if="note" class="pill glass edge" role="status" :data-testid="`${testid}.note`">
          <span>{{ note }}</span>
          <button type="button" class="note-close" :aria-label="noteLabel" :data-testid="`${testid}.noteClose`" @click="emit('dismissNote')">
            <UiIcon name="close" :size="14" />
          </button>
        </p>
        <!-- The comment bar's one chip (wave F3): a GIF from the picker. Not while she changes a comment (the caller leaves `gifs` off). -->
        <button v-if="props.gifs" type="button" class="pill glass edge" :aria-label="chat.composer.gifLabel" :data-testid="`${testid}.gifButton`" @click="emit('gif')">
          <span class="gif" aria-hidden="true">{{ chat.composer.gif }}</span>
        </button>
      </div>
    </div>
    <div v-else-if="comment" />
    <div v-else-if="recording" class="status flex" data-testid="chat.recordingStatus">
      <p class="pill glass edge" role="status">
        <span class="dot" aria-hidden="true" />
        <span>{{ recorder.limitReached.value ? chat.voice.limit : recorder.state.value === 'stopped' ? chat.voice.stopped : chat.voice.recording }}</span>
      </p>
    </div>
    <!-- The row folds (its room goes to 0) while the field has the keyboard. -->
    <div v-else class="actions" :data-folded="focused || undefined" :inert="focused || undefined" data-testid="chat.actions">
      <div class="actions-row flex gap-sm">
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
    </div>

    <!-- The message she answers (r10): the accent stripe, who wrote it and its first words. -->
    <div v-if="quote" class="quote glass edge" :data-testid="`${testid}.quoteBar`">
      <span class="stripe" aria-hidden="true" />
      <span class="flex min-w-0 flex-col">
        <span class="name truncate" :data-testid="`${testid}.quoteBarName`">{{ quote.name }}</span>
        <span class="preview line-clamp-1" :data-testid="`${testid}.quoteBarPreview`">{{ quote.preview }}</span>
      </span>
      <button
        type="button"
        class="cancel flex size-(--size-button-md) shrink-0 items-center justify-center rounded-pill text-ink-muted"
        :aria-label="chat.reply.cancel"
        :data-testid="`${testid}.quoteCancel`"
        @click="dropQuote"
      >
        <UiIcon name="close" :size="20" />
      </button>
    </div>

    <form class="capsule glass edge relative flex items-end gap-xs pl-md shadow-palette" :data-testid="`${testid}.composer`" @submit.prevent="submit">
      <input
        v-if="!comment"
        ref="picker"
        type="file"
        :accept="PHOTO_ACCEPT"
        class="sr-only"
        tabindex="-1"
        aria-hidden="true"
        data-testid="chat.photoInput"
        @change="picked"
      />
      <!-- Recording: ✕, the live bars, the timer, send. -->
      <div v-if="recording" class="flex min-w-0 flex-1 items-center gap-sm" role="group" :aria-label="chat.voice.recording" data-testid="chat.recorder">
        <button
          type="button"
          class="send -ml-sm flex size-(--size-button-md) shrink-0 items-center justify-center rounded-pill text-ink-muted"
          :aria-label="chat.voice.cancel"
          data-testid="chat.voiceCancel"
          @click="recorder.cancel()"
        >
          <UiIcon name="close" :size="20" />
        </button>
        <div class="live flex h-(--size-button-md) min-w-0 flex-1 items-center gap-xxs text-ink" aria-hidden="true" data-testid="chat.voiceLevels">
          <span
            v-for="(level, i) in liveBars"
            :key="i"
            class="flex-1 rounded-pill bg-current"
            :class="level > 0 ? '' : 'opacity-35'"
            :style="{ height: `${Math.max(8, Math.round(level * 100))}%` }"
          />
        </div>
        <time class="figures shrink-0 text-body text-ink tabular-nums" role="timer" :aria-label="chat.voice.timer(timer, clock(VOICE_MAX_MS / 1000))" data-testid="chat.voiceTimer" :data-ms="Math.round(recorder.elapsedMs.value)">
          {{ timer }}
        </time>
        <button
          type="button"
          class="send flex size-(--size-button-md) shrink-0 items-center justify-center rounded-pill bg-ink text-on-ink shadow-button"
          :aria-label="chat.voice.send"
          :disabled="recorder.state.value === 'starting' || undefined"
          data-testid="chat.voiceSend"
          @click="sendVoice"
        >
          <UiIcon name="send" :size="18" class="send-icon" />
        </button>
      </div>
      <label v-if="!recording" :for="`${testid}-input`" class="sr-only">{{ labelText }}</label>
      <textarea
        v-if="!recording"
        :id="`${testid}-input`"
        ref="field"
        v-model="text"
        rows="1"
        :maxlength="max"
        :placeholder="placeholderText"
        enterkeyhint="send"
        autocomplete="off"
        class="field min-w-0 flex-1 resize-none overflow-hidden bg-transparent text-body text-ink caret-accent outline-none placeholder:text-ink-faint"
        :data-testid="`${testid}.input`"
        @keydown="onKey"
        @focus="focused = true"
        @blur="focused = false"
      />
      <button
        v-if="!recording && (canSend || comment || !recorder.supported.value)"
        type="submit"
        class="send flex size-(--size-button-md) shrink-0 items-center justify-center rounded-pill"
        :class="canSend ? 'bg-ink text-on-ink shadow-button' : 'text-ink-ghost'"
        :aria-label="chat.composer.send"
        :aria-disabled="!canSend || undefined"
        :data-testid="`${testid}.send`"
        @pointerdown.prevent
      >
        <UiIcon name="send" :size="18" class="send-icon" />
      </button>
      <!-- Nothing to send yet: the microphone takes its place. -->
      <button
        v-else-if="!recording && !comment"
        type="button"
        class="send flex size-(--size-button-md) shrink-0 items-center justify-center rounded-pill text-ink-muted"
        :aria-label="chat.voice.record"
        data-testid="chat.record"
        @click="startVoice"
      >
        <UiIcon name="mic" :size="20" />
      </button>
    </form>
  </div>
</template>

<style scoped>
/* The chips' row, `sm` above the capsule. Folding takes its room to 0 (grid rows, so it needs no
   measured height) and fades it, on the standard motion. */
.actions {
  display: grid;
  grid-template-rows: 1fr;
  padding-bottom: var(--spacing-sm);
  transition:
    grid-template-rows var(--duration-standard) var(--ease-standard),
    padding-bottom var(--duration-standard) var(--ease-standard),
    opacity var(--duration-standard) var(--ease-standard),
    visibility var(--duration-standard);
}
.actions[data-folded] {
  grid-template-rows: 0fr;
  padding-bottom: 0;
  opacity: 0;
  visibility: hidden;
}
.actions-row {
  min-height: 0;
  overflow: hidden;
}
/* Open, the pills' shadows are not clipped; folding (and fading out) clips the row. */
.actions:not([data-folded]) .actions-row {
  overflow: visible;
}
.status {
  padding-bottom: var(--spacing-sm);
}

/* The quote bar over the capsule: the same glass as the composer (it floats over the thread),
   one step narrower than it, so it reads as belonging to the field under it. */
.quote {
  display: flex;
  min-height: var(--size-touch);
  align-items: center;
  gap: var(--spacing-sm);
  margin-bottom: var(--spacing-sm);
  padding: var(--spacing-xxs) var(--spacing-xs) var(--spacing-xxs) var(--spacing-sm);
  border-radius: var(--radius-xl);
  background-color: var(--color-glass);
  box-shadow: var(--shadow-palette);
}
.stripe {
  width: var(--stroke-focus);
  align-self: stretch;
  flex-shrink: 0;
  margin: var(--spacing-sm) 0;
  border-radius: var(--radius-pill);
  background-color: var(--color-accent);
}
.name {
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  font-weight: var(--font-weight-medium);
  color: var(--color-accent-ink);
}
.preview {
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
}
.cancel:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
}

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
/* The ✕ of the comment bar's note: a finger's 44 around the small mark. */
.note-close {
  position: relative;
  /* Over the pill's own ::after (its finger-sized hit area), or that would take the tap. */
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-right: calc(var(--spacing-xs) * -1);
  color: var(--color-ink-faint);
}
.note-close::after {
  position: absolute;
  inset: -12px;
  content: '';
}
.note-close:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
  border-radius: var(--radius-pill);
}
/* The red dot of the recording line. */
.dot {
  width: var(--spacing-sm);
  height: var(--spacing-sm);
  border-radius: var(--radius-pill);
  background-color: var(--color-error);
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
