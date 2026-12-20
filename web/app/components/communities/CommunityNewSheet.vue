<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { communities as copy } from '~/copy/communities'
import { COMMUNITY_DESCRIPTION_MAX, COMMUNITY_TITLE_MAX, descriptionValid } from '~/data/communities'
import { titleValid } from '~/data/groupManage'
import { useCommunityNewStore } from '~/stores/communityNew'

// „Neue Community“ (docs/plans/chat-list-and-communities.md, C2; mock C5): one sheet, no steps. Title (1–60),
// description (1–200, required per D4, with the counter inside the field bottom-left), an optional picture (dashed
// camera affordance; cropped round, uploaded after the community exists) and optional initial members (0–199,
// everyone `addable_members()` returns; „Leer starten“ creates with none). State and the calls are
// `stores/communityNew.ts`; this renders them and opens the new chat on success. „Leer starten“ validates first and
// keeps the picked members when the form is incomplete, surfacing the fields that need filling.
const store = useCommunityNewStore()
const choose = useTemplateRef<{ choose: () => void }>('choose')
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

watch(
  () => store.open,
  (isOpen) => {
    if (!isOpen) {
      photoError.value = null
      attempted.value = false
    }
  },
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
    <div class="flex flex-col gap-md pb-lg" data-testid="communityNew.body">
      <UiField
        id="community-new-title"
        v-model="store.title"
        :label="copy.new.titleLabel"
        :placeholder="copy.new.titlePlaceholder"
        :maxlength="COMMUNITY_TITLE_MAX"
        :error="titleError"
        error-testid="communityNew.titleError"
        autocomplete="off"
        enterkeyhint="done"
        data-testid="communityNew.title"
      />

      <div class="flex flex-col gap-xs">
        <label for="community-new-description" class="text-footnote text-ink-muted">
          {{ copy.new.descriptionLabel }}<span class="text-ink-faint"> · {{ copy.new.descriptionHint }}</span>
        </label>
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
          <span class="figures text-footnote text-ink-faint" aria-hidden="true" data-testid="communityNew.descriptionCounter">
            {{ copy.new.descriptionCounter([...store.description].length) }}
          </span>
        </div>
        <p v-if="descriptionError" id="community-new-description-error" class="text-footnote text-error" data-testid="communityNew.descriptionError">{{ descriptionError }}</p>
      </div>

      <div class="flex flex-col gap-xs">
        <button
          type="button"
          class="flex min-h-(--size-touch) items-center gap-ms text-left"
          :aria-label="store.photo ? copy.new.photo.change : copy.new.photo.choose"
          data-testid="communityNew.photo"
          @click="choose?.choose()"
        >
          <span class="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-pill border border-dashed border-hairline-strong text-ink-muted">
            <img v-if="store.photoUrl" :src="store.photoUrl" alt="" class="size-full object-cover" data-testid="communityNew.photoPreview" />
            <UiIcon v-else name="camera" :size="22" aria-hidden="true" />
          </span>
          <span class="flex flex-col">
            <span class="text-body">{{ store.photo ? copy.new.photo.change : copy.new.photo.choose }}</span>
            <span class="text-caption text-ink-faint">{{ copy.new.photo.optional }}</span>
          </span>
        </button>
        <UiButton v-if="store.photo" tone="quiet" size="md" data-testid="communityNew.photoRemove" @click="store.setPhoto(null)">{{ copy.new.photo.remove }}</UiButton>
        <p v-if="photoError" class="text-caption text-error" role="alert">{{ photoError }}</p>
      </div>

      <section class="flex flex-col gap-sm" aria-labelledby="community-new-members">
        <div class="flex items-center justify-between gap-sm">
          <h3 id="community-new-members" class="text-subhead font-medium">{{ copy.new.members.heading }}</h3>
          <span class="text-caption text-ink-faint">{{ copy.new.members.optional }}</span>
        </div>
        <p v-if="store.optionsLoading" role="status" class="text-subhead text-ink-muted" data-testid="communityNew.loading">{{ copy.new.members.loading }}</p>
        <div v-else-if="store.optionsError" class="flex flex-col gap-sm" data-testid="communityNew.optionsError">
          <ErrorBanner>{{ store.optionsError }}</ErrorBanner>
          <UiButton tone="secondary" size="md" data-testid="communityNew.retry" @click="store.reload()">{{ copy.new.members.retry }}</UiButton>
        </div>
        <p v-else-if="!store.options.length" class="text-subhead text-ink-muted" data-testid="communityNew.none">{{ copy.new.members.none }}</p>
        <template v-else>
          <GroupMemberPicker v-model="store.picked" :options="store.options" :min="0" :max="store.maxPicked" testid="communityNew.picker" />
          <p class="text-caption text-ink-faint" data-testid="communityNew.chosenCount">{{ copy.new.members.count(store.picked.length) }}</p>
        </template>
      </section>

      <ErrorBanner v-if="store.error" data-testid="communityNew.error">{{ store.error }}</ErrorBanner>

      <div class="flex items-center gap-sm">
        <UiButton tone="secondary" size="md" class="flex-1" :disabled="store.busy" data-testid="communityNew.emptyStart" @click="startEmpty">
          {{ copy.new.emptyStart }}
        </UiButton>
        <UiButton size="md" class="flex-1" :disabled="!store.canCreate" data-testid="communityNew.submit" @click="submit">
          {{ copy.new.submit }}
        </UiButton>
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
