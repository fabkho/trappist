<script setup lang="ts">
import { REACTIONS, type ReactionEmoji } from '~/data/reactions'
import { chat } from '~/copy/chat'

// The reaction bar (test round 2; the chat's and the Feed's, `testid` names the screen): a small glass capsule over the bubble it
// belongs to, as iMessage and WhatsApp float theirs — not a sheet. Six emoji,
// hers lit; a tap picks one (the same again takes it back) and closes the bar.
// A text message also offers „Kopieren“ here, since the long press that opens
// the bar is the press that used to select the text. A message of the chat that
// may be answered also offers „Antworten“ (Bookretreats' r10; the swipe right on
// the bubble is the fast way, this is the one without a gesture and the one a
// screen reader and a keyboard reach).
//
// A toolbar for assistive tech: opened by a button (VoiceOver, a keyboard) it
// takes the focus (on hers, or the first), the arrow keys move along it, Escape closes it and the focus
// goes back to the message (ChatMessage). It rises a little and fades in over
// `standard`, leaves over `exit` (the Transition is the message's); with
// Reduce Motion it is simply there.
const props = withDefaults(
  defineProps<{
    current: ReactionEmoji | null
    copyable?: boolean
    /** May this message be answered (a stored message of the chat); the Feed passes nothing. */
    replyable?: boolean
    focusOnOpen?: boolean
    testid?: string
  }>(),
  { copyable: false, replyable: false, focusOnOpen: false, testid: 'chat' },
)
const emit = defineEmits<{ pick: [emoji: ReactionEmoji]; copy: []; reply: []; close: [] }>()

const bar = ref<HTMLElement | null>(null)
const buttons = () => [...(bar.value?.querySelectorAll<HTMLButtonElement>('button') ?? [])]

onMounted(() => {
  if (!props.focusOnOpen) return
  const list = buttons()
  const start = props.current ? list[REACTIONS.indexOf(props.current)] : list[0]
  start?.focus({ preventScroll: true })
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
  event.preventDefault()
  const list = buttons()
  const at = list.indexOf(document.activeElement as HTMLButtonElement)
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? list.length - 1
        : (at + (event.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length
  list[next]?.focus()
}

const names = chat.reactions.names
</script>

<template>
  <div
    ref="bar"
    role="toolbar"
    :aria-label="chat.reactions.bar"
    class="bar glass edge flex items-center rounded-pill p-xxs shadow-float"
    :data-testid="`${testid}.reactionBar`"
    @keydown="onKeydown"
  >
    <button
      v-for="emoji in REACTIONS"
      :key="emoji"
      type="button"
      class="emoji flex size-(--size-button-md) items-center justify-center rounded-pill"
      :class="current === emoji && 'on bg-accent-soft'"
      :aria-label="current === emoji ? chat.reactions.takeBack(names[emoji]) : chat.reactions.pick(names[emoji])"
      :aria-pressed="current === emoji"
      :data-testid="`${testid}.reactionPick`"
      :data-emoji="emoji"
      @click="emit('pick', emoji)"
    >
      <span aria-hidden="true">{{ emoji }}</span>
    </button>
    <template v-if="replyable || copyable">
      <span class="mx-xxs h-md w-(--stroke-hairline) bg-hairline-strong" aria-hidden="true" />
      <button
        v-if="replyable"
        type="button"
        class="emoji flex size-(--size-button-md) items-center justify-center rounded-pill text-ink-muted"
        :aria-label="chat.reply.bar"
        :data-testid="`${testid}.reactionReply`"
        @click="emit('reply')"
      >
        <UiIcon name="reply" :size="18" />
      </button>
    </template>
    <template v-if="copyable">
      <button
        type="button"
        class="emoji flex size-(--size-button-md) items-center justify-center rounded-pill text-ink-muted"
        :aria-label="chat.reactions.copy"
        :data-testid="`${testid}.reactionCopy`"
        @click="emit('copy')"
      >
        <UiIcon name="copy" :size="18" />
      </button>
    </template>
  </div>
</template>

<style scoped>
.bar {
  background-color: var(--color-glass);
}
.emoji {
  font-size: var(--text-title);
  line-height: 1;
  transition:
    background-color var(--duration-quick) var(--ease-standard),
    transform var(--duration-instant) var(--ease-standard);
}
.emoji:active {
  transform: scale(0.9);
}
.emoji:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: calc(-1 * var(--stroke-focus));
}
@media (hover: hover) {
  .emoji:not(.on):hover {
    background-color: var(--color-fill);
  }
}
</style>
