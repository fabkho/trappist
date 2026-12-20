<script setup lang="ts">
import { computed } from 'vue'
import type { useListSelection } from '~/composables/useListSelection'
import { inbox as copy } from '~/copy/inbox'
import type { InboxDirect, InboxGroup } from '~/data/inbox'

// The two flat chat sections of Friends (docs/plans/chat-list-and-communities.md, F6b, mock m1c): „Gespräche“ first,
// then „Gruppen“ (private groups, buddy reads and joined communities). The rows sit on the page background at the page's
// normal inset: no card fills, no boxes, no dividers. Both kinds carry the page's selection handlers; requests and
// suggestions never do.
type DirectRow = InboxDirect & { pending?: boolean }
type GroupRow = InboxGroup & { pending?: boolean }
type Selection = ReturnType<typeof useListSelection>

const props = defineProps<{ direct: DirectRow[]; groups: GroupRow[]; selection: Selection }>()
const emit = defineEmits<{ openMember: [id: string | null]; groupInfo: [id: string] }>()

const selecting = computed(() => props.selection.selecting.value)
const isSelected = (id: string) => props.selection.isSelected(id)
const selectable = (row: { conversationId: string }) => row.conversationId !== ''
const rowKey = (row: DirectRow | GroupRow) =>
  row.kind === 'group' ? `group:${row.conversationId}` : (row.memberId ?? `departed:${row.conversationId}`)

/** Binds the hold/tap handlers to a selectable row; an optimistic accept row has no id yet and is left out. */
function listeners(row: { conversationId: string }) {
  const id = row.conversationId
  if (!id) return {}
  const handlers = props.selection.pressHandlers(id)
  return {
    pointerdown: handlers.onPointerdown,
    pointermove: handlers.onPointermove,
    pointerup: handlers.onPointerup,
    pointercancel: handlers.onPointercancel,
    contextmenu: handlers.onContextmenu,
    // No native text selection or link drag on chat rows; the search field is outside and stays selectable.
    selectstart: (event: Event) => event.preventDefault(),
    dragstart: (event: Event) => event.preventDefault(),
    click: (event: MouseEvent) => props.selection.onRowClick(id, event),
  }
}
</script>

<template>
  <section v-if="direct.length" data-testid="inbox.conversations">
    <div class="flex h-(--size-touch) items-center gap-xs">
      <h2 class="eyebrow" data-testid="inbox.directHeading">{{ copy.conversations.heading }}</h2>
      <span class="figures text-meta text-ink-faint" data-testid="inbox.directCount">{{ direct.length }}</span>
    </div>
    <UiListMotion tag="ul" class="chat-list flex flex-col">
      <InboxDirectRow
        v-for="conversation in direct"
        :key="rowKey(conversation)"
        :conversation="conversation"
        :selecting="selecting"
        :selected="selectable(conversation) && isSelected(conversation.conversationId)"
        :selectable="selectable(conversation)"
        v-on="listeners(conversation)"
        @open-member="emit('openMember', $event)"
        @toggle="selection.toggle(conversation.conversationId)"
        @select-from-menu="selection.toggleFromMenu(conversation.conversationId)"
      />
    </UiListMotion>
  </section>

  <section v-if="groups.length" data-testid="inbox.groups">
    <div class="flex h-(--size-touch) items-center gap-xs">
      <h2 class="eyebrow" data-testid="inbox.groupsHeading">{{ copy.sections.groups }}</h2>
      <span class="figures text-meta text-ink-faint" data-testid="inbox.groupsCount">{{ groups.length }}</span>
    </div>
    <UiListMotion tag="ul" class="chat-list flex flex-col">
      <InboxGroupRow
        v-for="conversation in groups"
        :key="rowKey(conversation)"
        :conversation="conversation"
        :selecting="selecting"
        :selected="selectable(conversation) && isSelected(conversation.conversationId)"
        :selectable="selectable(conversation)"
        v-on="listeners(conversation)"
        @info="emit('groupInfo', conversation.conversationId)"
        @toggle="selection.toggle(conversation.conversationId)"
        @select-from-menu="selection.toggleFromMenu(conversation.conversationId)"
      />
    </UiListMotion>
  </section>
</template>

<style scoped>
/* Holding a row for selection must not start the browser's native text selection, callout or link drag. */
.chat-list {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-user-drag: none;
}
</style>
