<script setup lang="ts">
import { shell } from '~/copy/shell'
import { ageFrom } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'

definePageMeta({ layout: 'tabs', pageTransition: { name: 'tab', mode: 'out-in' } })
useHead({ title: shell.profile.heading })

// Mein Profil, "Kacheln" (docs/DESIGN.md §7). The weekends are stored as ids;
// the titles come from the list of weekends the wizard offers.
const store = useProfileStore()
const p = computed(() => store.profile)

const weekendTitles = ref<string[]>([])
const weekendsReady = ref(false)
const weekendsFailed = ref(false)

async function loadWeekends() {
  const result = await store.api()?.listActiveWeekends()
  weekendsFailed.value = !result || !!result.error
  const own = new Set(p.value?.weekendIds ?? [])
  weekendTitles.value = (result?.data ?? []).filter((w) => own.has(w.id)).map((w) => w.title)
  weekendsReady.value = true
}
onMounted(loadWeekends)

const meta = computed(() => {
  const parts = [
    p.value?.birthYear != null ? String(ageFrom(p.value.birthYear)) : null,
    p.value?.city ?? null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
})

const genre = computed(() => {
  const g = p.value?.genre
  if (!g) return null
  return g === 'andere' && p.value?.genreOther ? p.value.genreOther : shell.genres[g]
})
</script>

<template>
  <div>
    <h1 class="sr-only">{{ shell.profile.heading }}</h1>

    <div v-if="p" class="flex flex-col gap-sm">
      <ProfileHead
        :member-id="p.id"
        :name="p.name"
        :photo="p.avatarUrl"
        :meta="meta"
        :edit-to="p.isComplete ? '/profil/bearbeiten' : undefined"
      />

      <AppTile v-if="!p.isComplete" tone="accent" data-testid="profile.unfinished">
        <h2 class="font-serif text-heading font-medium italic">{{ shell.profile.incomplete.title }}</h2>
        <p class="mt-xs text-body text-on-accent-soft">{{ shell.profile.incomplete.text }}</p>
        <div class="mt-md">
          <AppButton data-testid="profile.finish" @click="navigateTo('/profil/assistent')">
            {{ shell.locked.finish }}
          </AppButton>
        </div>
      </AppTile>

      <ErrorBanner v-if="weekendsFailed" data-testid="profile.weekendsError">
        {{ shell.profile.weekendsLoadFailed }}
      </ErrorBanner>

      <ProfileBody
        v-if="weekendsReady"
        layout="kacheln"
        :weekends="weekendTitles"
        :genre="genre"
        :hate="p.hateBooks"
        :top="p.topBooks"
        :about="p.bio"
      />

      <NuxtLink
        to="/profil/einstellungen"
        class="block rounded-xl focus-visible:outline-2 focus-visible:outline-accent"
        data-testid="profile.settings"
      >
        <AppTile flush>
          <span class="flex min-h-(--size-row-min) items-center gap-md px-card">
            <span class="text-ink-muted"><ShellIcon name="gear" /></span>
            <span class="flex-1 text-body text-ink">{{ shell.profile.settings }}</span>
            <span class="text-ink-faint"><ShellIcon name="chevronRight" size="sm" /></span>
          </span>
        </AppTile>
      </NuxtLink>
    </div>

    <div v-else class="flex flex-col gap-md">
      <ErrorBanner data-testid="profile.error">{{ shell.loadFailed.banner }}</ErrorBanner>
      <AppButton tone="secondary" data-testid="profile.retry" @click="store.load()">
        {{ shell.loadFailed.retry }}
      </AppButton>
    </div>
  </div>
</template>
