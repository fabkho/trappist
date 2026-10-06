<script setup lang="ts">
import { genreNames } from '~/copy/genres'
import { shell } from '~/copy/shell'
import { wizardCopy as copy } from '~/copy/wizard'
import { ageFrom } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'

/**
 * The end of the wizard: one of the two places the bow is allowed
 * (docs/DESIGN.md §6). It shows what her answers became — her own card, the
 * way the others will see it — and opens the map (SPEC.md §4.1 U5). The page
 * reloads the profile before it shows this, so the gate is already open.
 */
const emit = defineEmits<{ toMap: [] }>()

const profileStore = useProfileStore()
const wizard = useWizardStore()
const me = computed(() => profileStore.profile)

onMounted(() => {
  if (!wizard.weekendsLoaded) wizard.loadWeekends()
})

const weekendTitles = computed(() => {
  const ids = new Set(me.value?.weekendIds ?? [])
  return wizard.weekends.filter((weekend) => ids.has(weekend.id)).map((weekend) => weekend.title)
})

const genres = computed(() => genreNames(me.value?.genres ?? [], me.value?.genreOther))

const ageCity = computed(() =>
  me.value?.birthDate && me.value.city
    ? copy.done.ageCity(ageFrom(me.value.birthDate), me.value.city)
    : '',
)
</script>

<template>
  <main class="screen-inset flex min-h-dvh flex-col bg-surface" data-testid="wizardDone.screen">
    <div class="flex flex-1 flex-col justify-center gap-xl py-lg">
      <header class="flex flex-col items-center gap-sm text-center">
        <BowMark :size="36" />
        <h1
          class="font-serif text-title font-medium text-ink italic"
          data-testid="wizardDone.title"
        >
          {{ copy.done.title }}
        </h1>
        <p class="text-body text-balance text-ink-muted">{{ copy.done.lead }}</p>
      </header>

      <!-- Her own card, as the others will see it. -->
      <AppCard v-if="me" data-testid="wizardDone.card">
        <div class="flex items-center gap-md">
          <AppAvatar
            :member-id="me.id"
            :name="me.name ?? ''"
            :city="me.city ?? undefined"
            :photo="me.avatarUrl ?? undefined"
            size="lg"
          />
          <div class="min-w-0">
            <p
              class="truncate font-serif text-heading font-medium text-ink italic"
              data-testid="wizardDone.name"
            >
              {{ me.name }}
            </p>
            <p class="text-label text-ink-muted tabular-nums" data-testid="wizardDone.ageCity">
              {{ ageCity }}
            </p>
          </div>
        </div>

        <div class="my-md border-t-(length:--stroke-hairline) border-outline/50" />

        <template v-if="me.isHost">
          <SectionLabel>{{ copy.done.weekends }}</SectionLabel>
          <p class="mt-sm text-body text-ink-muted" data-testid="wizardDone.weekendsHost">{{ shell.profile.weekendsHost }}</p>
        </template>
        <template v-else-if="weekendTitles.length">
          <SectionLabel>{{ copy.done.weekends }}</SectionLabel>
          <SparkleList class="mt-sm">
            <SparkleItem v-for="title in weekendTitles" :key="title">{{ title }}</SparkleItem>
          </SparkleList>
        </template>

        <template v-if="genres.length">
          <SectionLabel class="mt-md">{{ copy.done.genres }}</SectionLabel>
          <SparkleList class="mt-sm" data-testid="wizardDone.genres">
            <SparkleItem v-for="name in genres" :key="name" data-testid="wizardDone.genre">{{ name }}</SparkleItem>
          </SparkleList>
        </template>
      </AppCard>

      <PushOfferCard place="done" />
    </div>

    <footer class="pt-md">
      <AppButton data-testid="wizardDone.toMap" @click="emit('toMap')">{{
        copy.done.toMap
      }}</AppButton>
    </footer>
  </main>
</template>
