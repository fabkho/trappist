<script setup lang="ts">
import { chat } from '~/copy/chat'
import { MESSAGE_BOOK_STATUSES, messageBookProblem, newBookDraft, type BookDraft, type BookDraftBook } from '~/data/bookMoment'
import { MESSAGE_MAX } from '~/data/chat'
import { useChatStore } from '~/stores/chat'

// „Lesestand teilen“ (G7, D10; mock g7 in docs/design-sketches/groups.html): a bottom sheet over the chat, 1:1 or group. The
// book (a group's buddy read prefills it with `initialBook`, else „Buch suchen“), the three statuses a message may carry
// („Lese gerade“, „Gerade beendet“, „Stelle“) with their fields — the Feed's `BookFields`, props only — her words
// („Deine Worte (optional)“) and „Senden“. The card shows at once (the queue sends it like a message); the cover is kept by
// our server first, 6 s at most (`store.sendBook`). A fresh draft each time the sheet opens.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{
  initialBook?: BookDraftBook | null
  /** A chapter thread's „Stelle“ (G12): only a passage, of the buddy read's book (`initialBook`, its cover already ours: `coverPath`). */
  quoteOnly?: boolean
  coverPath?: string | null
}>()
const store = useChatStore()

const draft = reactive<BookDraft>(newBookDraft())
const words = ref('')
const busy = ref(false)
const failed = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  Object.assign(draft, newBookDraft(), { book: props.initialBook ?? null }, props.quoteOnly ? { status: 'quote' } : {})
  words.value = ''
  busy.value = false
  failed.value = false
})

const problem = computed(() => messageBookProblem(draft))

async function send() {
  if (busy.value) return
  if (problem.value !== null) {
    // The book is asked for by the row itself, nothing else is said about it.
    return
  }
  busy.value = true
  failed.value = false
  const sent = await store.sendBook({ ...draft }, words.value, props.quoteOnly ? (props.coverPath ?? null) : undefined)
  busy.value = false
  if (sent) open.value = false
  else failed.value = true
}
</script>

<template>
  <UiSheet v-model:open="open" :title="chat.bookSheet.title" :action="chat.bookSheet.send" :action-disabled="problem !== null || busy" testid="chat.bookSheet" @action="send">
    <div class="flex flex-col gap-md">
      <BookFields :draft="draft" :problem="problem" :statuses="quoteOnly ? ['quote'] : MESSAGE_BOOK_STATUSES" :busy="busy || !!quoteOnly" note="" :search-hint="chat.bookSheet.searchHint" testid="chat" />
      <UiTextArea
        id="chat-book-words"
        v-model="words"
        :label="chat.bookSheet.words"
        :placeholder="chat.bookSheet.wordsPlaceholder"
        :maxlength="MESSAGE_MAX"
        data-testid="chat.bookWordsInput"
      />
      <p class="text-caption text-ink-muted" data-testid="chat.bookNote">{{ chat.bookSheet.note }}</p>
      <p v-if="failed" class="text-footnote text-error" role="alert" data-testid="chat.bookFailed">{{ chat.bookSheet.failed }}</p>
    </div>
  </UiSheet>
</template>
