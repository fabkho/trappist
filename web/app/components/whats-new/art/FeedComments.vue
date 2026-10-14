<script setup lang="ts">
import { feed } from '~/copy/feed'
import { settings } from '~/copy/settings'

// The drawing for `art: feed-comments` (the Feed's comments, F2): a post as the raised card it is
// (`surface-raised`, a faint hairline, `rounded-lg`, the author's name in the serif italic), and under
// it a comment with „Antworten“ and a reply one level in — the smaller face, the indent, the leading
// „@Mira“ in the accent. The post card and the comment's shapes are the app's own
// (`components/feed/FeedPostCard.vue`, `FeedCommentItem.vue`); what is drawn at `caption` size here,
// so one note item stays the height of a glance.
//
// A drawing, not the screen: invented members, invented words (copy/settings.ts → `whatsNew.demo`), no
// post, no store, nothing fetched. Where the app has the words, the drawing uses them — „Antworten“ is
// the Feed's own (`copy/feed.ts`).
const copy = settings.whatsNew.demo.feedComments
</script>

<template>
  <div class="flex flex-col gap-sm">
    <div class="rounded-lg bg-surface-raised p-sm edge-faint shadow-raised">
      <div class="flex items-center gap-sm">
        <UiAvatar initials="MW" size="sm" />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate font-serif text-caption text-ink italic">{{ copy.author }}</span>
          <span class="figures text-meta text-ink-faint">{{ copy.time }} · Alle</span>
        </span>
        <UiIcon name="more" :size="16" class="text-ink-faint" />
      </div>
      <p class="mt-sm font-serif text-caption text-ink">{{ copy.post }}</p>
    </div>

    <ul class="flex flex-col">
      <li class="flex items-start gap-sm py-xs">
        <UiAvatar initials="MW" size="sm" />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="flex items-baseline gap-xs text-caption">
            <span class="truncate font-medium text-ink">{{ copy.author }}</span>
            <span class="figures shrink-0 text-meta whitespace-nowrap text-ink-faint">{{ copy.time }}</span>
          </span>
          <span class="text-caption text-ink">{{ copy.comment }}</span>
          <span class="mt-xs text-footnote font-medium text-ink-faint">{{ feed.comments.reply }}</span>
        </span>
      </li>
      <!-- The reply: one level in, the smaller face, „@Name“ in the accent. -->
      <li class="ml-xl flex items-start gap-sm py-xs">
        <UiAvatar initials="JK" size="xs" />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="flex items-baseline gap-xs text-caption">
            <span class="truncate font-medium text-ink">{{ copy.replyName }}</span>
            <span class="figures shrink-0 text-meta whitespace-nowrap text-ink-faint">{{ copy.time }}</span>
          </span>
          <span class="text-caption text-ink"><span class="text-accent-ink">{{ copy.mention }}</span> {{ copy.reply }}</span>
        </span>
      </li>
    </ul>
  </div>
</template>
