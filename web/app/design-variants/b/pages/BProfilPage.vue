<script setup lang="ts">
import { computed } from 'vue'
import { genreNames } from '~/copy/genres'
import { shell } from '~/copy/shell'
import { wizardCopy } from '~/copy/wizard'
import { ageFrom } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import BHero from '../kit/BHero.vue'
import BRow from '../kit/BRow.vue'
import BProfileBody from '../profile/BProfileBody.vue'

// Mein Profil in language B (layout-sketches/b-2-profil.png): the hero is she herself as the
// others see her (face, name, her quote, Bearbeiten), then the same Regal as her sheet, and
// Einstellungen as the last row. The logic is pages/profil/index.vue's, unchanged.
useHead({ title: shell.profile.heading })

const store = useProfileStore()
const p = computed(() => store.profile)
const wizard = useWizardStore()
const refusal = computed(() => (p.value?.isComplete ? wizard.editRefusal : null))
const saving = computed(() => (p.value?.isComplete && wizard.offline ? wizardCopy.saving.offline : ''))
const weekendTitles = computed(() => (p.value?.weekends ?? []).map((w) => w.title))
const meta = computed(() => {
  const parts = [p.value?.birthDate ? String(ageFrom(p.value.birthDate)) : null, p.value?.city ?? null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
})
const genres = computed(() => genreNames(p.value?.genres ?? [], p.value?.genreOther))
</script>

<template>
  <div class="b-me">
    <h1 class="b-me__sr">{{ shell.profile.heading }}</h1>

    <template v-if="p">
      <p class="b-me__eyebrow">So sehen dich die anderen</p>
      <BHero :member-id="p.id" :name="p.name" data-testid="profile.head">
        <div class="b-me__who">
          <ProfileAvatar :member-id="p.id" :name="p.name" :photo="p.avatarUrl" />
          <div class="b-me__id">
            <h2 class="b-me__name" data-testid="profile.name">{{ p.name ?? shell.profile.unnamed }}</h2>
            <p v-if="meta" class="b-me__meta" data-testid="profile.meta">{{ meta }}</p>
            <NuxtLink
              v-if="p.isComplete"
              to="/profil/bearbeiten"
              :aria-label="shell.profile.editLabel"
              class="b-me__edit"
              data-testid="profile.edit"
            >
              <ShellIcon name="pencil" size="xs" />
              {{ shell.profile.edit }}
            </NuxtLink>
          </div>
        </div>
        <p v-if="p.bio" class="b-me__quote" data-testid="profile.about">{{ p.bio }}</p>
      </BHero>

      <NuxtLink v-if="p.isHidden" to="/profil/einstellungen" class="b-me__hidden" data-testid="profile.hidden">
        <SettingsIcon name="eyeOff" size="sm" />
        {{ shell.profile.hidden }}
      </NuxtLink>

      <div v-if="refusal" class="b-me__refusal" data-testid="profile.refusal">
        <ErrorBanner data-testid="profile.refusalSentence">{{ refusal.error }}</ErrorBanner>
        <NuxtLink :to="`/profil/bearbeiten/${refusal.step}`" class="b-me__link" data-testid="profile.refusalGo">
          {{ wizardCopy.saving.refusedGo(wizardCopy.edit.sections[refusal.step]) }}
        </NuxtLink>
      </div>

      <p v-if="saving" class="b-me__saving" role="status" data-testid="profile.saving">{{ saving }}</p>

      <AppTile v-if="!p.isComplete" tone="accent" data-testid="profile.unfinished">
        <h2 class="b-me__unfinished">{{ shell.profile.incomplete.title }}</h2>
        <p>{{ shell.profile.incomplete.text }}</p>
        <AppButton data-testid="profile.finish" @click="navigateTo('/profil/assistent')">{{ shell.locked.finish }}</AppButton>
      </AppTile>

      <div class="b-me__body">
        <BProfileBody
          :weekends="weekendTitles"
          :host="p.isHost"
          :genres="genres"
          :hate="p.hateBooks"
          :top="p.topBooks"
          :about="null"
          :more="p.more"
          :handles="p.handles"
          own
        />
      </div>

      <div class="b-me__settings">
        <BRow to="/profil/einstellungen" chevron last data-testid="profile.settings">
          <template #lead><ShellIcon name="gear" /></template>
          {{ shell.profile.settings }}
        </BRow>
      </div>
    </template>

    <div v-else class="b-me__error">
      <ErrorBanner data-testid="profile.error">{{ shell.loadFailed.banner }}</ErrorBanner>
      <AppButton tone="secondary" data-testid="profile.retry" @click="store.load()">{{ shell.loadFailed.retry }}</AppButton>
    </div>
  </div>
</template>

<style scoped>
.b-me__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
.b-me__eyebrow {
  margin: 0 0 var(--spacing-sm);
  font-size: var(--text-overline);
  line-height: var(--text-overline--line-height);
  font-weight: 600;
  letter-spacing: var(--tracking-overline);
  text-transform: uppercase;
  color: var(--color-ink-faint);
}
.b-me__who {
  display: flex;
  align-items: flex-start;
  gap: var(--spacing-md);
}
.b-me__id {
  min-width: 0;
  flex: 1;
}
.b-me__name {
  margin: 0;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-title);
  line-height: var(--text-title--line-height);
  overflow-wrap: anywhere;
}
.b-me__meta {
  margin: 0;
  font-size: var(--text-label);
  color: var(--color-ink-muted);
}
.b-me__edit {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-xs);
  min-height: 36px;
  margin-top: var(--spacing-sm);
  padding: 0 var(--spacing-md);
  border-radius: var(--radius-pill);
  background: var(--color-surface-low);
  font-size: var(--text-label);
  font-weight: 500;
  color: var(--color-ink);
  text-decoration: none;
}
.b-me__quote {
  margin: var(--spacing-md) 0 0;
  padding: 2px 0 2px var(--spacing-md);
  border-left: 3px solid var(--color-accent);
  font-family: var(--font-serif);
  font-size: var(--text-quote);
  line-height: var(--text-quote--line-height);
  color: var(--color-on-accent-soft);
}
.b-me__hidden {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-xs);
  min-height: var(--size-touch);
  font-size: var(--text-caption);
  color: var(--color-ink-muted);
  text-decoration: none;
}
.b-me__refusal,
.b-me__error {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-md);
}
.b-me__link {
  color: var(--color-accent);
}
.b-me__saving {
  text-align: center;
  font-size: var(--text-caption);
  color: var(--color-ink-muted);
}
.b-me__unfinished {
  font-family: var(--font-serif);
  font-style: italic;
  font-size: var(--text-heading);
}
.b-me__body {
  margin-top: var(--spacing-md);
}
.b-me__settings {
  margin-top: var(--spacing-lg);
  border-top: var(--stroke-hairline) solid color-mix(in oklab, var(--color-outline) 55%, transparent);
}
</style>
