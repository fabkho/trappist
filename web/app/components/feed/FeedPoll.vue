<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import { optionText, pollLeaders, pollPercent, toggleChoice, type FeedPost } from '~/data/feed'
import { useFeedStore } from '~/stores/feed'
import { pollEndLabel } from './time'

// A poll in a card or on the post's own page (docs/plans/feed.md F4, mock a2 and c1; Libellus has no poll): the question
// in the serif, the answers as hairline rows (a ring for one answer, a square for several; a book answer with its
// cover), then — only once the database says `results` (she voted, she asked it, or it is closed) — a bar and the
// percent behind each row, hers in the accent wash with a check. Before that she sees nothing of the counts, not even
// how many voted. „Abstimmen“ counts her tick and the vote is final. The creator's own total opens „Wer hat was gewählt?“.
// The state is the post's (`post.poll`): the tick before the vote is local, the vote goes up and the poll that comes back replaces it.
const props = withDefaults(defineProps<{ post: FeedPost; busy?: boolean; whole?: boolean }>(), { busy: false, whole: false })
const emit = defineEmits<{ vote: [optionIds: string[]]; voters: []; open: [] }>()

const poll = computed(() => props.post.poll!)
const chosen = ref<string[]>([])
const canVote = computed(() => !poll.value.voted && !poll.value.closed && !props.post.hidden)
const leaders = computed(() => (poll.value.closed ? pollLeaders(poll.value) : []))
const ends = computed(() => (poll.value.endsAt ? pollEndLabel(poll.value.endsAt) : null))
const mine = (id: string) => poll.value.myOptions.includes(id)
const isLeader = (id: string) => leaders.value.includes(id)

function tick(id: string) {
  if (!canVote.value || props.busy) return
  chosen.value = toggleChoice(poll.value, chosen.value, id)
}

function submit() {
  if (chosen.value.length > 0 && canVote.value && !props.busy) emit('vote', chosen.value)
}

// A poll that was voted on (here, or on another phone) has no tick left to carry.
watch(
  () => poll.value.voted,
  (voted) => voted && (chosen.value = []),
)

// Its end time comes while she looks: the post is read again so the result and the closed state arrive.
let timer: ReturnType<typeof setTimeout> | undefined
const store = useFeedStore()
function watchEnd() {
  clearTimeout(timer)
  const at = poll.value.endsAt ? new Date(poll.value.endsAt).getTime() : null
  if (poll.value.closed || at === null) return
  const wait = at - Date.now()
  // Only a timer that fits (setTimeout wraps above 2^31 ms: a poll days away is read again when she returns).
  if (wait > 0 && wait < 2 ** 31 - 1) timer = setTimeout(() => store.pollMaybeEnded(props.post), wait + 1500)
}
onMounted(watchEnd)
watch(() => [poll.value.endsAt, poll.value.closed], watchEnd)
onBeforeUnmount(() => clearTimeout(timer))

const meta = computed(() => {
  const p = poll.value
  const parts: string[] = []
  if (p.results && p.voters !== null) parts.push(p.voters > 0 ? copy.poll.total(p.voters) : copy.poll.noVotes)
  if (p.closed) parts.push(copy.poll.ended)
  else if (ends.value) parts.push(copy.poll.ends(ends.value))
  return parts
})
</script>

<template>
  <div class="flex flex-col" data-testid="feed.poll" :data-poll-state="poll.closed ? 'closed' : poll.voted ? 'voted' : 'open'" :data-results="poll.results || undefined">
    <p class="eyebrow flex items-center gap-xs" data-testid="feed.pollKind">
      <UiIcon name="poll" :size="14" class="text-ink-faint" />
      <span>{{ copy.poll.eyebrow(poll.multi, poll.closed) }}</span>
    </p>

    <button
      v-if="!whole"
      type="button"
      class="mt-xs block w-full text-left"
      :aria-label="copy.card.open(post.authorName)"
      data-testid="feed.open"
      @click="emit('open')"
    >
      <span class="book-title block text-headline break-words text-ink" data-testid="feed.pollQuestion">{{ poll.question }}</span>
    </button>
    <h2 v-else class="book-title mt-xs text-headline break-words text-ink" data-testid="feed.pollQuestion">{{ poll.question }}</h2>

    <ul
      class="mt-md flex flex-col gap-sm"
      :role="canVote ? (poll.multi ? 'group' : 'radiogroup') : undefined"
      :aria-label="copy.poll.optionsLabel(poll.question)"
      data-testid="feed.pollOptions"
    >
      <li v-for="option in poll.options" :key="option.id" class="flex">
        <component
          :is="canVote ? 'button' : 'div'"
          :type="canVote ? 'button' : undefined"
          :role="canVote ? (poll.multi ? 'checkbox' : 'radio') : undefined"
          :aria-checked="canVote ? chosen.includes(option.id) : undefined"
          :aria-label="canVote ? undefined : copy.poll.option(optionText(option), option.count, pollPercent(option.count, poll.voters), mine(option.id))"
          :disabled="canVote ? busy || undefined : undefined"
          class="relative flex min-h-(--size-row) w-full items-center gap-ms overflow-hidden rounded-md px-md py-xs text-left"
          :class="[
            poll.results ? 'bg-fill' : 'edge',
            canVote && chosen.includes(option.id) ? 'ring-2 ring-ink ring-inset' : '',
          ]"
          data-testid="feed.pollOption"
          :data-mine="mine(option.id) || undefined"
          :data-checked="canVote ? chosen.includes(option.id) : undefined"
          @click="tick(option.id)"
        >
          <!-- The bar: the share of the voters, hers in the accent wash. Grows from the left; no motion needed, it is the result arriving. -->
          <span
            v-if="poll.results"
            class="absolute inset-y-0 left-0"
            :class="mine(option.id) ? 'bg-accent-soft' : 'bg-fill-strong'"
            :style="{ width: `${pollPercent(option.count, poll.voters)}%` }"
            aria-hidden="true"
            data-testid="feed.pollBar"
          />

          <span
            v-if="canVote"
            class="relative flex size-(--spacing-lg) shrink-0 items-center justify-center bg-transparent edge"
            :class="[poll.multi ? 'rounded-sm' : 'rounded-pill', chosen.includes(option.id) ? 'bg-ink text-on-ink' : '']"
            aria-hidden="true"
          >
            <UiIcon v-if="chosen.includes(option.id)" name="check" :size="14" />
          </span>

          <UiCover
            v-if="option.book"
            class="relative shrink-0"
            size="xxs"
            :title="option.book.title"
            :authors="option.book.author ? [option.book.author] : []"
            :src="option.book.cover"
            decorative
          />

          <span class="relative flex min-w-0 flex-1 flex-col">
            <span class="font-serif text-callout break-words" :class="poll.closed && !isLeader(option.id) ? 'text-ink-muted' : 'text-ink'" data-testid="feed.pollOptionText">{{ optionText(option) }}</span>
            <span v-if="option.book?.author" class="text-footnote text-ink-faint">{{ option.book.author }}</span>
          </span>

          <template v-if="poll.results">
            <span class="figures relative text-caption" :class="mine(option.id) ? 'text-accent-ink' : isLeader(option.id) ? 'text-ink' : 'text-ink-muted'" data-testid="feed.pollPercent">
              {{ pollPercent(option.count, poll.voters) }} %
            </span>
            <span class="relative flex size-(--spacing-md) shrink-0 items-center justify-center text-accent-ink" aria-hidden="true">
              <UiIcon v-if="mine(option.id)" name="check" :size="16" data-testid="feed.pollMine" />
            </span>
          </template>
        </component>
      </li>
    </ul>

    <div v-if="canVote" class="mt-md flex items-center justify-between gap-md">
      <p class="min-w-0 text-caption text-ink-muted" data-testid="feed.pollHint">
        <template v-if="poll.multi">{{ copy.poll.hintMulti }} </template>
        <template v-if="!poll.results">{{ copy.poll.hintHidden }} </template>
        {{ copy.poll.hintFinal }}
      </p>
      <UiButton size="sm" :disabled="chosen.length === 0 || busy" data-testid="feed.pollVote" @click="submit">
        {{ busy ? copy.poll.voting : copy.poll.vote }}
      </UiButton>
    </div>

    <div v-if="meta.length > 0" class="figures mt-sm flex flex-wrap items-center gap-xs text-meta text-ink-faint" data-testid="feed.pollMeta">
      <button
        v-if="post.mine && poll.results && poll.voters"
        type="button"
        class="-my-xs inline-flex min-h-(--size-touch) items-center gap-xs text-ink-muted underline decoration-hairline-strong underline-offset-3"
        :aria-label="copy.poll.opensLabel(poll.voters)"
        data-testid="feed.pollVoters"
        @click="emit('voters')"
      >
        {{ meta[0] }}
        <UiIcon name="chevron" :size="12" />
      </button>
      <span v-else>{{ meta[0] }}</span>
      <template v-for="part in meta.slice(1)" :key="part">
        <span aria-hidden="true">·</span>
        <span>{{ part }}</span>
      </template>
    </div>
  </div>
</template>
