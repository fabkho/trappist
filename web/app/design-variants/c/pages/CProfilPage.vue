<script setup lang="ts">
import { computed } from 'vue'
import { genreNames } from '~/copy/genres'
import { shell } from '~/copy/shell'
import { wizardCopy } from '~/copy/wizard'
import { ageFrom } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import CAmbient from '../ui/CAmbient.vue'
import CAvatar from '../ui/CAvatar.vue'
import CButton from '../ui/CButton.vue'
import CRow from '../ui/CRow.vue'
import CRowGroup from '../ui/CRowGroup.vue'
import CSwitch from '../ui/CSwitch.vue'
import { cTheme, setCTheme } from '../theme/theme'
import CProfileBody from '../profile/CProfileBody.vue'

// Mein Profil in layout C: Libellus' Profile (`pages/profile/index.vue`), as a tab of its own
// (the owner turned down Libellus' avatar in the header), lit by a cover — her first favourite
// book. Then B's hero (her face in a ring, her name, one mono
// line about her), her figures and her books as covers (CProfileBody, the same body the member
// sheet draws), and at the end the account rows the way Libellus keeps them: Bearbeiten,
// Einstellungen. Figures and covers, never sentences.
//
// The logic is pages/profil/index.vue's, unchanged.
useHead({ title: shell.profile.heading })

const store = useProfileStore()
const p = computed(() => store.profile)

// Edits go to the save queue and the profile shows them at once (Profil bearbeiten never waits).
const wizard = useWizardStore()
const refusal = computed(() => (p.value?.isComplete ? wizard.editRefusal : null))
const saving = computed(() => (p.value?.isComplete && wizard.offline ? wizardCopy.saving.offline : ''))

const blau = computed(() => cTheme.value === 'blau')
function toggleTheme() {
  setCTheme(blau.value ? 'papier' : 'blau')
}

const weekendTitles = computed(() => (p.value?.weekends ?? []).map((w) => w.title))
const genres = computed(() => genreNames(p.value?.genres ?? [], p.value?.genreOther))

/** The one mono line under her name: her age, her town, her reading language. */
const meta = computed(() => {
  const parts = [p.value?.birthDate ? `${ageFrom(p.value.birthDate)} Jahre` : null, p.value?.city ?? null].filter(Boolean)
  return parts.join(' · ')
})

/** The light of the page: her first favourite book's cloth, as a book page is lit by its cover. */
const light = computed(() => p.value?.topBooks[0]?.title ?? p.value?.name ?? null)

</script>

<template>
  <div class="relative min-h-dvh">
    <CAmbient :title="light" />
    <!-- A tab again (the owner): no back button, only the room of Libellus' controls row. -->
    <div class="bar-top"><div class="h-(--size-touch)" /></div>

    <div v-if="p" class="relative">
      <!-- The hero: her face in a ring, her name, one line, and the Library-style mono line. -->
      <section class="flex flex-col items-center px-xl pt-sm text-center" data-testid="profile.head">
        <CAvatar :member-id="p.id" :name="p.name" :photo="p.avatarUrl" size="xl" class="shadow-cover" />
        <h1 class="mt-md max-w-full truncate text-title" data-testid="profile.name">
          {{ p.name ?? shell.profile.unnamed }}
        </h1>
        <p v-if="meta" class="mt-xs text-body text-ink-muted" data-testid="profile.meta">{{ meta }}</p>
        <p class="eyebrow mt-sm">
          {{ p.topBooks.length }} Top · {{ p.more.subBooks.length }} SuB · {{ p.isHost ? 'alle' : p.weekends.length }}
          Wochenenden
        </p>
        <NuxtLink
          v-if="p.isHidden"
          to="/profil/einstellungen"
          class="mt-sm inline-flex min-h-(--size-touch) items-center gap-xs text-caption text-ink-faint"
          data-testid="profile.hidden"
        >
          {{ shell.profile.hidden }}
        </NuxtLink>
      </section>

      <div class="flex flex-col gap-xl px-screen pt-xl">
        <div v-if="refusal" class="flex flex-col gap-xs" data-testid="profile.refusal">
          <ErrorBanner data-testid="profile.refusalSentence">{{ refusal.error }}</ErrorBanner>
          <div class="flex items-center gap-md">
            <NuxtLink
              :to="`/profil/bearbeiten/${refusal.step}`"
              class="inline-flex min-h-(--size-touch) items-center text-body text-accent-ink"
              data-testid="profile.refusalGo"
            >
              {{ wizardCopy.saving.refusedGo(wizardCopy.edit.sections[refusal.step]) }}
            </NuxtLink>
            <button
              type="button"
              class="inline-flex min-h-(--size-touch) items-center text-body text-ink-muted"
              data-testid="profile.refusalDismiss"
              @click="wizard.dismissRefusal(refusal.step)"
            >
              {{ shell.profile.refusedDismiss }}
            </button>
          </div>
        </div>

        <p v-if="saving" class="text-center text-caption text-ink-muted" role="status" data-testid="profile.saving">
          {{ saving }}
        </p>

        <section
          v-if="!p.isComplete"
          class="flex flex-col items-start gap-ms rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
          data-testid="profile.unfinished"
        >
          <h2 class="book-title text-callout">{{ shell.profile.incomplete.title }}</h2>
          <p class="text-subhead text-ink-muted">{{ shell.profile.incomplete.text }}</p>
          <CButton size="md" data-testid="profile.finish" @click="navigateTo('/profil/assistent')">
            {{ shell.locked.finish }}
          </CButton>
        </section>

        <CProfileBody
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

        <!-- The account at the end, as Libellus keeps it. -->
        <section>
          <div class="flex h-(--size-touch) items-center">
            <h2 class="eyebrow">Konto</h2>
          </div>
          <CRowGroup>
            <CRow
              v-if="p.isComplete"
              to="/profil/bearbeiten"
              icon="pencil"
              :label="shell.profile.edit"
              chevron
              data-testid="profile.edit"
            />
            <CRow to="/profil/einstellungen" icon="gear" :label="shell.profile.settings" chevron data-testid="profile.settings" />
            <!-- The theme, as Libellus' Dark mode row: Papier (Libellus' light) or Blau (Bookretreats'
                 own colours). Only colours change, never the layout. -->
            <CRow as="button" role="switch" :aria-checked="blau" label="Blaues Theme" data-testid="profile.theme" @click="toggleTheme">
              <template #lead>
                <svg class="size-[18px] text-ink-faint" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3.5c3.6 4.1 5.6 7.3 5.6 9.9a5.6 5.6 0 0 1-11.2 0c0-2.6 2-5.8 5.6-9.9Z" />
                </svg>
              </template>
              <CSwitch :on="blau" />
            </CRow>
          </CRowGroup>
        </section>
      </div>
    </div>

    <div v-else class="relative flex flex-col gap-md px-screen pt-xl">
      <ErrorBanner data-testid="profile.error">{{ shell.loadFailed.banner }}</ErrorBanner>
      <CButton tone="secondary" size="md" data-testid="profile.retry" @click="store.load()">
        {{ shell.loadFailed.retry }}
      </CButton>
    </div>
  </div>
</template>
