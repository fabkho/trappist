<script setup lang="ts">
import { genreNames } from '~/copy/genres'
import { shell } from '~/copy/shell'
import { wizardCopy } from '~/copy/wizard'
import { ageFrom, BOOK_TITLE_MAX } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useThemeStore } from '~/stores/theme'
import { useWizardStore } from '~/stores/wizard'
import type { BookSuggestion } from '~/data/bookSearch'
import BookSearchPalette from '~/components/wizard/BookSearchPalette.vue'
import type { ChosenHow } from '~/components/wizard/chosen'
import { departureOf, flyOntoShelf, shelfPlaces } from '~/components/profile/shelfFlight'
import { profileGaps } from '~/components/shell/missing'
import { editLink, isEditRow, rowOfRefusal } from '~/data/profileEdit'
import { profileEditCopy } from '~/copy/profileEdit'

definePageMeta({ layout: 'tabs' })
useHead({ title: shell.profile.heading })

// Mein Profil (layout C): a tab of its own (no avatar in a header), Libellus' Profile. The
// head of the owner's option 4 (ProfileHead: her face, name, age · town, her emojis, her
// words), the same body the member sheet draws (ProfileBody: the facts, her books on one
// shelf, her screens, Hat mir nicht gefallen), and at the end the account the way Libellus keeps it:
// Bearbeiten, Einstellungen and the theme. Her weekends come with the profile (the ones her
// invite codes and the Orga gave her); the host's are one line (she is at every weekend).
const store = useProfileStore()
const p = computed(() => store.profile)

// Edits go to the save queue and the profile shows them at once (Profil
// bearbeiten never waits). Whatever the database answers later lands here:
// a refusal as a banner that leads back to the section, no connection as the
// calm line that it will be saved once she is back online.
const wizard = useWizardStore()
const refusal = computed(() => (p.value?.isComplete ? wizard.editRefusal : null))
/** The row of Profil bearbeiten the refused write belongs to: its link reopens that row's sheet. */
const refusalRow = computed(() => (refusal.value ? rowOfRefusal(refusal.value.step, refusal.value.field) : null))
const saving = computed(() => (p.value?.isComplete && wizard.offline ? wizardCopy.saving.offline : ''))

/** What a complete profile still lacks of photo, genres, Lieblingsbücher and words: the card „Profil vervollständigen“. */
const gaps = computed(() => profileGaps(p.value))

const volumes = computed(() => (p.value?.weekends ?? []).map((w) => w.volume))

/** The mono line under her name: her age, her birthday (day and month, like the others see it), her town. */
const age = computed(() => (p.value?.birthDate ? ageFrom(p.value.birthDate) : null))
const birthday = computed(() => p.value?.birthDate?.slice(5) ?? null)

const genres = computed(() => genreNames(p.value?.genres ?? [], p.value?.genreOther))

// A „+“ on her shelf (a complete profile): the book search opens right here, and the book she picks
// joins that list at once (`addBook`: the same write as Profil bearbeiten, shown before the database
// has it, put back with the banner above if refused), its cover flying from the palette into its place
// (shelfFlight.ts). An incomplete profile's „+“ leads to the wizard instead.
const addingTo = ref<'top' | 'sub' | null>(null)
const addOpen = computed({
  get: () => addingTo.value !== null,
  set: (open: boolean) => {
    if (!open) addingTo.value = null
  },
})
/** The place the search fills, 1-based, for its name ("Buch 2 suchen"). */
const addPlace = computed(() => {
  const list = addingTo.value === 'sub' ? (p.value?.more.subBooks ?? []) : (p.value?.topBooks ?? [])
  return list.length + 1
})

/** The shelf of the Lieblingsbücher or of the SuB-Leichen (ProfileBody). */
const shelf = (list: 'top' | 'sub') => document.querySelector(`[data-testid="profile.${list}Shelf"]`)

async function addToShelf(book: { title: string; author: string | null; coverSource: string | null; isbn?: string | null; blurb?: string | null }, how: ChosenHow) {
  const list = addingTo.value
  if (!list) return
  const from = departureOf(how.cover)
  const before = shelfPlaces(shelf(list))
  const saved = wizard.addBook(list, book)
  if (saved.error) return
  await nextTick()
  // The place is named by the title as the shelf shows it (addBook folds and cuts it the same way).
  flyOntoShelf(shelf(list), `${list}-${book.title.replace(/\s+/g, ' ').trim().slice(0, BOOK_TITLE_MAX)}`, before, from)
}

function picked(book: BookSuggestion, how: ChosenHow) {
  void addToShelf({ title: book.title, author: book.author || null, coverSource: book.cover, isbn: book.isbn, blurb: book.blurb }, how)
}

function typed(title: string, how: ChosenHow) {
  void addToShelf({ title, author: null, coverSource: null }, how)
}

// The theme switch: on is Papier, off is Blau, the default (stores/theme.ts keeps it on
// this device).
const theme = useThemeStore()
const papier = computed({
  get: () => theme.theme === 'papier',
  set: (on: boolean) => theme.set(on ? 'papier' : 'blau'),
})
</script>

<template>
  <div>
    <div v-if="p" class="flex flex-col">
      <!-- The head (the owner's option 4): her face, name, age · town, her emojis, her words. A tab
           page owns its top (layouts/tabs.vue): the head clears the status bar itself. -->
      <section class="bar-top px-md" data-testid="profile.head">
        <ProfileHead
          :member-id="p.id"
          :name="p.name ?? shell.profile.unnamed"
          :photo="p.avatarUrl"
          :job="p.job"
          :age="age"
          :birthday="birthday"
          :city="p.city"
          :city2="p.city2"
          :emojis="p.more?.emojis ?? []"
          :about="p.bio"
          heading="h1"
          testid="profile"
        >
          <!-- An admin who hid her profile (Einstellungen): members do not see her. -->
          <NuxtLink
            v-if="p.isHidden"
            to="/profil/einstellungen"
            class="mt-xs inline-flex min-h-(--size-touch) items-center gap-xs text-caption text-ink-faint"
            data-testid="profile.hidden"
          >
            <UiIcon name="eyeOff" :size="15" />
            {{ shell.profile.hidden }}
          </NuxtLink>
        </ProfileHead>
      </section>

      <div class="flex flex-col gap-xl pt-xl">
        <div v-if="refusal" class="flex flex-col gap-xs" data-testid="profile.refusal">
          <ErrorBanner data-testid="profile.refusalSentence">{{ refusal.error }}</ErrorBanner>
          <div class="flex items-center gap-md">
            <NuxtLink
              :to="editLink(refusalRow && isEditRow(refusalRow) ? refusalRow : undefined)"
              class="inline-flex min-h-(--size-touch) items-center text-body text-accent-ink"
              data-testid="profile.refusalGo"
            >
              {{ wizardCopy.saving.refusedGo(profileEditCopy.rows[refusalRow ?? 'name']) }}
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

        <ProfileCompletion v-if="p.isComplete && gaps.length > 0" :gaps="gaps" />

        <section
          v-if="!p.isComplete"
          class="flex flex-col items-start gap-ms rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
          data-testid="profile.unfinished"
        >
          <h2 class="book-title text-callout">{{ shell.profile.incomplete.title }}</h2>
          <p class="text-subhead text-ink-muted">{{ shell.profile.incomplete.text }}</p>
          <UiButton size="md" data-testid="profile.finish" @click="navigateTo('/profil/assistent')">
            {{ shell.locked.finish }}
          </UiButton>
        </section>

        <ProfileBody
          :volumes="volumes"
          :host="p.isHost"
          :genres="genres"
          :hate="p.hateBooks"
          :top="p.topBooks"
          :about="p.bio"
          :more="p.more"
          :handles="p.handles"
          own
          with-head
          :add-top="p.isComplete ? 'search' : 'link'"
          @add="(list) => (addingTo = list)"
        />
        <BookSearchPalette
          v-model:open="addOpen"
          initial=""
          :index="addPlace"
          testid="profile.addBook"
          @pick="picked"
          @typed="typed"
        />

        <!-- The account at the end, as Libellus keeps it: Bearbeiten, Einstellungen, and the theme as
             Libellus' Dark mode row, only the other way round: Blau (Bookretreats' own
             colours) is what she sees, the switch turns Papier, Libellus' light room, on.
             Only colours change, never the layout (utils/theme.ts). -->
        <section aria-labelledby="profile-account">
          <div class="flex h-(--size-touch) items-center">
            <h2 id="profile-account" class="eyebrow">{{ shell.profile.account }}</h2>
          </div>
          <UiRowGroup>
            <UiRow v-if="p.isComplete" to="/profil/bearbeiten" icon="pencil" :label="shell.profile.edit" chevron data-testid="profile.edit" />
            <UiRow to="/profil/einstellungen" icon="gear" :label="shell.profile.settings" chevron data-testid="profile.settings" />
            <UiSwitchRow v-model="papier" icon="drop" :label="shell.profile.themePapier" testid="profile.theme" />
          </UiRowGroup>
        </section>
      </div>
    </div>

    <div v-else class="flex flex-col gap-md pt-xl">
      <ErrorBanner data-testid="profile.error">{{ shell.loadFailed.banner }}</ErrorBanner>
      <UiButton tone="secondary" size="md" data-testid="profile.retry" @click="store.load()">
        {{ shell.loadFailed.retry }}
      </UiButton>
    </div>
  </div>
</template>
