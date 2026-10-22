<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import type { FeedPost } from '~/data/feed'
import { joinerNames, type BuddyGroupPreview } from '~/data/feedBook'
import { chatStateOf, inviteesOf } from './callChat'
import { startsLabel } from './time'

// A buddy-read call, „Wer liest mit?“ (r10-feed-book, idea 2). Her words come first (the card's body, drawn before this);
// then the book as a raised block (a smaller cover, the status chip, title, author, and the day it starts as a mono
// line „ab 1. November“), then the answer row: the joiners as overlapping faces with who they are in one line, and
// the one button „Ich bin dabei“, which turns into „Du bist dabei“ (a second tap takes it back). The faces open the list
// of joiners. On her own call there is no button: she reads anyway. A tap on the block opens the book sheet.
//
// Under the answer, the call's group chat (docs/plans/groups.md, § From a call to a group; `FeedBookChat`, whose state is the
// chat layer's `inviteState`): a second button, only for a member who joined the read. Two questions and the prompt belong
// to the card because they follow its buttons: „Doch nicht dabei?“ (taking the read back while in the chat) and the prompt
// (mock g18) that rises right after a late „Ich bin dabei“ and when a push brings her here (`prompt`). The author's „Gruppenchat
// erstellen?“ is asked once for the Feed (`FeedBookHost`), because the sheet „Wer liest mit?“ has the same button. Props in,
// emits out: the page's store does the asking.
const props = withDefaults(
  defineProps<{
    post: FeedPost
    meId?: string | null
    /** „Ich bin dabei“ (or its way back) is on its way. */
    busy?: boolean
    /** The chat button's answer is on its way. */
    chatBusy?: boolean
    /** What the prompt shows beside the card's own words: who is in. Null until it is read. */
    preview?: BuddyGroupPreview | null
    /** The page was opened from the invitation's push (`?gruppenchat`): the prompt, or the chat if she is in already. */
    prompt?: boolean
  }>(),
  { meId: null, busy: false, chatBusy: false, preview: null, prompt: false },
)
const emit = defineEmits<{
  openBook: []
  openJoiners: []
  setJoined: [joined: boolean]
  createChat: []
  joinChat: []
  openChat: []
  dismissChat: []
  /** The prompt opened: the page reads who is in. */
  promptOpened: []
}>()

const book = computed(() => props.post.book!)
const faces = computed(() => book.value.joiners.slice(0, 3))
const toFace = (m: (typeof faces.value)[number]) => ({ initials: '', photo: m.avatarUrl, label: m.name ?? '' })
const line = computed(() => {
  if (book.value.joinCount === 0) return copy.buddy.nobody
  const { names, more } = joinerNames(book.value, props.meId, copy.buddy.me)
  return copy.buddy.who(names, more)
})
const day = computed(() => (book.value.startsOn ? startsLabel(book.value.startsOn) : null))

// ------------------------------------------------------------------ the chat

const state = computed(() => chatStateOf(props.post))
const invites = computed(() => {
  const { names, more } = inviteesOf(props.post)
  return copy.chat.invites(names, more)
})

/** „Doch nicht dabei?“: while in the chat, taking the read back leaves it too. */
const leaveAsk = ref(false)

function toggleJoin() {
  if (props.busy) return
  if (book.value.joined) {
    if (state.value === 'in') leaveAsk.value = true
    else emit('setJoined', false)
    return
  }
  tapped.value = true
  emit('setJoined', true)
}
function confirmLeave() {
  leaveAsk.value = false
  emit('setJoined', false)
}

// ----------------------------------------------------------------- the prompt

/** She has just tapped „Ich bin dabei“ here: if a group is open when the answer comes, the prompt rises (a late joiner). */
const tapped = ref(false)
const promptOpen = ref(false)
/** She answered the prompt with a button (a close by Escape, Back or a swipe means „Nicht jetzt“). */
let promptAnswered = false
/** The page's own request (`prompt`) is served once. */
let promptServed = false

function showPrompt() {
  promptAnswered = false
  promptOpen.value = true
  emit('promptOpened')
}

watch(
  [() => props.busy, () => props.post.book?.joined, state],
  () => {
    if (!tapped.value) return
    if (book.value.joined && state.value === 'invited') {
      tapped.value = false
      showPrompt()
    } else if (!props.busy) {
      tapped.value = false
    }
  },
  { flush: 'post' },
)

watch(
  [() => props.prompt, state],
  ([wanted, now]) => {
    if (!wanted || promptServed) return
    if (now === 'invited') {
      promptServed = true
      showPrompt()
    } else if (now === 'in' || now === 'authorOpen') {
      // In already (another device): the chat opens, not the prompt.
      promptServed = true
      emit('openChat')
    }
  },
  { immediate: true },
)

const promptModel = computed({
  get: () => promptOpen.value,
  set: (open: boolean) => {
    if (open || !promptOpen.value) return
    promptOpen.value = false
    if (!promptAnswered) emit('dismissChat')
  },
})
function promptJoin() {
  promptAnswered = true
  promptOpen.value = false
  emit('joinChat')
}
function promptLater() {
  promptAnswered = true
  promptOpen.value = false
  emit('dismissChat')
}
const promptNames = computed(() => (props.preview?.faces ?? []).map((m) => m.name.trim().split(/\s+/)[0] ?? ''))
const promptMembers = computed(() => {
  if (!props.preview || props.preview.memberCount === 0) return ''
  // „Lena und 2 weitere sind schon drin“: the first name and the rest.
  if (props.preview.memberCount > 1 && promptNames.value.length > 0) return copy.prompt.members([promptNames.value[0]!], props.preview.memberCount - 1)
  return copy.prompt.members(promptNames.value.slice(0, props.preview.memberCount), 0)
})
</script>

<template>
  <div data-testid="feed.bookPost" data-status="buddy">
    <button
      type="button"
      class="mt-md flex w-full gap-md rounded-md bg-fill p-ms text-left edge-faint"
      :aria-label="copy.card.openBook(book.title)"
      data-testid="feed.book"
      @click="emit('openBook')"
    >
      <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover" size="md" decorative />
      <span class="flex min-w-0 flex-1 flex-col justify-center gap-xs">
        <span class="eyebrow inline-flex items-center gap-xs self-start rounded-pill bg-accent-soft px-sm py-xxs text-accent-ink" data-testid="feed.bookStatus">
          <UiIcon name="people" :size="12" />
          {{ copy.status.buddy }}
        </span>
        <span class="book-title line-clamp-2 text-book-title" data-testid="feed.bookTitle">{{ book.title }}</span>
        <span v-if="book.author" class="truncate text-body text-ink-muted">{{ book.author }}</span>
        <span v-if="day" class="figures flex items-center gap-xs text-meta text-ink-faint" data-testid="feed.bookFrom">
          <UiIcon name="calendar" :size="13" />{{ copy.buddy.from(day) }}
        </span>
      </span>
    </button>

    <div class="mt-md flex flex-col gap-md">
      <button
        type="button"
        class="flex min-w-0 items-center gap-sm text-left"
        :aria-label="copy.buddy.whoLabel"
        data-testid="feed.bookJoiners"
        @click="emit('openJoiners')"
      >
        <UiAvatarStack v-if="faces.length" :faces="faces.map(toFace)" :max="3" size="xs" class="call-faces">
          <template #face="{ index }">
            <MemberAvatar
              :member-id="faces[index]!.memberId"
              :name="faces[index]!.name"
              :photo="faces[index]!.avatarUrl"
              size="xs"
              solid
              class="ring-(length:--stroke-focus) ring-surface-raised"
            />
          </template>
        </UiAvatarStack>
        <span class="min-w-0 line-clamp-2 text-caption text-ink-muted" data-testid="feed.bookWho">{{ line }}</span>
      </button>
      <UiButton
        v-if="!post.mine && !post.hidden"
        :tone="book.joined ? 'quiet' : 'primary'"
        size="md"
        block
        :disabled="busy"
        :aria-pressed="book.joined"
        data-testid="feed.bookJoin"
        @click="toggleJoin"
      >
        <UiIcon :name="book.joined ? 'check' : 'plus'" :size="16" bold />
        {{ busy ? copy.buddy.joinBusy : book.joined ? copy.buddy.joined : copy.buddy.join }}
      </UiButton>
      <FeedBookChat
        v-if="!post.hidden"
        :state="state"
        :busy="chatBusy"
        :invites="invites"
        @create="emit('createChat')"
        @join="emit('joinChat')"
        @open="emit('openChat')"
      />
    </div>

    <UiConfirm
      v-model:open="leaveAsk"
      :title="copy.leaveAsk.title"
      :text="copy.leaveAsk.text"
      :action="copy.leaveAsk.action"
      testid="feed.leaveReadAsk"
      @confirm="confirmLeave"
    />

    <!-- The prompt (mock g18): a dialog; its heading takes the focus, Escape and Back mean „Nicht jetzt“. -->
    <UiSheet v-model:open="promptModel" :title="copy.prompt.title" :cancel="false" testid="feed.chatPrompt">
      <div class="flex flex-col gap-md">
        <div class="flex items-center gap-md">
          <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover" size="md" decorative />
          <p class="min-w-0 flex-1 text-body" data-testid="feed.chatPromptText">{{ copy.prompt.text(post.authorName.split(/\s+/)[0] ?? post.authorName, book.title) }}</p>
        </div>
        <div v-if="preview && preview.memberCount > 0" class="flex items-center gap-sm" data-testid="feed.chatPromptMembers">
          <UiAvatarStack :faces="preview.faces.map(toFace)" :max="3" size="xs" :label="promptMembers">
            <template #face="{ index }">
              <MemberAvatar :member-id="preview.faces[index]!.memberId" :name="preview.faces[index]!.name" :photo="preview.faces[index]!.avatarUrl" size="xs" solid />
            </template>
          </UiAvatarStack>
          <span class="text-caption text-ink-muted">{{ promptMembers }}</span>
        </div>
        <p class="text-caption text-ink-muted">{{ copy.prompt.history }}</p>
        <div class="flex flex-col gap-sm">
          <UiButton block :disabled="chatBusy" data-testid="feed.chatPromptJoin" @click="promptJoin">
            {{ chatBusy ? copy.prompt.busy : copy.prompt.join }}
          </UiButton>
          <UiButton tone="quiet" block data-testid="feed.chatPromptLater" @click="promptLater">{{ copy.prompt.later }}</UiButton>
        </div>
      </div>
    </UiSheet>
  </div>
</template>

<style scoped>
/* The faces overlap by one spacing step and sit on the raised block's colour, as before the stack. */
.call-faces {
  --avatar-stack-ring: var(--color-surface-raised);
}
.call-faces.row :deep(.face + .face) {
  margin-inline-start: calc(var(--spacing-xs) * -1);
}
</style>
