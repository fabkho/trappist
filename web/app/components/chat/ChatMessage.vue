<script setup lang="ts">
import { DELETED_MEMBER_NAME, isFromDeletedMember, systemText } from '~/data/chat'
import { chat } from '~/copy/chat'
import type { ChatItem } from '~/stores/chat'
import { clockTime } from './timeline'

// One message of the thread (docs/DESIGN.md §6 "Chat bubble", docs/MOTION.md
// "Arrive"). Hers: `surfaceLow` / `ink` on the left; mine: `accent` /
// `onAccent` on the right; both 78 % wide at most, radius `bubble` with a
// 4 pt tail corner on the speaker's side. A system line sits centred and quiet,
// a shared number is the phone card. The time shows on a long press only.
//
// Mine on its way is a touch lighter; held up long enough, "Wird gesendet …"
// shows under it. Mine that did not go out sends again on a tap: the bubble,
// or the reason under it, which is the named button. "Gelesen" goes under my
// last message once she has read it (the thread decides which).
//
// A line of a member who deleted her account (`senderId` null, not a system
// line, #21) stands on her side as before; the first of a run is signed
// "Gelöschtes Mitglied" above the bubble (`signed`, the thread decides).
const props = defineProps<{ item: ChatItem; read: boolean; fresh: boolean; signed?: boolean }>()
const emit = defineEmits<{ retry: [key: string]; open: [item: ChatItem] }>()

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
const broken = ref(false)
watch(() => props.item.media?.url, () => (broken.value = false))

function tapMedia() {
  if (failed.value) return emit('retry', props.item.key)
  if (props.item.media?.url && !broken.value) emit('open', props.item)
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

// Long press: the time under the bubble, until the next long press.
const showTime = ref(false)
let pressTimer: ReturnType<typeof setTimeout> | undefined
function pressStart(event: PointerEvent) {
  if (event.button > 0) return
  clearTimeout(pressTimer)
  pressTimer = setTimeout(() => (showTime.value = !showTime.value), 450)
}
function pressEnd() {
  clearTimeout(pressTimer)
}

onBeforeUnmount(() => {
  clearTimeout(slowTimer)
  clearTimeout(pressTimer)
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
      class="max-w-[78%] transition-opacity duration-(--duration-quick)"
      :class="[item.kind === 'phone_share' ? 'w-[78%]' : '', item.delivery === 'sending' ? 'opacity-70' : '', failed ? 'cursor-pointer' : '']"
      @click="failed && item.kind === 'text' && emit('retry', item.key)"
      @pointerdown="pressStart"
      @pointerup="pressEnd"
      @pointercancel="pressEnd"
      @pointerleave="pressEnd"
      @contextmenu.prevent
    >
      <ChatPhoneCard v-if="item.kind === 'phone_share'" :number="item.body" :mine="item.mine" />
      <!-- A picture: gone with its sender, or the image (tap: full screen). -->
      <p
        v-else-if="item.kind === 'media' && item.media?.removed"
        class="rounded-bubble border-(length:--stroke-hairline) border-outline/60 px-md py-sm text-caption text-ink-faint italic"
        data-testid="chat.mediaRemoved"
      >
        {{ item.media.kind === 'gif' ? chat.media.gifRemoved : chat.media.photoRemoved }}
      </p>
      <button
        v-else-if="item.kind === 'media' && item.media"
        type="button"
        class="relative block overflow-hidden rounded-bubble bg-surface-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        :class="item.mine ? 'rounded-br-(--spacing-xs)' : 'rounded-bl-(--spacing-xs)'"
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
        class="rounded-bubble px-md py-sm text-body break-words whitespace-pre-wrap"
        :class="
          item.mine
            ? 'rounded-br-(--spacing-xs) bg-accent text-on-accent'
            : 'rounded-bl-(--spacing-xs) bg-surface-low text-ink'
        "
        data-testid="chat.bubble"
      >
        {{ item.body }}
      </p>
    </div>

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

<style>
/* docs/MOTION.md, "Arrive": a new message rises 8 px and fades in over
   `standard`, ease-out; mine also scale in from 0.96, from the corner they
   grow out of. Reduce Motion keeps the fade and drops the movement. */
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
@keyframes chat-fade-in {
  from {
    opacity: 0;
  }
}
.chat-arrive {
  animation: chat-arrive var(--duration-standard) cubic-bezier(0.33, 1, 0.68, 1) both;
}
.chat-arrive-own {
  transform-origin: bottom right;
  animation: chat-arrive-own var(--duration-standard) cubic-bezier(0.33, 1, 0.68, 1) both;
}
@media (prefers-reduced-motion: reduce) {
  .chat-arrive,
  .chat-arrive-own {
    animation: chat-fade-in var(--duration-standard) ease-out both;
  }
}
</style>
