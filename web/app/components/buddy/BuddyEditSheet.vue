<script setup lang="ts">
import type { BuddyChapter } from '#layers/chat/app/types/adapter'
import { buddyRead as copy } from '~/copy/buddyRead'

// „Kapitel bearbeiten“ (admins, D21): the chapters' names (a title is free text; „Das ganze Buch“ too), one more at the end, one
// put in anywhere (the + at a chapter opens „Kapitel einfügen“, D26: „Prolog“, „Zwischenspiel“ …), one taken away (refused while
// it has comments), and „Neu einteilen“, which opens the division again (only while nobody has
// commented). Props only: the screen makes the calls and says what the database answered (`error`). The chapters keep their
// numbers: the order is the division's.
const props = defineProps<{
  chapters: readonly BuddyChapter[]
  busy?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [renames: { chapterId: string; title: string }[]]; add: []; insert: [chapter: BuddyChapter]; remove: [chapter: BuddyChapter]; divide: [] }>()

const titles = reactive<Record<string, string>>({})
// A new chapter's title comes in; what she typed stays while the list is read again, and a fresh open starts from the database's.
watch(
  () => props.chapters,
  (list) => {
    for (const chapter of list) if (!(chapter.id in titles)) titles[chapter.id] = chapter.title
  },
  { immediate: true, deep: true },
)
watch(open, (isOpen) => {
  if (!isOpen) return
  for (const chapter of props.chapters) titles[chapter.id] = chapter.title
})

const changed = computed(() =>
  props.chapters.filter((c) => (titles[c.id] ?? c.title).trim() !== c.title && (titles[c.id] ?? '').trim() !== '').map((c) => ({ chapterId: c.id, title: titles[c.id]!.trim() })),
)
const id = useId()
</script>

<template>
  <UiSheet v-model:open="open" :title="copy.screen.editSheet.title" :action="copy.screen.editSheet.save" :action-disabled="busy || changed.length === 0" testid="buddy.editSheet" @action="emit('save', changed)">
    <div class="flex flex-col gap-lg pb-lg">
      <ul class="flex flex-col gap-md" data-testid="buddy.editList">
        <li v-for="chapter in chapters" :key="chapter.id" class="flex items-end gap-sm">
          <UiField
            :id="`${id}-${chapter.id}`"
            v-model="titles[chapter.id]!"
            class="min-w-0 flex-1"
            :label="chapter.kind === 'end' ? copy.whole : copy.screen.editSheet.rename(chapter.position)"
            maxlength="120"
            autocomplete="off"
            :data-testid="`buddy.editTitle.${chapter.position}`"
          />
          <button
            type="button"
            class="mb-xs flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-muted"
            :aria-label="copy.screen.editSheet.insert(chapter.kind === 'end' ? copy.whole : chapter.title)"
            :disabled="busy"
            :data-testid="`buddy.editInsert.${chapter.position}`"
            @click="emit('insert', chapter)"
          >
            <UiIcon name="plus" :size="20" />
          </button>
          <button
            v-if="chapter.kind !== 'end'"
            type="button"
            class="mb-xs flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-muted"
            :aria-label="copy.screen.editSheet.remove(chapter.title)"
            :disabled="busy"
            :data-testid="`buddy.editRemove.${chapter.position}`"
            @click="emit('remove', chapter)"
          >
            <UiIcon name="trash" :size="20" />
          </button>
        </li>
      </ul>
      <UiRowGroup>
        <UiRow as="button" icon="plus" :label="copy.screen.editSheet.add" data-testid="buddy.editAdd" @click="emit('add')" />
        <UiRow as="button" icon="repeat" :label="copy.screen.editSheet.divide" data-testid="buddy.editDivide" @click="emit('divide')" />
      </UiRowGroup>
      <p class="text-caption text-ink-muted">{{ copy.screen.editSheet.divideNote }}</p>
      <ErrorBanner v-if="error" data-testid="buddy.editError">{{ error }}</ErrorBanner>
    </div>
  </UiSheet>
</template>
