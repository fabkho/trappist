<script setup lang="ts">
import { chat } from '~/copy/chat'
import { settings } from '~/copy/settings'

// The drawing for `art: chat-reply` (r10-chat-reply, PR #232; the note item says „Antworte auf eine
// Nachricht“). Three things, in the order they happen, in one panel:
//
//   1. her bubble is pulled to the right and the reply arrow at the row's left comes with the finger
//      and lights in the accent (the numbers are the base's `utils/chat/reply.ts`: 60 px arms the answer),
//   2. the quote stands over the field — who wrote it, its first words, the ✕ that takes it back,
//   3. the answer that was sent carries the quote inside it; a tap on it jumps back to the message it
//      answers, which is why the quote lights up in the accent once per turn of the loop.
//
// It is a drawing, not the screen: the app's own shapes and tokens at `caption`/`footnote` size, an
// invented member and invented words (copy/settings.ts → `whatsNew.demo`), no stored message, no store.
// The `reply` arrow is drawn here because the icon lands with the chat's reply (added to `UiIcon` in
// `fabkho/r10-chat-reply`); a productionised version takes that icon instead.
const copy = settings.whatsNew.demo.chatReply
</script>

<template>
  <div class="flex flex-col gap-md">
    <!-- 1. Her bubble, on its way right. -->
    <div class="relative flex min-h-(--size-touch) items-center">
      <span class="arrow absolute left-0 flex size-(--size-button-sm) items-center justify-center" aria-hidden="true">
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-linecap="round"
          stroke-linejoin="round"
          :style="{ strokeWidth: 'var(--stroke-icon)' }"
        >
          <path d="M9.6 5.9 4.4 11.1l5.2 5.2" />
          <path d="M4.4 11.1h8.2a6.1 6.1 0 0 1 6.1 6.1v1.1" />
        </svg>
      </span>
      <p class="bubble max-w-3/4 rounded-lg rounded-bl-tail bg-surface-raised p-sm text-caption text-ink edge-faint shadow-raised">
        {{ copy.hers }}
      </p>
    </div>

    <!-- 2. The quote over the composer. -->
    <div class="flex flex-col gap-xs">
      <div class="flex items-center gap-sm rounded-sm bg-fill px-sm py-xs">
        <span class="w-(--stroke-focus) shrink-0 self-stretch rounded-pill bg-accent" aria-hidden="true" />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate text-footnote font-medium text-ink">{{ copy.other }}</span>
          <span class="truncate text-footnote text-ink-muted">{{ copy.hers }}</span>
        </span>
        <UiIcon name="close" :size="14" class="text-ink-faint" />
      </div>
      <div class="flex h-(--size-button-md) items-center rounded-pill px-md glass edge-faint">
        <span class="text-caption text-ink-faint">{{ chat.composer.placeholder }}</span>
      </div>
    </div>

    <!-- 3. The answer, with the quote it carries. -->
    <div class="flex justify-end">
      <div class="w-3/4 rounded-lg rounded-br-tail bg-ink p-sm text-caption text-on-ink">
        <span class="jump mb-sm flex items-center gap-sm rounded-sm bg-on-ink/10 px-sm py-xs">
          <span class="w-(--stroke-focus) shrink-0 self-stretch rounded-pill bg-accent" aria-hidden="true" />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate text-footnote font-medium">{{ copy.other }}</span>
            <span class="truncate text-footnote opacity-70">{{ copy.hers }}</span>
          </span>
        </span>
        {{ copy.answer }}
      </div>
    </div>
  </div>
</template>

<style scoped>
/* One turn of the loop is one turn of the gesture: the finger comes, the arrow lights, the answer's
   quote flashes. The loop runs on the app's own loop tokens (`wave`) and stops dead under Reduce
   Motion (ui.css), where the still below shows the same three things at once. */
.bubble {
  animation: whats-new-swipe var(--duration-wave) var(--ease-wave) infinite;
}
.arrow {
  color: var(--color-ink-faint);
  opacity: 0;
  animation: whats-new-arrow var(--duration-wave) var(--ease-wave) infinite;
}
.jump {
  outline: var(--stroke-focus) solid transparent;
  outline-offset: var(--spacing-xxs);
  animation: whats-new-jump var(--duration-wave) var(--ease-wave) infinite;
}

@keyframes whats-new-swipe {
  0%,
  8% {
    translate: 0 0;
  }
  34%,
  56% {
    translate: var(--spacing-xl) 0;
  }
  82%,
  100% {
    translate: 0 0;
  }
}

@keyframes whats-new-arrow {
  0%,
  10% {
    opacity: 0;
    color: var(--color-ink-faint);
  }
  30%,
  58% {
    opacity: 1;
    color: var(--color-accent);
  }
  74%,
  100% {
    opacity: 0;
    color: var(--color-ink-faint);
  }
}

@keyframes whats-new-jump {
  0%,
  70% {
    outline-color: transparent;
    outline-offset: var(--spacing-xxs);
  }
  80% {
    outline-color: var(--color-accent);
    outline-offset: var(--spacing-xxs);
  }
  100% {
    outline-color: transparent;
    outline-offset: var(--spacing-sm);
  }
}

/* Reduce Motion: nothing travels, so the still is the whole story — the bubble is where the finger left
   it, the arrow is lit (it would answer), and the quote it jumps from is marked. */
@media (prefers-reduced-motion: reduce) {
  .bubble {
    translate: var(--spacing-xl) 0;
  }
  .arrow {
    color: var(--color-accent);
    opacity: 1;
  }
  .jump {
    outline-color: var(--color-accent);
  }
}
</style>
