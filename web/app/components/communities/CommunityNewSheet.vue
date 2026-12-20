<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { communities as copy } from '~/copy/communities'
import { COMMUNITY_DESCRIPTION_MAX, COMMUNITY_TITLE_MAX, descriptionValid } from '~/data/communities'
import { titleValid } from '~/data/groupManage'
import { useCommunityNewStore } from '~/stores/communityNew'

// „Neue Community“ (docs/plans/chat-list-and-communities.md, C2; mock C5): one sheet, no steps. Title (1–60),
// description (1–200 with counter), an optional picture (cropped round, uploaded after the community exists) and
// optional initial members (0–199, everyone `addable_members()` returns; „Leer starten“ creates with none). State and
// the calls are `stores/communityNew.ts`; this renders them and opens the new chat on success.
const store = useCommunityNewStore()
const choose = useTemplateRef<{ choose: () => void }>('choose')
const photoError = ref<string | null>(null)

const sheetOpen = computed({
  get: () => store.open,
  set: (value: boolean) => {
    if (value) store.open = true
    else store.hide()
  },
})

const titleError = computed(() => (store.title.length > 0 && !titleValid(store.title) ? copy.new.titleInvalid : null))
const descriptionError = computed(() =>
  store.description.length > 0 && !descriptionValid(store.description) ? copy.new.descriptionInvalid : null,
)

watch(
  () => store.open,
  (isOpen) => {
    if (!isOpen) photoError.value = null
  },
)

async function submit() {
  const id = await store.create()
  if (id) await navigateTo(`/friends/${id}`)
}

async function startEmpty() {
  store.picked = []
  if (store.canCreate) await submit()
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
      <p class="figures text-footnote text-ink-faint" aria-hidden="true" data-testid="communityNew.titleCounter">{{ copy.new.titleCounter([...store.title].length) }}</p>

      <UiTextArea
        id="community-new-description"
        v-model="store.description"
        :label="copy.new.descriptionLabel"
        :hint="copy.new.descriptionHint"
        :placeholder="copy.new.descriptionPlaceholder"
        :maxlength="COMMUNITY_DESCRIPTION_MAX"
        rows="2"
        :error="descriptionError"
        error-testid="communityNew.descriptionError"
        data-testid="communityNew.description"
      />
      <p class="figures -mt-sm text-right text-footnote text-ink-faint" aria-hidden="true" data-testid="communityNew.descriptionCounter">
        {{ copy.new.descriptionCounter([...store.description].length) }}
      </p>

      <div class="flex flex-col gap-xs">
        <button
          type="button"
          class="flex min-h-(--size-touch) items-center gap-ms text-left"
          :aria-label="store.photo ? copy.new.photo.change : copy.new.photo.choose"
          data-testid="communityNew.photo"
          @click="choose?.choose()"
        >
          <span class="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-pill bg-fill text-ink-muted edge-faint">
            <img v-if="store.photoUrl" :src="store.photoUrl" alt="" class="size-full object-cover" data-testid="communityNew.photoPreview" />
            <UiIcon v-else name="plus" :size="24" aria-hidden="true" />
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
