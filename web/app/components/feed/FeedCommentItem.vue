<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import type { FeedComment } from '~/data/feed'
import { postTime } from './time'

// One comment, or a reply under one (docs/plans/feed.md, wave F2; mock d1): her face, her name over the time in mono
// („bearbeitet“ beside it), the text in the app's sans, „Antworten“ under it and the „⋯“ at the end. A reply sits one
// level in with a smaller face (`reply`); a reply to a reply starts with „@Name“, which is set in the accent. A tombstone
// reads „Kommentar gelöscht“ with a neutral face and no menu, so the replies under it keep their place. One the Orga
// hid shows its author her text with the note, everybody else only the line „Von der Orga ausgeblendet“. A GIF (wave F3)
// stands under the words, or alone.
const props = withDefaults(defineProps<{ comment: FeedComment; reply?: boolean }>(), { reply: false })
const emit = defineEmits<{ member: []; reply: []; menu: [] }>()

const time = computed(() => postTime(props.comment.createdAt))

/** „@Anna Wie schön!“ → the mention and the rest, so the mention can be set in the accent. */
const parts = computed(() => {
  const m = /^(@\S+)([\s\S]*)$/.exec(props.comment.body)
  return m ? { mention: m[1]!, rest: m[2]! } : { mention: null, rest: props.comment.body }
})
/** Others see the line, not the text, of one the Orga hid. */
const hiddenForOthers = computed(() => props.comment.hidden && !props.comment.mine)
</script>

<template>
  <li
    class="cm flex items-start gap-ms py-sm"
    :class="reply ? 'ml-xl' : ''"
    data-testid="feed.comment"
    :data-comment-id="comment.id"
    :data-reply="reply || undefined"
    :data-deleted="comment.deleted || undefined"
    :data-hidden="comment.hidden || undefined"
  >
    <button
      v-if="!comment.deleted && comment.authorId"
      type="button"
      class="shrink-0 rounded-pill"
      :aria-label="copy.comments.face(comment.authorName)"
      data-testid="feed.commentFace"
      @click="emit('member')"
    >
      <MemberAvatar :member-id="comment.authorId" :name="comment.authorName" :photo="comment.avatarUrl" :size="reply ? 'xs' : 'sm'" />
    </button>
    <MemberAvatar v-else :member-id="null" :size="reply ? 'xs' : 'sm'" />

    <div class="flex min-w-0 flex-1 flex-col" :class="comment.hidden && comment.mine ? 'opacity-70' : ''">
      <p v-if="comment.deleted" class="text-body text-ink-faint italic" data-testid="feed.commentDeleted">{{ copy.comments.deleted }}</p>
      <template v-else>
        <div class="flex items-baseline gap-xs text-caption">
          <span class="truncate font-medium text-ink" data-testid="feed.commentAuthor">{{ comment.authorName }}</span>
          <span class="figures shrink-0 text-meta whitespace-nowrap text-ink-faint">{{ time }}</span>
          <span v-if="comment.editedAt" class="figures shrink-0 text-meta whitespace-nowrap text-ink-faint" data-testid="feed.commentEdited">
            · {{ copy.comments.edited }}
          </span>
        </div>
        <p v-if="hiddenForOthers" class="text-body text-ink-faint italic" data-testid="feed.commentHidden">{{ copy.comments.hiddenByOrga }}</p>
        <template v-else>
          <p v-if="comment.body" class="text-body break-words whitespace-pre-line text-ink" data-testid="feed.commentBody">
            <span v-if="parts.mention" class="text-accent-ink">{{ parts.mention }}</span
            >{{ parts.rest }}
          </p>
          <!-- A GIF from KLIPY (wave F3): loaded from KLIPY's own address, in its own proportions, as small as a bubble in the chat. -->
          <img
            v-if="comment.gif"
            :src="comment.gif.url"
            :alt="copy.comments.gif"
            class="mt-xs w-3/5 max-w-full rounded-md bg-fill"
            :style="{ aspectRatio: `${comment.gif.width} / ${comment.gif.height}` }"
            loading="lazy"
            draggable="false"
            data-testid="feed.commentGif"
          />
          <p v-if="comment.hidden" class="mt-xs rounded-md bg-fill px-md py-sm text-caption text-ink-muted" data-testid="feed.commentHiddenNote">
            {{ copy.comments.hiddenMine }}
          </p>
          <button
            v-else
            type="button"
            class="relative mt-xs inline-flex items-center self-start py-xs text-footnote font-medium text-ink-faint after:absolute after:-inset-x-sm after:-inset-y-ms after:content-['']"
            :aria-label="copy.comments.replyLabel(comment.authorName)"
            data-testid="feed.commentReply"
            @click="emit('reply')"
          >
            {{ copy.comments.reply }}
          </button>
        </template>
      </template>
    </div>

    <button
      v-if="!comment.deleted && !hiddenForOthers"
      type="button"
      class="-mt-xs -mr-xs flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-faint"
      :aria-label="copy.comments.menu(comment.authorName)"
      aria-haspopup="dialog"
      data-testid="feed.commentMenu"
      @click="emit('menu')"
    >
      <UiIcon name="more" :size="20" />
    </button>
  </li>
</template>
