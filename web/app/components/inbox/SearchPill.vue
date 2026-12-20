<script setup lang="ts">
import { useTemplateRef } from 'vue'

// The Friends search pill, shared by Friends and the creation sheets' member search
// (docs/plans/chat-list-and-communities.md; mock idea B): strong fill, search mark at 18 px,
// 44 px minimum height, inline clear button while there is a query. Props only; the model
// is the query. `testid` names the input: the field is `<testid>Field`, the clear button
// `<testid>Clear` (Friends keeps `inbox.searchField`, `inbox.search`, `inbox.searchClear`).
const query = defineModel<string>({ required: true })

const props = defineProps<{
  /** The input's `data-testid`; the field and clear button derive from it. */
  testid: string
  /** The placeholder and the input's accessible name. */
  placeholder: string
  /** The clear button's name and title. */
  clearLabel: string
}>()

const input = useTemplateRef<HTMLInputElement>('input')

function clear() {
  query.value = ''
  input.value?.focus()
}

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div
    class="flex min-h-(--size-touch) items-center gap-ms rounded-pill bg-fill-strong"
    :class="query ? 'pl-inset' : 'px-inset'"
    :data-testid="`${props.testid}Field`"
  >
    <UiIcon name="search" :size="18" class="shrink-0 text-ink-muted" aria-hidden="true" />
    <input
      ref="input"
      v-model="query"
      type="search"
      enterkeyhint="search"
      autocomplete="off"
      :placeholder="placeholder"
      :aria-label="placeholder"
      class="h-(--size-touch) min-w-0 flex-1 bg-transparent text-body text-ink placeholder:text-ink-muted focus:outline-none"
      :data-testid="props.testid"
    />
    <button
      v-if="query"
      type="button"
      class="flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-muted"
      :aria-label="clearLabel"
      :title="clearLabel"
      :data-testid="`${props.testid}Clear`"
      @click="clear"
    >
      <UiIcon name="close" :size="18" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
/* WebKit draws its own clear button inside a search input; the pill has its own. */
input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
}
</style>
