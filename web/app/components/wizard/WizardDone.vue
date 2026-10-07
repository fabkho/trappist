<script setup lang="ts">
import { genreNames } from '~/copy/genres'
import { wizardCopy as copy } from '~/copy/wizard'
import { ageFrom } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'

/**
 * The end of the wizard (the owner's direction B, docs/design-sketches/assistent): the sheet
 * of the steps is gone and her profile stands there whole, as the others will see it — the
 * head and the body Mein Profil and the member sheet draw (ProfileHead, ProfileBody). Under
 * it the one gentle question about notifications (PushOfferCard) and the way to the map
 * (SPEC.md §4.1 U5). The page reloads the profile before it shows this, so the gate is open.
 */
const emit = defineEmits<{ toMap: [] }>()

const profileStore = useProfileStore()
const me = computed(() => profileStore.profile)

const weekendTitles = computed(() => (me.value?.weekends ?? []).map((w) => w.title))
const genres = computed(() => genreNames(me.value?.genres ?? [], me.value?.genreOther))
const meta = computed(() => {
  const parts = [me.value?.birthDate ? String(ageFrom(me.value.birthDate)) : null, me.value?.city ?? null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
})
</script>

<template>
  <main class="safe-x flex h-dvh flex-col bg-surface" data-testid="wizardDone.screen">
    <div class="flex-1 overflow-y-auto">
      <div class="bar-top px-screen pb-xl">
        <header class="flex flex-col items-center gap-xxs pt-lg text-center">
          <h1 class="eyebrow text-accent-ink" data-testid="wizardDone.title">{{ copy.done.title }}</h1>
          <p class="text-caption text-ink-muted">{{ copy.done.seen }}</p>
        </header>

        <!-- Her profile, whole, as the others will see it. -->
        <div v-if="me" class="mt-xl flex flex-col gap-xl" data-testid="wizardDone.card">
          <ProfileHead
            :member-id="me.id"
            :name="me.name"
            :photo="me.avatarUrl"
            :meta="meta"
            :emojis="me.more?.emojis ?? []"
            :about="me.bio"
            testid="wizardDone"
          />
          <ProfileBody
            :weekends="weekendTitles"
            :host="me.isHost"
            :genres="genres"
            :hate="me.hateBooks"
            :top="me.topBooks"
            :about="me.bio"
            :more="me.more"
            :handles="me.handles"
            own
            with-head
            add-top="none"
          />
        </div>
      </div>
    </div>

    <!-- The way on: what the map holds now, the question about notifications, the map. -->
    <footer class="shrink-0 border-t-(length:--stroke-hairline) border-hairline bg-surface px-screen pt-md pb-[max(var(--safe-area-bottom),var(--spacing-md))]">
      <p class="text-center text-caption text-balance text-ink-muted">{{ copy.done.lead }}</p>
      <PushOfferCard place="done" class="mt-md" />
      <UiButton block class="mt-md" data-testid="wizardDone.toMap" @click="emit('toMap')">{{ copy.done.toMap }}</UiButton>
    </footer>
  </main>
</template>
