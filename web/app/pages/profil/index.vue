<script setup lang="ts">
import { genreNames } from '~/copy/genres'
import { shell } from '~/copy/shell'
import { wizardCopy } from '~/copy/wizard'
import { ageFrom } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useThemeStore } from '~/stores/theme'
import { useWizardStore } from '~/stores/wizard'

definePageMeta({ layout: 'tabs', pageTransition: { name: 'tab', mode: 'out-in' } })
useHead({ title: shell.profile.heading })

// Mein Profil, "Kacheln" (docs/DESIGN.md §7). Her weekends come with the profile
// (the ones her invite codes and the Orga gave her). The host's weekends part is
// one line instead (she is at every weekend).
const store = useProfileStore()
const p = computed(() => store.profile)

// Edits go to the save queue and the profile shows them at once (Profil
// bearbeiten never waits). Whatever the database answers later lands here:
// a refusal as a banner that leads back to the section, no connection as the
// calm line that it will be saved once she is back online.
const wizard = useWizardStore()
const refusal = computed(() => (p.value?.isComplete ? wizard.editRefusal : null))
const saving = computed(() => (p.value?.isComplete && wizard.offline ? wizardCopy.saving.offline : ''))

const weekendTitles = computed(() => (p.value?.weekends ?? []).map((w) => w.title))

const meta = computed(() => {
  const parts = [
    p.value?.birthDate ? String(ageFrom(p.value.birthDate)) : null,
    p.value?.city ?? null,
  ].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
})

const genres = computed(() => genreNames(p.value?.genres ?? [], p.value?.genreOther))

// The theme switch: on is Blau, off is Papier (stores/theme.ts keeps it on this device).
const theme = useThemeStore()
const blau = computed({
  get: () => theme.theme === 'blau',
  set: (on: boolean) => theme.set(on ? 'blau' : 'papier'),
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

      <!-- An admin who hid her profile (Einstellungen): members do not see her. -->
      <NuxtLink
        v-if="p.isHidden"
        to="/profil/einstellungen"
        class="inline-flex min-h-(--size-touch) items-center gap-xs self-center rounded-pill px-md text-caption text-ink-muted focus-visible:outline-2 focus-visible:outline-accent"
        data-testid="profile.hidden"
      >
        <SettingsIcon name="eyeOff" size="sm" />
        {{ shell.profile.hidden }}
      </NuxtLink>

      <div v-if="refusal" class="flex flex-col gap-xs" data-testid="profile.refusal">
        <ErrorBanner data-testid="profile.refusalSentence">{{ refusal.error }}</ErrorBanner>
        <div class="flex items-center gap-md">
          <NuxtLink
            :to="`/profil/bearbeiten/${refusal.step}`"
            class="inline-flex min-h-(--size-touch) items-center text-body text-accent focus-visible:outline-2 focus-visible:outline-accent"
            data-testid="profile.refusalGo"
          >
            {{ wizardCopy.saving.refusedGo(wizardCopy.edit.sections[refusal.step]) }}
          </NuxtLink>
          <button
            type="button"
            class="inline-flex min-h-(--size-touch) items-center text-body text-ink-muted focus-visible:outline-2 focus-visible:outline-accent"
            data-testid="profile.refusalDismiss"
            @click="wizard.dismissRefusal(refusal.step)"
          >
            {{ shell.profile.refusedDismiss }}
          </button>
        </div>
      </div>

      <p
        v-if="saving"
        class="text-center text-caption text-ink-muted"
        role="status"
        data-testid="profile.saving"
      >
        {{ saving }}
      </p>

      <AppTile v-if="!p.isComplete" tone="accent" data-testid="profile.unfinished">
        <h2 class="font-serif text-heading font-medium italic">{{ shell.profile.incomplete.title }}</h2>
        <p class="mt-xs text-body text-on-accent-soft">{{ shell.profile.incomplete.text }}</p>
        <div class="mt-md">
          <AppButton data-testid="profile.finish" @click="navigateTo('/profil/assistent')">
            {{ shell.locked.finish }}
          </AppButton>
        </div>
      </AppTile>

      <ProfileBody
        layout="kacheln"
        :weekends="weekendTitles"
        :host="p.isHost"
        :genres="genres"
        :hate="p.hateBooks"
        :top="p.topBooks"
        :about="p.bio"
        :more="p.more"
        :handles="p.handles"
        own
      />

      <!-- The account at the end, as Libellus keeps it (layout C): Einstellungen, and the theme as
           Libellus' Dark mode row: Papier (Libellus' light) or Blau (Bookretreats' own colours).
           Only colours change, never the layout (utils/theme.ts). -->
      <section class="mt-sm" aria-labelledby="profile-account">
        <div class="flex h-(--size-touch) items-center">
          <h2 id="profile-account" class="eyebrow">{{ shell.profile.account }}</h2>
        </div>
        <UiRowGroup>
          <UiRow to="/profil/einstellungen" icon="gear" :label="shell.profile.settings" chevron data-testid="profile.settings" />
          <UiSwitchRow v-model="blau" icon="drop" :label="shell.profile.themeBlau" testid="profile.theme" />
        </UiRowGroup>
      </section>
    </div>

    <div v-else class="flex flex-col gap-md">
      <ErrorBanner data-testid="profile.error">{{ shell.loadFailed.banner }}</ErrorBanner>
      <AppButton tone="secondary" data-testid="profile.retry" @click="store.load()">
        {{ shell.loadFailed.retry }}
      </AppButton>
    </div>
  </div>
</template>
