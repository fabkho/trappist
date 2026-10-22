<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from 'vue'
import { groups as copy } from '~/copy/groups'
import { GROUP_MAX_MEMBERS, GROUP_MIN_PICKED, GROUP_TITLE_MAX } from '~/data/groupManage'
import { useGroupNewStore } from '~/stores/groupNew'

// „Neue Gruppe“ (docs/plans/groups.md, § Groups made by hand and § UI, mock g4–g5): one `UiSheet`, two steps. Step 1 „Wer ist dabei?“
// picks at least two connections (`GroupMemberPicker`); step 2 „Name und Bild“ names the group (the picture is G9's). The sheet's
// action is „Weiter“, then „Erstellen“; the way back from step 2 is the sheet's own `back` („Zurück“, a configurable
// left word in v0.8.0: step 1 keeps Cancel, step 2 hands the left side to „Zurück“ and its `back` event), because Cancel
// would drop the choice.
// Each step's heading takes the focus. State and the call are `stores/groupNew.ts`; this renders them and opens the new chat.
const store = useGroupNewStore()
const heading = useTemplateRef<HTMLElement>('heading')

watch(
  () => store.step,
  async () => {
    await nextTick()
    heading.value?.focus({ preventScroll: true })
  },
)

async function act() {
  if (store.step === 'who') {
    store.next()
    return
  }
  const id = await store.create()
  if (id) await navigateTo(`/friends/${id}`)
}
</script>

<template>
  <UiSheet
    v-model:open="store.open"
    :title="copy.new.title"
    testid="groupNew"
    :cancel="store.step === 'who'"
    :back="store.step === 'who' ? undefined : copy.new.name.back"
    :action="store.step === 'who' ? copy.new.who.next : copy.new.name.create"
    :action-disabled="store.step === 'who' ? !store.canContinue : !store.canCreate"
    @back="store.back()"
    @action="act"
  >
    <div v-if="store.step === 'who'" class="flex flex-col gap-md pb-lg" data-testid="groupNew.who">
      <h2 ref="heading" tabindex="-1" class="book-title text-title outline-none" data-testid="groupNew.heading">{{ copy.new.who.heading }}</h2>
      <p v-if="!store.options.length" class="text-subhead text-ink-muted" data-testid="groupNew.none">{{ copy.new.who.none }}</p>
      <GroupMemberPicker v-else v-model="store.picked" :options="store.options" :min="GROUP_MIN_PICKED" :max="GROUP_MAX_MEMBERS - 1" testid="groupNew.picker" />
    </div>

    <form v-else class="flex flex-col gap-md pb-lg" data-testid="groupNew.nameStep" @submit.prevent="act">
      <h2 ref="heading" tabindex="-1" class="book-title text-title outline-none" data-testid="groupNew.heading">{{ copy.new.name.heading }}</h2>
      <UiField
        id="group-new-title"
        v-model="store.title"
        :label="copy.new.name.label"
        :placeholder="copy.new.name.placeholder"
        :maxlength="GROUP_TITLE_MAX"
        autocomplete="off"
        enterkeyhint="done"
        data-testid="groupNew.title"
      />
      <p class="figures text-footnote text-ink-faint" aria-hidden="true" data-testid="groupNew.counter">{{ copy.new.name.counter([...store.title].length) }}</p>
      <p class="text-caption text-ink-faint">{{ copy.new.name.note }}</p>
      <ErrorBanner v-if="store.error" data-testid="groupNew.error">{{ store.error }}</ErrorBanner>
    </form>
  </UiSheet>
</template>
