<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import GroupMemberSearch from '~/components/group/MemberSearchPicker.vue'
import { communities as copy } from '~/copy/communities'
import { COMMUNITY_DESCRIPTION_MAX, COMMUNITY_TITLE_MAX, descriptionValid } from '~/data/communities'
import { titleValid } from '~/data/groupManage'
import { useCommunityNewStore } from '~/stores/communityNew'

// „Neue Community“ (docs/plans/chat-list-and-communities.md, C2; mock idea B · Aufklappbare Personensuche):
// one sheet, one scroll: the picture and the serif title on a writing line, the collapsible member search
// (the Friends search pill, direct-add suggestions; the selected tray stays visible while it folds) and the
// required description below the selection. „Leer starten“ creates with her alone; both footer actions validate
// first and keep the picked members when the form is incomplete, surfacing and focusing the missing fields.
// State and the call are `stores/communityNew.ts`; this renders them and opens the new chat on success.
const store = useCommunityNewStore()
const choose = useTemplateRef<{ choose: () => void }>('choose')
const heading = useTemplateRef<{ focusHeading: () => void }>('heading')
const photoError = ref<string | null>(null)
const descriptionFocused = ref(false)
const attempted = ref(false)

const sheetOpen = computed({
  get: () => store.open,
  set: (value: boolean) => {
    if (value) store.open = true
    else store.hide()
  },
})

const titleError = computed(() =>
  (attempted.value || store.title.length > 0) && !titleValid(store.title) ? copy.new.titleInvalid : null,
)
const descriptionError = computed(() =>
  (attempted.value || store.description.length > 0) && !descriptionValid(store.description)
    ? copy.new.descriptionInvalid
    : null,
)

const pickerLabels = {
  collapse: copy.new.members.collapse,
  expand: copy.new.members.expand,
  search: copy.new.members.search,
  searchClear: copy.new.members.searchClear,
  suggestions: copy.new.members.suggestions,
  searchResults: copy.new.members.searchResults,
  noneFound: copy.new.members.noneFound,
  add: copy.new.members.add,
  remove: copy.new.members.remove,
  chosen: copy.new.members.chosen,
  empty: copy.new.members.empty,
  count: copy.new.members.count,
  directNote: copy.new.members.directNote,
  loading: copy.new.members.loading,
  retry: copy.new.members.retry,
  none: copy.new.members.none,
}

watch(
  () => store.open,
  async (isOpen) => {
    if (!isOpen) {
      photoError.value = null
      attempted.value = false
      return
    }
    await nextTick()
    heading.value?.focusHeading()
  },
  { immediate: true },
)

/** Checks the two required text fields, marks missing ones and moves focus to the first. */
function validate(): boolean {
  attempted.value = true
  if (titleValid(store.title) && descriptionValid(store.description)) return true
  const target = !titleValid(store.title) ? 'community-new-title' : 'community-new-description'
  void nextTick(() => document.getElementById(target)?.focus())
  return false
}

async function submit() {
  if (!validate()) return
  const id = await store.create()
  if (id) await navigateTo(`/friends/${id}`)
}

async function startEmpty() {
  if (!validate()) return
  store.picked = []
  await submit()
}
</script>

<template>
  <UiSheet
    v-model:open="sheetOpen"
    :title="copy.new.title"
    testid="communityNew"
  >
    <div class="flex min-h-full flex-col" data-testid="communityNew.body">
      <div class="flex flex-col gap-lg pb-lg">
        <div class="grid grid-cols-[80px_minmax(0,1fr)] items-center gap-md">
          <button
            type="button"
            class="flex min-h-(--size-touch) flex-col items-center gap-xs text-center"
            :aria-label="store.photo ? copy.new.photo.change : copy.new.photo.choose"
            data-testid="communityNew.photo"
            @click="choose?.choose()"
          >
            <span class="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-pill border border-dashed border-hairline-strong bg-fill text-ink-muted">
              <img v-if="store.photoUrl" :src="store.photoUrl" alt="" class="size-full object-cover" data-testid="communityNew.photoPreview" />
              <UiIcon v-else name="camera" :size="20" aria-hidden="true" />
            </span>
            <span class="flex min-w-0 flex-col">
              <span class="text-caption font-medium text-ink">{{ store.photo ? copy.new.photo.change : copy.new.photo.choose }}</span>
              <span class="text-meta text-ink-faint">{{ copy.new.photo.optional }}</span>
            </span>
          </button>

          <div class="flex min-w-0 flex-col">
            <div class="flex items-center justify-between gap-sm">
              <label for="community-new-title" class="eyebrow">{{ copy.new.titleLabel }}</label>
              <span class="figures shrink-0 text-meta text-ink-faint" aria-hidden="true" data-testid="communityNew.titleCounter">
                {{ copy.new.titleCounter([...store.title].length) }}
              </span>
            </div>
            <input
              id="community-new-title"
              v-model="store.title"
              :placeholder="copy.new.titlePlaceholder"
              :maxlength="COMMUNITY_TITLE_MAX"
              required
              autocomplete="off"
              enterkeyhint="done"
              :aria-invalid="titleError ? true : undefined"
              :aria-describedby="titleError ? 'community-new-title-error' : undefined"
              class="min-h-(--size-touch) w-full border-b-(length:--stroke-rule) bg-transparent pb-xxs pt-xs font-serif text-large-title text-ink caret-accent outline-none transition-colors duration-(--duration-quick) ease-standard placeholder:text-ink-faint"
              :class="titleError ? 'border-error' : 'border-hairline-strong focus:border-accent'"
              data-testid="communityNew.title"
            />
            <p v-if="titleError" id="community-new-title-error" class="mt-xs text-footnote text-error" data-testid="communityNew.titleError">
              {{ titleError }}
            </p>
          </div>
        </div>

        <UiButton v-if="store.photo" tone="quiet" size="md" data-testid="communityNew.photoRemove" @click="store.setPhoto(null)">
          {{ copy.new.photo.remove }}
        </UiButton>
        <p v-if="photoError" class="text-caption text-error" role="alert">{{ photoError }}</p>

        <GroupMemberSearch
          ref="heading"
          v-model="store.picked"
          :options="store.options"
          :loading="store.optionsLoading"
          :error="store.optionsError"
          :min="0"
          :max="store.maxPicked"
          :heading="copy.new.members.heading"
          :tag="copy.new.members.optional"
          :labels="pickerLabels"
          testid="communityNew"
          @retry="store.reload()"
        />

        <div class="flex flex-col gap-xs">
          <div class="flex items-center justify-between gap-sm">
            <label for="community-new-description" class="flex min-w-0 items-baseline gap-xs">
              <span class="eyebrow">{{ copy.new.descriptionLabel }}</span>
              <span class="text-footnote text-ink-faint">{{ copy.new.descriptionHint }}</span>
            </label>
            <span class="figures shrink-0 text-meta text-ink-faint" aria-hidden="true" data-testid="communityNew.descriptionCounter">
              {{ copy.new.descriptionCounter([...store.description].length) }}
            </span>
          </div>
          <div
            class="flex flex-col gap-xs rounded-md bg-fill px-inset pt-sm pb-sm transition-shadow"
            :class="descriptionError ? 'shadow-[inset_0_0_0_var(--stroke-rule)_var(--color-error)]' : descriptionFocused ? 'shadow-[inset_0_0_0_var(--stroke-rule)_var(--color-accent)]' : 'edge-faint'"
          >
            <textarea
              id="community-new-description"
              v-model="store.description"
              :placeholder="copy.new.descriptionPlaceholder"
              :maxlength="COMMUNITY_DESCRIPTION_MAX"
              rows="3"
              :aria-invalid="descriptionError ? true : undefined"
              :aria-describedby="descriptionError ? 'community-new-description-error' : undefined"
              class="w-full resize-none bg-transparent text-body text-ink caret-accent outline-none placeholder:text-ink-faint"
              data-testid="communityNew.description"
              @focus="descriptionFocused = true"
              @blur="descriptionFocused = false"
            />
          </div>
          <p v-if="descriptionError" id="community-new-description-error" class="text-footnote text-error" data-testid="communityNew.descriptionError">{{ descriptionError }}</p>
        </div>

        <ErrorBanner v-if="store.error" data-testid="communityNew.error">{{ store.error }}</ErrorBanner>
      </div>

      <div class="sticky bottom-0 z-10 -mx-ml -mb-md mt-auto border-t border-hairline bg-surface-sheet px-ml pt-sm pb-md">
        <div class="flex items-center gap-sm">
          <UiButton
            tone="secondary"
            size="lg"
            class="flex-1"
            :disabled="store.busy"
            data-testid="communityNew.emptyStart"
            @click="startEmpty"
          >
            {{ copy.new.emptyStart }}
          </UiButton>
          <UiButton size="lg" class="flex-2" :disabled="!store.canCreate" data-testid="communityNew.submit" @click="submit">
            {{ copy.new.submit }}
          </UiButton>
        </div>
      </div>
    </div>
  </UiSheet>

  <PhotoChoose
    ref="choose"
    shape="round"
    :output="1024"
    :title="copy.new.photo.cropTitle"
    :hint="copy.new.photo.cropHint"
    testid="communityNew.photoChoose"
    @picked="(photo) => ((photoError = null), store.setPhoto(photo))"
    @unreadable="(message) => (photoError = message)"
  />
</template>
