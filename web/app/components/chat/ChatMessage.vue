<script setup lang="ts">
import { DELETED_MEMBER_NAME, isFromDeletedMember, systemText, type ReactionEmoji } from '~/data/chat'
import { chat } from '~/copy/chat'
import type { ChatItem } from '~/stores/chat'
import { tick } from '#ui/utils/haptics'
import { clockTime } from './timeline'

// One message of the thread (docs/DESIGN.md §6 "Chat bubble", docs/MOTION.md
// "Arrive"). Hers is a raised paper card on the left (`surface-raised`, a
// hairline edge, `elevation-raised`, `body` in ink); mine is ink with `on-ink`
// type on the right; both 78 % wide at most, radius `lg`. The corner towards the
// speaker's side is small (`tail`) on the last message of a run only
// (`endsRun`, the thread decides), the earlier ones stay round. A photo or GIF
// is the card's content: the image fills the same shape (hers keeps the
// hairline over the picture). A system line sits centred and quiet, a shared
// number is the phone card. The time shows on a long press only.
//
// Mine on its way is a touch lighter; held up long enough, "Wird gesendet …"
// shows under it. Mine that did not go out sends again on a tap: the bubble,
// or the reason under it, which is the named button. "Gelesen" goes under my
// last message once she has read it (the thread decides which).
//
// A line of a member who deleted her account (`senderId` null, not a system
// line, #21) stands on her side as before; the first of a run is signed
// "Gelöschtes Mitglied" above the bubble (`signed`, the thread decides).
//
// Reactions (test round 2): a long press on a stored message opens the
// reaction bar over it (`reacting`, the thread keeps one open at a time and
// says whether it fits above, `placement`); a right click does the same with
// a mouse. Nothing under the bubble moves for it (the time stays the long
// press's on a message still on its way). Without a long press:
// the „Reagieren“ button after the bubble, out of sight until it has the focus
// (VoiceOver, Switch Control, a keyboard), and the pill itself. The pill sits
// on the bubble's inner lower corner: the emoji, a 2 when both chose the same.
//
// Double tap (a double click with a mouse) on a bubble puts my ❤️ on it, or takes
// it back when it is there: the same path as the bar's ❤️ (`react`), on hers and
// on mine, only on a message she may react to. A short heart pops on the bubble
// (`heart-pop`, docs/MOTION.md) with a haptic tick. Taps are counted on `click`,
// so a finger and a mouse go the same way; a single tap on text waits for
// nothing. A photo or GIF opens full screen on a single tap as before, but where
// it can be liked it waits one double-tap window for a second tap first. A link,
// a button (the phone card's) or the pill is never a like. A second mouse press
// does not select a word under the bubble.
const props = withDefaults(
  defineProps<{
    item: ChatItem
    read: boolean
    fresh: boolean
    signed?: boolean
    /** The last message of a run from the same person: only it has the small corner. */
    endsRun?: boolean
    /** She may react here (a stored message, not a system line, nobody departed). */
    canReact?: boolean
    reacting?: boolean
    placement?: 'above' | 'below'
  }>(),
  { signed: false, endsRun: true, canReact: false, reacting: false, placement: 'above' },
)
const emit = defineEmits<{
  retry: [key: string]
  open: [item: ChatItem]
  reactOpen: [key: string, element: HTMLElement]
  reactClose: []
  react: [messageId: string, emoji: ReactionEmoji]
}>()

// A picture keeps its shape before it loads: as wide as 70 % of the thread or
// as wide as its shape allows at 20 rem high, whichever is less.
const mediaStyle = computed(() => {
  const m = props.item.media
  if (!m) return undefined
  const ratio = m.width / m.height
  return { aspectRatio: `${m.width} / ${m.height}`, width: `min(70vw, calc(20rem * ${ratio.toFixed(4)}))` }
})
const mediaLabel = computed(() =>
  props.item.media?.kind === 'gif' ? chat.media.gif(props.item.mine) : chat.media.photo(props.item.mine),
)
// The small corner towards the speaker's side, on the last message of a run.
const tail = computed(() => (props.endsRun ? (props.item.mine ? 'rounded-br-tail' : 'rounded-bl-tail') : ''))
const broken = ref(false)
watch(() => props.item.media?.url, () => (broken.value = false))

function tapMedia(event: Event) {
  if (swallowAfterPress(event)) return
  if (failed.value) return emit('retry', props.item.key)
  if (!props.item.media?.url || broken.value) return
  if (!reactable.value) return emit('open', props.item)
  // A second tap inside the window is a like; without one the picture opens.
  if (registerTap()) return clearTimeout(openTimer)
  clearTimeout(openTimer)
  openTimer = setTimeout(() => emit('open', props.item), DOUBLE_TAP_MS)
}

/** A voice message that is still there (one whose sender left is the "entfernt" line instead). */
const isVoice = computed(() => props.item.kind === 'media' && props.item.media?.kind === 'voice' && !props.item.media.removed)
const voiceBubble = ref<{ toggle: () => void } | null>(null)

/**
 * The play button's tap: counted like a tap on a picture. A failed message sends again; a second tap
 * inside the double-tap window likes (the sound goes on); anything else plays or pauses.
 */
function tapVoice(event: Event) {
  if (swallowAfterPress(event)) return
  if (failed.value) return emit('retry', props.item.key)
  if (registerTap()) return
  voiceBubble.value?.toggle()
}

const departed = computed(() => isFromDeletedMember(props.item))
const at = computed(() => new Date(props.item.createdAt))
const time = computed(() => clockTime(at.value))

const failed = computed(() => props.item.delivery === 'failed')
const failedText = computed(() => (props.item.error ? `${props.item.error} ${chat.retryHint}` : chat.failed))

// "Wird gesendet …" only once a send is taking a while, so a quick one never flickers.
const slow = ref(false)
let slowTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => props.item.delivery,
  (delivery) => {
    clearTimeout(slowTimer)
    slow.value = false
    if (delivery === 'sending') slowTimer = setTimeout(() => (slow.value = true), 1_500)
  },
  { immediate: true },
)

// Long press: the reaction bar over a stored message; on one still on its way,
// the time under the bubble until the next long press.
const showTime = ref(false)
const reactable = computed(() => props.canReact && !!props.item.id && props.item.delivery === 'sent')
const holder = ref<HTMLElement | null>(null)
let pressTimer: ReturnType<typeof setTimeout> | undefined
/** When the last long press fired: the click that ends it is not a tap on the bubble. */
let pressedAt = 0
function pressStart(event: PointerEvent) {
  if (event.button > 0) return
  clearTimeout(pressTimer)
  pressedAt = 0
  pressTimer = setTimeout(() => {
    pressedAt = Date.now()
    if (reactable.value) openBar('press')
    else showTime.value = !showTime.value
  }, 450)
}
function pressEnd() {
  clearTimeout(pressTimer)
}

// Double tap: a second tap within the window likes (or un-likes) with ❤️.
const DOUBLE_TAP_MS = 300
const HEART: ReactionEmoji = '❤️'
let lastTapAt = 0
let openTimer: ReturnType<typeof setTimeout> | undefined
const pop = ref(0)
/** Counts a tap; true when it was the second of a double tap (and has liked). */
function registerTap(): boolean {
  const now = Date.now()
  if (!reactable.value || now - lastTapAt > DOUBLE_TAP_MS) {
    lastTapAt = now
    return false
  }
  lastTapAt = 0
  const adding = props.item.myReaction !== HEART
  if (props.item.id) emit('react', props.item.id, HEART)
  if (adding) {
    tick()
    pop.value++
  }
  return true
}
function onHolderClick(event: MouseEvent) {
  if (swallowAfterPress(event)) return
  if (failed.value && (props.item.kind === 'text' || isVoice.value)) return emit('retry', props.item.key)
  // Links and buttons (the phone card's) keep their own tap.
  if ((event.target as HTMLElement | null)?.closest('a, button')) return
  registerTap()
}
function onMouseDown(event: MouseEvent) {
  // The second press of a double click would select the word under it.
  if (event.detail > 1 && reactable.value) event.preventDefault()
}
function swallowAfterPress(event: Event) {
  const after = pressedAt > 0 && Date.now() - pressedAt < 1_000
  pressedAt = 0
  if (!after) return false
  event.stopPropagation()
  event.preventDefault()
  return true
}

/** How the bar was opened: by a press (focus goes nowhere after), or a button (focus comes back to it). */
const openedBy = ref<'press' | 'button'>('press')
const reactButton = ref<HTMLButtonElement | null>(null)
function openBar(by: 'press' | 'button') {
  if (!reactable.value || !holder.value) return
  openedBy.value = by
  if (by === 'press') tick()
  emit('reactOpen', props.item.key, holder.value)
}
function onContextMenu() {
  // A right click (or Android's long press, which fires it too).
  if (reactable.value && !props.reacting) openBar('press')
}
watch(
  () => props.reacting,
  (open, was) => {
    if (open || !was) return
    if (openedBy.value === 'button') void nextTick(() => reactButton.value?.focus({ preventScroll: true }))
  },
)
function pick(emoji: ReactionEmoji) {
  if (props.item.id) emit('react', props.item.id, emoji)
  emit('reactClose')
}

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined
async function copyText() {
  emit('reactClose')
  try {
    await navigator.clipboard.writeText(props.item.body)
    copied.value = true
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => (copied.value = false), 1_500)
  } catch {
    // Nothing to say: the text stays selectable with a mouse.
  }
}

function openFromPill(event: Event) {
  if (!swallowAfterPress(event)) openBar('button')
}
const pillEmoji = computed(() => props.item.reactions.map((r) => r.emoji).join(''))

const names = chat.reactions.names
/** What the pill says to VoiceOver: each emoji and whose it is. */
const pillLabel = computed(() =>
  chat.reactions.pill(
    props.item.reactions
      .map((r) =>
        r.count > 1
          ? chat.reactions.byBoth(names[r.emoji])
          : r.mine
            ? chat.reactions.byYou(names[r.emoji])
            : chat.reactions.byHer(names[r.emoji]),
      )
      .join(', '),
  ),
)

onBeforeUnmount(() => {
  clearTimeout(slowTimer)
  clearTimeout(pressTimer)
  clearTimeout(copiedTimer)
  clearTimeout(openTimer)
})

const entrance = computed(() => (props.fresh ? (props.item.mine ? 'chat-arrive-own' : 'chat-arrive') : ''))
</script>

<template>
  <!-- A system line: centred, quiet, no bubble. -->
  <p
    v-if="item.kind === 'system'"
    class="px-lg py-xs text-center text-caption text-ink-faint"
    :class="entrance"
    data-testid="chat.system"
  >
    {{ systemText(item.body) }}
  </p>

  <div
    v-else
    class="flex flex-col"
    :class="[item.mine ? 'items-end' : 'items-start', entrance]"
    data-testid="chat.message"
    :data-mine="item.mine || undefined"
    :data-delivery="item.delivery"
    :data-kind="item.kind"
    :data-key="item.key"
    :data-departed="departed || undefined"
  >
    <p v-if="departed && signed" class="px-xs pb-xs text-caption text-ink-faint" data-testid="chat.departedName">
      {{ DELETED_MEMBER_NAME }}
    </p>
    <div
      ref="holder"
      class="holder relative max-w-[78%] transition-opacity duration-(--duration-quick)"
      :class="[
        item.kind === 'phone_share' || isVoice ? 'w-[78%]' : '',
        item.delivery === 'sending' ? 'opacity-70' : '',
        failed ? 'cursor-pointer' : '',
        item.reactions.length ? 'mb-ms' : '',
      ]"
      :data-reacting="reacting || undefined"
      @click="onHolderClick"
      @mousedown="onMouseDown"
      @pointerdown="pressStart"
      @pointerup="pressEnd"
      @pointercancel="pressEnd"
      @pointerleave="pressEnd"
      @contextmenu.prevent="onContextMenu"
    >
      <!-- The reaction bar, over the bubble (under it when the bubble is near the top). -->
      <Transition name="chat-react">
        <ChatReactionBar
          v-if="reacting"
          class="absolute z-10"
          :class="[
            placement === 'above' ? 'bottom-full mb-xs origin-bottom' : 'top-full mt-xs origin-top',
            item.mine ? 'right-0' : 'left-0',
          ]"
          :current="item.myReaction"
          :focus-on-open="openedBy === 'button'"
          :copyable="item.kind === 'text'"
          @pick="pick"
          @copy="copyText"
          @close="emit('reactClose')"
          @click.stop
          @pointerdown.stop
        />
      </Transition>
      <ChatPhoneCard v-if="item.kind === 'phone_share'" :number="item.body" :mine="item.mine" />
      <!-- A picture: gone with its sender, or the image (tap: full screen). -->
      <p
        v-else-if="item.kind === 'media' && item.media?.removed"
        class="rounded-lg bg-fill px-md py-sm text-caption text-ink-faint italic"
        :class="tail"
        data-testid="chat.mediaRemoved"
      >
        {{ item.media.kind === 'voice' ? chat.voice.bubble.removed : item.media.kind === 'gif' ? chat.media.gifRemoved : chat.media.photoRemoved }}
      </p>
      <!-- A voice message: play, waveform, time (tap: plays; a second tap within the window likes). -->
      <ChatVoiceBubble
        v-else-if="isVoice"
        ref="voiceBubble"
        :item="item"
        :tail="tail"
        @press="tapVoice"
      />
      <button
        v-else-if="item.kind === 'media' && item.media"
        type="button"
        class="relative block overflow-hidden rounded-lg bg-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        :class="[tail, item.mine ? '' : 'media-hers shadow-raised']"
        :style="mediaStyle"
        :aria-label="`${mediaLabel}. ${chat.media.open}`"
        data-testid="chat.media"
        :data-media-kind="item.media.kind"
        :data-loaded="(!!item.media.url && !broken) || undefined"
        @click.stop="tapMedia"
      >
        <img
          v-if="item.media.url && !broken"
          :src="item.media.url"
          :alt="mediaLabel"
          class="size-full object-cover"
          draggable="false"
          data-testid="chat.mediaImage"
          @error="broken = true"
        />
        <span v-else-if="broken" class="flex size-full items-center justify-center px-sm text-center text-caption text-ink-faint">
          {{ chat.media.unavailable }}
        </span>
        <span v-else class="sr-only" role="status">{{ chat.media.loading }}</span>
      </button>
      <p
        v-else
        class="rounded-lg px-inset py-sm text-body break-words whitespace-pre-wrap"
        :class="[tail, item.mine ? 'bg-ink text-on-ink' : 'edge bg-surface-raised text-ink shadow-raised']"
        data-testid="chat.bubble"
      >
        {{ item.body }}
      </p>

      <!-- A double tap: a heart pops over the bubble and is gone. -->
      <span
        v-if="pop"
        :key="pop"
        class="heart-pop pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-large-title"
        aria-hidden="true"
        data-testid="chat.heartPop"
        @animationend="pop = 0"
      >
        ❤️
      </span>

      <!-- Who reacted with what, on the bubble's inner lower corner. A tap opens the bar. -->
      <Transition name="chat-pill">
        <button
          v-if="item.reactions.length && reactable"
          type="button"
          class="pill edge absolute bottom-0 flex items-center gap-xxs rounded-pill bg-surface-raised px-xs shadow-raised"
          :class="item.mine ? 'left-sm' : 'right-sm'"
          :aria-label="pillLabel"
          data-testid="chat.reactions"
          :data-emoji="pillEmoji"
          @click.stop="openFromPill"
          @pointerdown.stop
        >
          <span v-for="r in item.reactions" :key="r.emoji" class="flex items-center" aria-hidden="true">
            <span class="pill-emoji">{{ r.emoji }}</span>
            <span v-if="r.count > 1" class="figures pl-xxs text-meta text-ink-muted">{{ r.count }}</span>
          </span>
        </button>
        <span
          v-else-if="item.reactions.length"
          role="img"
          class="pill edge absolute bottom-0 flex items-center gap-xxs rounded-pill bg-surface-raised px-xs shadow-raised"
          :class="item.mine ? 'left-sm' : 'right-sm'"
          :aria-label="pillLabel"
          data-testid="chat.reactions"
          :data-emoji="pillEmoji"
        >
          <span v-for="r in item.reactions" :key="r.emoji" class="flex items-center" aria-hidden="true">
            <span class="pill-emoji">{{ r.emoji }}</span>
            <span v-if="r.count > 1" class="figures pl-xxs text-meta text-ink-muted">{{ r.count }}</span>
          </span>
        </span>
      </Transition>

      <!-- „Reagieren“ without a long press: out of sight until it has the focus, then a
           small raised pill under the bubble (over what is there, so nothing moves). -->
      <button
        v-if="reactable"
        ref="reactButton"
        type="button"
        class="react-button sr-only"
        :class="item.mine ? 'right-0' : 'left-0'"
        data-testid="chat.react"
        :aria-expanded="reacting"
        @click.stop="openBar('button')"
        @pointerdown.stop
      >
        {{ chat.reactions.open }}
      </button>
    </div>

    <p v-if="copied" class="px-xs pt-xs text-caption text-ink-faint" role="status" data-testid="chat.copied">
      {{ chat.reactions.copied }}
    </p>

    <time
      :datetime="item.createdAt"
      class="px-xs pt-xs text-caption text-ink-faint tabular-nums"
      :class="showTime ? '' : 'sr-only'"
      data-testid="chat.time"
    >
      {{ time }}
    </time>
    <!-- The bubble takes the tap too; this is the named button (and the only one under a card). -->
    <button
      v-if="failed"
      type="button"
      class="min-h-(--size-touch) max-w-[78%] px-xs text-right text-caption text-error focus-visible:outline-2 focus-visible:outline-accent"
      data-testid="chat.retry"
      @click="emit('retry', item.key)"
    >
      <span role="status" data-testid="chat.failed">{{ failedText }}</span>
    </button>
    <p v-else-if="item.delivery === 'sending' && slow" class="px-xs pt-xs text-caption text-ink-faint" data-testid="chat.sending">
      {{ chat.sending }}
    </p>
    <p v-else-if="read" class="px-xs pt-xs text-caption text-ink-faint" data-testid="chat.read">
      {{ chat.read }}
    </p>
  </div>
</template>

<style scoped>
/* A long press opens the reaction bar on a phone: no text selection, no callout
   in its way (the bar has „Kopieren“). A mouse still selects. */
.holder {
  touch-action: manipulation;
}
@media (pointer: coarse) {
  .holder {
    -webkit-touch-callout: none;
    user-select: none;
  }
}
/* Hers: the card's hairline over the picture too (an inset shadow on the button itself
   would sit under the image). */
.media-hers::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  box-shadow: inset 0 0 0 var(--stroke-hairline) var(--color-hairline-strong);
  pointer-events: none;
}
/* docs/MOTION.md, "Reactions": the double tap's heart grows from 0.6 to full size and
   fades in, rests, then fades away a little larger, all over `gentle`. Reduce Motion
   (every animation 1 ms): it is not seen. */
@keyframes heart-pop {
  0% {
    opacity: 0;
    scale: 0.6;
  }
  35%,
  65% {
    opacity: 1;
    scale: 1;
  }
  100% {
    opacity: 0;
    scale: 1.15;
  }
}
.heart-pop {
  animation: heart-pop var(--duration-gentle) var(--ease-standard) both;
}
.pill {
  height: var(--size-reaction);
  translate: 0 60%;
  font-size: var(--text-caption);
  line-height: 1;
}
.pill-emoji {
  font-size: var(--text-subhead);
}
.react-button:focus-visible {
  position: absolute;
  top: 100%;
  z-index: 10;
  width: auto;
  height: auto;
  margin: var(--spacing-xs) 0 0;
  padding: var(--spacing-xxs) var(--spacing-sm);
  overflow: visible;
  clip: auto;
  white-space: nowrap;
  border-radius: var(--radius-pill);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-raised);
  font-size: var(--text-caption);
  color: var(--color-ink-muted);
  outline: var(--stroke-focus) solid var(--color-accent);
}

/* docs/MOTION.md, "Reactions": the bar rises a little and grows out of its side
   over `standard`, leaves over `exit`; a pill grows in over `standard` and
   shrinks away over `exit`. With Reduce Motion they are simply there. */
.chat-react-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    scale var(--duration-standard) var(--ease-standard),
    translate var(--duration-standard) var(--ease-standard);
}
.chat-react-leave-active {
  transition:
    opacity var(--duration-exit) var(--ease-exit),
    scale var(--duration-exit) var(--ease-exit);
}
.chat-react-enter-from,
.chat-react-leave-to {
  opacity: 0;
  scale: 0.92;
}
.chat-react-enter-from.origin-bottom {
  translate: 0 var(--spacing-xs);
}
.chat-react-enter-from.origin-top {
  translate: 0 calc(-1 * var(--spacing-xs));
}
.chat-pill-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    scale var(--duration-standard) var(--ease-standard);
}
.chat-pill-leave-active {
  transition:
    opacity var(--duration-exit) var(--ease-exit),
    scale var(--duration-exit) var(--ease-exit);
}
.chat-pill-enter-from,
.chat-pill-leave-to {
  opacity: 0;
  scale: 0.6;
}
</style>

<style>
/* docs/MOTION.md, "A message arrives": a new message rises `sm` and fades in over
   `standard` on the `standard` curve; mine also grow from 0.96, out of the corner
   they come from. With Reduce Motion it is simply there. */
@keyframes chat-arrive {
  from {
    opacity: 0;
    transform: translateY(var(--spacing-sm));
  }
}
@keyframes chat-arrive-own {
  from {
    opacity: 0;
    transform: translateY(var(--spacing-sm)) scale(0.96);
  }
}
.chat-arrive {
  animation: chat-arrive var(--duration-standard) var(--ease-standard) both;
}
.chat-arrive-own {
  transform-origin: bottom right;
  animation: chat-arrive-own var(--duration-standard) var(--ease-standard) both;
}
</style>
