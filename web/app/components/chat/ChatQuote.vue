<script setup lang="ts">
import { chat } from '~/copy/chat'
import type { ItemQuote } from '~/stores/chat'

// The message a bubble answers (owner's round r10, as in WhatsApp): a stripe in
// the accent, who wrote it ("Du" for her own) and what it said, on one or two
// lines, on top of the bubble it belongs to. The words come one-lined from
// `components/chat/reply.ts` (`quotePreview`), so the block never grows with
// what was written.
//
// A tap jumps to the original and lights it up for a moment (the chat's page
// does that: `ChatMessage`'s `quoteTap`, which also decides that a click ending
// a long press or a swipe is not a tap on the quote). A quote whose message is
// gone — an answer that survived the message it answered — has nowhere to go and
// says so instead of being a button.
const props = withDefaults(defineProps<{ quote: ItemQuote; mine?: boolean }>(), { mine: false })
const emit = defineEmits<{ tap: [id: string, event: Event] }>()

/** The tint: on her ink bubble a lift, on the paper card a quiet fill. */
const ground = computed(() => (props.mine ? 'bg-on-ink/10' : 'bg-fill'))
</script>

<template>
  <button
    v-if="quote.id"
    type="button"
    class="quote flex w-full min-w-0 items-stretch gap-sm rounded-sm px-sm py-xs text-left"
    :class="ground"
    :aria-label="chat.reply.show(quote.name, quote.preview)"
    data-testid="chat.quote"
    @click.stop="emit('tap', quote.id, $event)"
  >
    <span class="w-(--stroke-focus) shrink-0 rounded-pill bg-accent" aria-hidden="true" />
    <span class="flex min-w-0 flex-col">
      <span class="truncate text-caption font-medium" :class="mine ? 'text-on-ink' : 'text-ink'" data-testid="chat.quoteName">
        {{ quote.name }}
      </span>
      <span class="line-clamp-2 text-caption" :class="mine ? 'text-on-ink opacity-70' : 'text-ink-muted'" data-testid="chat.quotePreview">
        {{ quote.preview }}
      </span>
    </span>
  </button>
  <span
    v-else
    class="quote flex w-full min-w-0 items-center gap-sm rounded-sm px-sm py-xs"
    :class="ground"
    data-testid="chat.quote"
    data-deleted="true"
  >
    <span class="w-(--stroke-focus) shrink-0 self-stretch rounded-pill bg-accent" aria-hidden="true" />
    <span class="text-caption italic" :class="mine ? 'text-on-ink opacity-70' : 'text-ink-muted'" data-testid="chat.quotePreview">
      {{ chat.reply.deleted }}
    </span>
  </span>
</template>

<style scoped>
/* The name and the preview are two lines of `caption`: the block keeps the height of both,
   whatever they hold, so a short quote does not make its bubble shorter than the next one. Its
   corners are the bubble's own smaller step, so it reads as one block. */
.quote {
  min-height: calc(var(--text-caption--line-height) * 2);
}
.quote:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: calc(-1 * var(--stroke-focus));
}
</style>
