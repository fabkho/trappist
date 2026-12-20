<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from 'vue'
import { groups as copy } from '~/copy/groups'
import { GROUP_MIN_PICKED, GROUP_TITLE_MAX } from '~/data/groupManage'
import { useGroupNewStore } from '~/stores/groupNew'

// „Neue Gruppe“ (docs/plans/groups.md, § Groups made by hand and § UI, mock g4–g5): one `UiSheet`, two steps. Step 1 „Wer ist dabei?“
// picks at least two members (`GroupMemberPicker`, everyone she may add); step 2 „Name und Bild“ names the group (and may give it a picture, cropped round as everywhere). The sheet's
// action is „Weiter“, then „Erstellen“; the way back from step 2 is the sheet's own `back` („Zurück“, a configurable
// left word in v0.8.0: step 1 keeps Cancel, step 2 hands the left side to „Zurück“ and its `back` event), because Cancel
// would drop the choice.
// Each step's heading takes the focus. State and the call are `stores/groupNew.ts`; this renders them and opens the new chat.
const store = useGroupNewStore()
const heading = useTemplateRef<HTMLElement>('heading')
const choose = useTemplateRef<{ choose: () => void }>('choose')
const photoError = ref<string | null>(null)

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
      <p v-if="store.optionsLoading" role="status" class="text-subhead text-ink-muted" data-testid="groupNew.loading">{{ copy.new.who.loading }}</p>
      <div v-else-if="store.optionsError" class="flex flex-col gap-sm" data-testid="groupNew.optionsError">
        <ErrorBanner>{{ store.optionsError }}</ErrorBanner>
        <UiButton tone="secondary" size="md" data-testid="groupNew.retry" @click="store.reload()">{{ copy.new.who.retry }}</UiButton>
      </div>
      <p v-else-if="!store.options.length" class="text-subhead text-ink-muted" data-testid="groupNew.none">{{ copy.new.who.none }}</p>
      <GroupMemberPicker v-else v-model="store.picked" :options="store.options" :min="GROUP_MIN_PICKED" :max="store.maxPicked" testid="groupNew.picker" />
    </div>

    <form v-else class="flex flex-col gap-md pb-lg" data-testid="groupNew.nameStep" @submit.prevent="act">
      <h2 ref="heading" tabindex="-1" class="book-title text-title outline-none" data-testid="groupNew.heading">{{ copy.new.name.heading }}</h2>
      <div class="flex flex-col items-center gap-xs">
        <button
          type="button"
          class="relative flex size-24 items-center justify-center overflow-hidden rounded-pill bg-fill text-ink-muted"
          :aria-label="store.photo ? copy.new.name.photoChange : copy.new.name.photoChoose"
          data-testid="groupNew.photo"
          @click="choose?.choose()"
        >
          <img v-if="store.photoUrl" :src="store.photoUrl" alt="" class="size-full object-cover" data-testid="groupNew.photoPreview" />
          <UiIcon v-else name="plus" :size="28" />
        </button>
        <p v-if="!store.photo" class="text-caption text-ink-faint">{{ copy.new.name.photoChoose }}</p>
        <UiButton v-else tone="quiet" size="md" data-testid="groupNew.photoRemove" @click="store.setPhoto(null)">{{ copy.new.name.photoRemove }}</UiButton>
        <p v-if="photoError" class="text-caption text-error" role="alert">{{ photoError }}</p>
      </div>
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

  <PhotoChoose
    ref="choose"
    shape="round"
    :title="copy.new.name.cropTitle"
    testid="groupNew.photoChoose"
    @picked="(photo) => ((photoError = null), store.setPhoto(photo))"
    @unreadable="(message) => (photoError = message)"
  />
</template>
