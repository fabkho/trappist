<script setup lang="ts">
import { inbox } from '~/copy/inbox'
import { settings } from '~/copy/settings'

// The drawing for `art: chat-order` (the chat list by its latest message; the note item says „Deine Chats stehen
// jetzt in einer Liste …“). Three rows as the Friends tab draws its conversations (`pages/friends/index.vue`: the
// face, the name, the last line, the time at the end, the accent dot for what is unread), and in the turn of the
// loop what the list does when a message comes: the chat at the bottom gets one — its last line turns into
// the new one in semibold ink, the time says „jetzt“, the dot comes — and it moves to the top while the other
// two make room for it. The move is the list's own (`UiListMotion`: FLIP over `standard`); here each row travels
// by whole rows, which is the same thing seen from outside.
//
// A drawing, not the screen: invented members and lines (copy/settings.ts → `whatsNew.demo`), no store, no
// conversation, nothing to tap (the panel is `inert`). The heading is the Friends tab's own (`copy/inbox.ts`).
const copy = settings.whatsNew.demo.chatOrder
</script>

<template>
  <div class="flex flex-col" inert>
    <h3 class="eyebrow flex min-h-(--size-touch) items-center">{{ inbox.conversations.heading }}</h3>
    <ul class="flex flex-col">
      <li
        v-for="(chat, index) in copy.chats"
        :key="chat.name"
        class="row flex items-center gap-ms py-ms"
        :class="index === copy.chats.length - 1 ? 'comes' : 'makes-room'"
      >
        <UiAvatar :initials="chat.initials" size="lg" />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate text-body font-medium text-ink">{{ chat.name }}</span>
          <span class="grid min-w-0 text-caption">
            <span class="col-start-1 row-start-1 truncate text-ink-faint" :class="chat.fresh && 'old'">{{ chat.preview }}</span>
            <span v-if="chat.fresh" class="new col-start-1 row-start-1 truncate font-medium text-ink">{{ chat.fresh }}</span>
          </span>
        </span>
        <!-- The time at the row's end; the dot sits at its right edge and, once it is there, the time steps left of it. -->
        <span class="relative flex shrink-0 items-center self-start pt-xs">
          <span class="grid figures text-meta text-ink-faint">
            <span class="col-start-1 row-start-1 text-right" :class="chat.fresh && 'old'">{{ chat.time }}</span>
            <span v-if="chat.fresh" class="new col-start-1 row-start-1 pr-md text-right">{{ chat.freshTime }}</span>
          </span>
          <span v-if="chat.fresh" class="unread new absolute right-0" />
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
/* Unread: the accent as a small dot at the end of the row (the Friends tab's own). */
.unread {
  width: var(--spacing-sm);
  height: var(--spacing-sm);
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
}

/* One turn of the loop is one message: the list rests, the message comes in at the bottom, that chat
   moves to the top while the other two step down, it holds, and it goes back for the next turn. Three turns of
   the app's own loop token (`wave`); the move is on `standard`'s curve, as the list's own. It stops dead
   under Reduce Motion (ui.css), where the still below is the list after the message: the new order, the
   new line, the dot. A row is a row high, so `100%` is the step. */
.comes {
  animation: whats-new-chats-comes calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}
.makes-room {
  animation: whats-new-chats-room calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}
.old {
  animation: whats-new-chats-old calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}
.new {
  opacity: 0;
  animation: whats-new-chats-new calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}

@keyframes whats-new-chats-comes {
  0%,
  36% {
    translate: 0 0;
  }
  46%,
  92% {
    translate: 0 -200%;
  }
  100% {
    translate: 0 0;
  }
}
@keyframes whats-new-chats-room {
  0%,
  36% {
    translate: 0 0;
  }
  46%,
  92% {
    translate: 0 100%;
  }
  100% {
    translate: 0 0;
  }
}
/* The line before the message, then the line the message made. */
@keyframes whats-new-chats-old {
  0%,
  28% {
    opacity: 1;
  }
  34%,
  92% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}
@keyframes whats-new-chats-new {
  0%,
  28% {
    opacity: 0;
  }
  34%,
  92% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

/* Reduce Motion: nothing travels, so the still is the list after the message — the new chat on top,
   its new line and its dot, the other two one place down. */
@media (prefers-reduced-motion: reduce) {
  .comes {
    translate: 0 -200%;
  }
  .makes-room {
    translate: 0 100%;
  }
  .old {
    opacity: 0;
  }
  .new {
    opacity: 1;
  }
}
</style>
