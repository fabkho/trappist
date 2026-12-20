<script setup lang="ts">
import { nextTick, ref, useTemplateRef, watch } from 'vue'
import GroupMemberSearch from '~/components/group/MemberSearchPicker.vue'
import { groups as copy } from '~/copy/groups'
import { GROUP_MIN_PICKED, GROUP_TITLE_MAX } from '~/data/groupManage'
import { useGroupNewStore } from '~/stores/groupNew'

// „Neue Gruppe“ (docs/plans/groups.md, mock g4–g5; idea B · Aufklappbare Personensuche): one single sheet —
// optional picture beside the serif group name on a writing line, the collapsible „Wer ist dabei?“ member
// search (the Friends search pill, suggestions direct-add; the selected tray stays visible while it folds) and
// one primary footer action „Erstellen“. At least two others (max 29 beside her, 30 with her) and a name of
// 1–60 characters. The heading takes the focus when the sheet opens; state and the call are `stores/groupNew.ts`.
const store = useGroupNewStore()
const heading = useTemplateRef<{ focusHeading: () => void }>('heading')
const choose = useTemplateRef<{ choose: () => void }>('choose')
const photoError = ref<string | null>(null)

const pickerLabels = {
  collapse: copy.new.who.collapse,
  expand: copy.new.who.expand,
  search: copy.new.who.search,
  searchClear: copy.new.who.searchClear,
  suggestions: copy.new.who.suggestions,
  searchResults: copy.new.who.searchResults,
  noneFound: copy.new.who.noneFound,
  add: copy.new.who.add,
  remove: copy.new.who.remove,
  chosen: copy.new.chosen,
  empty: copy.new.who.empty,
  count: copy.new.who.count,
  directNote: copy.new.who.directNote,
  loading: copy.new.who.loading,
  retry: copy.new.who.retry,
  none: copy.new.who.none,
  minMissing: copy.new.who.minMissing,
}

watch(
  () => store.open,
  async (isOpen) => {
    if (!isOpen) {
      photoError.value = null
      return
    }
    await nextTick()
    heading.value?.focusHeading()
  },
  { immediate: true },
)

async function act() {
  const id = await store.create()
  if (id) await navigateTo(`/friends/${id}`)
}
</script>

<template>
  <UiSheet
    v-model:open="store.open"
    :title="copy.new.title"
    testid="groupNew"
  >
    <form class="flex min-h-full flex-col" data-testid="groupNew.form" @submit.prevent="act">
      <div class="flex flex-col gap-lg pb-lg">
        <div class="grid grid-cols-[80px_minmax(0,1fr)] items-center gap-md">
          <button
            type="button"
            class="flex min-h-(--size-touch) flex-col items-center gap-xs text-center"
            :aria-label="store.photo ? copy.new.name.photoChange : copy.new.name.photoChoose"
            data-testid="groupNew.photo"
            @click="choose?.choose()"
          >
            <span class="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-pill border border-dashed border-hairline-strong bg-fill text-ink-muted">
              <img v-if="store.photoUrl" :src="store.photoUrl" alt="" class="size-full object-cover" data-testid="groupNew.photoPreview" />
              <UiIcon v-else name="camera" :size="20" aria-hidden="true" />
            </span>
            <span class="flex min-w-0 flex-col">
              <span class="text-caption font-medium text-ink">{{ store.photo ? copy.new.name.photoChange : copy.new.name.photoChoose }}</span>
              <span class="text-meta text-ink-faint">{{ copy.new.name.photoOptional }}</span>
            </span>
          </button>

          <div class="flex min-w-0 flex-col">
            <div class="flex items-center justify-between gap-sm">
              <label for="group-new-title" class="eyebrow">{{ copy.new.name.label }}</label>
              <span class="figures shrink-0 text-meta text-ink-faint" aria-hidden="true" data-testid="groupNew.counter">
                {{ copy.new.name.counter([...store.title].length) }}
              </span>
            </div>
            <input
              id="group-new-title"
              v-model="store.title"
              :placeholder="copy.new.name.placeholder"
              :maxlength="GROUP_TITLE_MAX"
              required
              autocomplete="off"
              enterkeyhint="done"
              class="min-h-(--size-touch) w-full border-b-(length:--stroke-rule) border-hairline-strong bg-transparent pb-xxs pt-xs font-serif text-large-title text-ink caret-accent outline-none transition-colors duration-(--duration-quick) ease-standard placeholder:text-ink-faint focus:border-accent"
              data-testid="groupNew.title"
            />
          </div>
        </div>

        <UiButton v-if="store.photo" tone="quiet" size="md" data-testid="groupNew.photoRemove" @click="store.setPhoto(null)">
          {{ copy.new.name.photoRemove }}
        </UiButton>
        <p v-if="photoError" class="text-caption text-error" role="alert">{{ photoError }}</p>

        <GroupMemberSearch
          ref="heading"
          v-model="store.picked"
          :options="store.options"
          :loading="store.optionsLoading"
          :error="store.optionsError"
          :min="GROUP_MIN_PICKED"
          :max="store.maxPicked"
          :heading="copy.new.who.heading"
          :labels="pickerLabels"
          testid="groupNew"
          @retry="store.reload()"
        />

        <ErrorBanner v-if="store.error" data-testid="groupNew.error">{{ store.error }}</ErrorBanner>
      </div>

      <div class="sticky bottom-0 z-10 -mx-ml -mb-md mt-auto border-t border-hairline bg-surface-sheet px-ml pt-sm pb-md">
        <UiButton size="lg" block :disabled="!store.canCreate" data-testid="groupNew.action" @click="act">
          {{ copy.new.name.create }}
        </UiButton>
      </div>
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
