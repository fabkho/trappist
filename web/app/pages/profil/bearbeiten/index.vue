<script setup lang="ts">
import { genreNames } from '~/copy/genres'
import { drinkNames, hobbyNames, PET_LABELS, readingFormatNames, subSizeShort } from '~/copy/more'
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { wizardCopy } from '~/copy/wizard'
import { checkAbout } from '~/data/checks'
import { initialsAvatar } from '~/data/initialsAvatar'
import { goodreadsLink, PET_NONE, PLATFORMS, READING_LANGUAGES, type Platform, type ReadingLanguage } from '~/data/more'
import {
  EDIT_GROUPS,
  groupOf,
  isEditRow,
  rowOfRefusal,
  type AnyRow,
  type EditGroup,
  type EditRow,
} from '~/data/profileEdit'
import type { Book } from '~/data/profile'
import { birthDateRange } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import { placeNames } from '~/utils/places'
import EditGroupSection from '~/components/profile-edit/EditGroup.vue'
import EditSheet from '~/components/profile-edit/EditSheet.vue'
import PlatformMark from '~/components/profile-edit/PlatformMark.vue'

/**
 * Profil bearbeiten as one page of settings rows (docs/DESIGN.md §7; Libellus' Profile → Account): a hero (her
 * face in a ring is the way to the photo, her name, her Beruf), then groups — an eyebrow over an inset
 * `UiRowGroup`, every field its own `UiRow` (icon, label, value, chevron). A row opens one `UiSheet` with just
 * that field (`EditSheet`); „Sichern“ checks it on the device, puts the write on the save queue and closes at
 * once, Cancel discards. What fits in a row is changed in it and saved on change: Geburtstag (the native date
 * picker over the row, `UiDateRow`) and Lesesprache (a compact segmented control). Nothing waits on the network;
 * a refusal comes later as a sentence under its group with a link that reopens the sheet, no connection as the
 * calm line that it will be saved. Only for a complete profile; an incomplete one is finished in the wizard
 * first. `?feld=<row>` opens a row's sheet (old links, the profile's „+“, the refusal's link). Back goes up to
 * the Profil.
 */
definePageMeta({
  layout: false,
  middleware: [
    async () => {
      const profileStore = useProfileStore()
      if (!(await profileStore.ensureLoaded())) return
      if (!profileStore.isComplete) return navigateTo('/profil/assistent', { replace: true })
    },
  ],
})
useHead({ title: copy.title })

const profileStore = useProfileStore()
const wizard = useWizardStore()
const route = useRoute()
const me = computed(() => profileStore.profile)

onMounted(() => void wizard.ensureReady())

// ------------------------------------------------------------------ the sheet

const sheetRow = ref<EditRow | null>(null)
/** What the sheet shows; stays while it slides away. */
const shownRow = ref<EditRow | null>(null)
const cycle = ref(0)
const sheetOpen = computed({
  get: () => sheetRow.value !== null,
  set: (open: boolean) => {
    if (!open) sheetRow.value = null
  },
})

function openRow(row: EditRow) {
  cycle.value += 1
  shownRow.value = row
  sheetRow.value = row
}

// `?feld=<row>` opens that row's sheet once, then leaves the address clean (a reload or Back does not reopen it).
watch(
  () => [route.query.feld, me.value?.id] as const,
  async ([feld, id]) => {
    if (!id || typeof feld !== 'string') return
    await navigateTo('/profil/bearbeiten', { replace: true })
    if (isEditRow(feld)) openRow(feld)
  },
  { immediate: true },
)

// ----------------------------------------------------------------- what rows say

const empty = copy.empty
const dateFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })
const dayMonthFormat = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' })
const atNoon = (iso: string) => new Date(`${iso}T12:00:00`)

const birthday = computed(() => me.value?.birthDate ?? '')
const birthdayText = computed(() => (birthday.value ? dateFormat.format(atNoon(birthday.value)) : undefined))
/** „12. März“ for the footnote, the day and month only others see (a no-break space keeps them together). */
const dayMonth = computed(() => (birthday.value ? dayMonthFormat.format(atNoon(birthday.value)).replace(' ', '\u00A0') : null))
const range = birthDateRange()

const genres = computed(() => genreNames(me.value?.genres ?? [], me.value?.genreOther).join(', '))
const drinks = computed(() => (me.value ? drinkNames(me.value.more).join(', ') : ''))
const hobbies = computed(() => (me.value ? hobbyNames(me.value.more).join(', ') : ''))
const emojis = computed(() => (me.value?.more.emojis ?? []).join(''))
const formats = computed(() => readingFormatNames(me.value?.more.readingFormats ?? []).join(', '))
const subSize = computed(() => (me.value ? subSizeShort(me.value.more) : ''))
/** Her animals as emojis, „Keine“ in words. */
const pets = computed(() =>
  (me.value?.more.pets ?? []).map((pet) => (pet === PET_NONE ? PET_LABELS.none.name : PET_LABELS[pet].emoji)).join(' '),
)

/** How many covers a row shows at its end; the number says the rest. */
const COVERS_SHOWN = 3
const shelves = computed<Record<'top' | 'hate' | 'sub', Book[]>>(() => ({
  top: me.value?.topBooks ?? [],
  hate: me.value?.hateBooks ?? [],
  sub: me.value?.more.subBooks ?? [],
}))
const shelfRows = ['top', 'hate', 'sub'] as const
const shelfIcon = { top: 'heart', hate: 'slash', sub: 'stack' } as const
const screens = computed(() => me.value?.more.screens ?? [])
/** Her Auto-Buy-Autor:innen, in her order. */
const authors = computed(() => me.value?.more.autobuyAuthors ?? [])
/** The city she would like to live in, and the book she recommends. */
const dreamCity = computed(() => me.value?.more.dreamCity ?? '')
const recommend = computed(() => me.value?.more.recommend ?? null)
const weekendCount = computed(() => me.value?.weekends.length ?? 0)

/** A platform's row value: her name there as @name, Goodreads' link as her name from it or a plain mark. */
function linkValue(platform: Platform): string {
  const value = me.value?.handles[platform]
  if (!value) return ''
  if (platform === 'fable' || platform === 'bookie') return 'Profil'
  if (platform !== 'goodreads') return `@${value}`
  const link = goodreadsLink(value)
  return link ? (link.name ?? 'Profil') : value
}
const platformRows = PLATFORMS

// ------------------------------------------------------------- in-row changes

/** Sentences of the device's own checks for the rows that change in place, filed like a refusal. */
const local = reactive<Partial<Record<AnyRow, string>>>({})

function setBirthday(day: string) {
  delete local.birthday
  // The picker was cleared: a birthday is required, nothing is sent, the row keeps hers.
  if (!day || day === birthday.value || !me.value) return
  const problem = checkAbout({ name: me.value.name, birthDate: day }).birthDate
  if (problem) {
    local.birthday = problem
    return
  }
  wizard.submitEdit('about', { ...wizard.formValues('about', 'edit'), birthDate: day })
}

const language = computed<ReadingLanguage | 'none'>({
  get: () => me.value?.more.readingLanguage ?? 'none',
  set: (key) => {
    if (key === 'none' || key === me.value?.more.readingLanguage) return
    wizard.submitEdit('more', { ...wizard.formValues('more', 'edit'), readingLanguage: key })
  },
})
const languageOptions = READING_LANGUAGES.map((value) => ({ value, label: copy.languageNames[value] }))

// ------------------------------------------------------------------- refusals

/** The refusals and device checks of each group, in the page's order. */
const refusals = computed(() => {
  const out: Record<EditGroup, { row: string; label: string; error: string; sheet: EditRow | null; step: string }[]> = {
    about: [],
    read: [],
    books: [],
    more: [],
    links: [],
  }
  for (const refused of wizard.editRefusals) {
    const row = rowOfRefusal(refused.step, refused.field)
    out[groupOf(row)].push({
      row,
      label: copy.rows[row],
      error: refused.error,
      sheet: isEditRow(row) ? row : null,
      step: refused.step,
    })
  }
  for (const [row, error] of Object.entries(local) as [AnyRow, string][]) {
    out[groupOf(row)].push({ row, label: copy.rows[row], error, sheet: null, step: `local:${row}` })
  }
  return out
})

function dismiss(step: string) {
  if (step.startsWith('local:')) delete local[step.slice(6) as AnyRow]
  else wizard.dismissRefusal(step as Parameters<typeof wizard.dismissRefusal>[0])
}

const saving = computed(() => (wizard.offline ? copy.offline : ''))

/** Back always leads up to the Profil: not by history, which after a sheet's address changes would not. */
function back() {
  void navigateTo('/profil')
}
</script>

<template>
  <main class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface">
    <UiTopBar :back-label="copy.back" back-testid="profileEdit.back" @back="back" />

    <!-- Her name is the h1 once she is loaded; before that (or when she could not be) the page's own. -->
    <h1 v-if="!me" class="sr-only">{{ copy.eyebrow }}</h1>

    <ErrorBanner v-if="profileStore.status === 'error'" class="mx-screen mt-lg" data-testid="profileEdit.loadError">
      {{ profileStore.error ?? wizardCopy.loadFailed }}
    </ErrorBanner>

    <template v-else-if="me">
      <!-- Libellus' Profile hero: her face in a ring (a tap changes the photo), her name, her Beruf, one mono line. -->
      <section class="flex flex-col items-center px-xl pt-sm text-center" data-testid="profileEdit.hero">
        <button
          type="button"
          class="inline-flex rounded-pill shadow-cover"
          data-testid="profileEdit.avatar"
          @click="openRow('photo')"
        >
          <MemberAvatar :member-id="me.id" :name="me.name" :photo="me.avatarUrl" size="xl" solid />
          <span class="sr-only">{{ wizardCopy.photo.avatarLabel(me.name ?? '') }}</span>
        </button>
        <h1 class="mt-md max-w-full truncate text-title" data-testid="profileEdit.heroName">{{ me.name }}</h1>
        <p v-if="me.job" class="mt-xs max-w-full truncate text-body text-ink-muted" data-testid="profileEdit.heroJob">{{ me.job }}</p>
        <p class="eyebrow mt-sm" data-testid="profileEdit.title">{{ copy.eyebrow }}</p>
      </section>

      <div class="flex flex-col gap-xl px-screen pt-xl pb-xxl">
        <p v-if="saving" class="text-center text-caption text-ink-muted" role="status" data-testid="profileEdit.saving">{{ saving }}</p>

        <!-- Über dich -->
        <EditGroupSection
          group="about"
          :footnote="copy.footnotes.about(dayMonth)"
          :refusals="refusals.about"
          @open="openRow"
          @dismiss="dismiss"
        >
          <UiRow as="button" icon="camera" :label="copy.rows.photo" chevron data-testid="profileEdit.photo" @click="openRow('photo')">
            <span class="text-ink-faint">{{ me.avatarUrl ? copy.photoSet : copy.photoNone }}</span>
          </UiRow>
          <UiRow as="button" icon="pencil" :label="copy.rows.name" chevron data-testid="profileEdit.name" @click="openRow('name')">
            <span class="truncate text-ink-muted">{{ me.name }}</span>
          </UiRow>
          <UiRow as="button" icon="person" :label="copy.rows.job" chevron data-testid="profileEdit.job" @click="openRow('job')">
            <span class="truncate" :class="me.job ? 'text-ink-muted' : 'text-ink-faint'">{{ me.job || empty }}</span>
          </UiRow>
          <UiDateRow
            :model-value="birthday"
            :label="copy.rows.birthday"
            icon="cake"
            :text="birthdayText"
            :min="range.earliest"
            :max="range.latest"
            :invalid="!!local.birthday"
            testid="profileEdit.birthday"
            @update:model-value="setBirthday"
          />
          <UiRow as="button" icon="map" :label="copy.rows.city" chevron data-testid="profileEdit.city" @click="openRow('city')">
            <span class="truncate text-ink-muted">{{ placeNames(me.city, me.city2) }}</span>
          </UiRow>
          <UiRow as="button" icon="globe" :label="copy.rows.dreamcity" chevron data-testid="profileEdit.dreamcity" @click="openRow('dreamcity')">
            <span class="truncate" :class="dreamCity ? 'text-ink-muted' : 'text-ink-faint'">{{ dreamCity || empty }}</span>
          </UiRow>
          <UiRow as="button" icon="quote" :label="copy.rows.bio" chevron data-testid="profileEdit.bio" @click="openRow('bio')">
            <span class="quote truncate" :class="me.bio ? 'text-ink-muted' : 'text-ink-faint'">{{ me.bio || empty }}</span>
          </UiRow>
        </EditGroupSection>

        <!-- Lesen -->
        <EditGroupSection group="read" :refusals="refusals.read" @open="openRow" @dismiss="dismiss">
          <UiRow as="button" icon="calendar" :label="copy.rows.weekends" chevron data-testid="profileEdit.weekends" @click="openRow('weekends')">
            <span v-if="me.isHost" class="text-ink-muted">{{ copy.volumesHost }}</span>
            <span v-else class="figures text-ink-muted">{{ weekendCount }}</span>
          </UiRow>
          <UiRow v-if="!me.isHost" as="button" icon="ticket" :label="copy.rows.invite" chevron data-testid="profileEdit.invite" @click="openRow('invite')" />
          <UiRow as="button" icon="star" :label="copy.rows.genres" chevron data-testid="profileEdit.genres" @click="openRow('genres')">
            <span class="truncate" :class="genres ? 'text-ink-muted' : 'text-ink-faint'">{{ genres || empty }}</span>
          </UiRow>
          <UiRow icon="translate" :label="copy.rows.language" data-testid="profileEdit.language">
            <template #trailing>
              <UiSegmented v-model="language" compact :options="languageOptions" :label="copy.language.label" testid="profileEdit.languageChoice">
                <template #option="{ option }">{{ copy.language[option.value as ReadingLanguage] }}</template>
              </UiSegmented>
            </template>
          </UiRow>
          <UiRow as="button" icon="ebook" :label="copy.rows.format" chevron data-testid="profileEdit.format" @click="openRow('format')">
            <span class="truncate" :class="formats ? 'text-ink-muted' : 'text-ink-faint'">{{ formats || empty }}</span>
          </UiRow>
        </EditGroupSection>

        <!-- Bücher -->
        <EditGroupSection group="books" :refusals="refusals.books" @open="openRow" @dismiss="dismiss">
          <UiRow
            v-for="list in shelfRows"
            :key="list"
            as="button"
            :icon="shelfIcon[list]"
            :label="copy.rows[list]"
            chevron
            :data-testid="`profileEdit.${list}`"
            @click="openRow(list)"
          >
            <span v-if="shelves[list].length" class="flex shrink-0 items-center gap-xxs" aria-hidden="true">
              <UiCover
                v-for="book in shelves[list].slice(0, COVERS_SHOWN)"
                :key="book.title"
                :title="book.title"
                :authors="book.author ? [book.author] : []"
                :src="book.cover ?? null"
                size="xxs"
                decorative
              />
            </span>
            <span class="figures text-caption" :class="shelves[list].length ? 'text-ink-muted' : 'text-ink-faint'" :data-testid="`profileEdit.${list}Count`">
              {{ shelves[list].length || empty }}
            </span>
          </UiRow>
          <UiRow as="button" icon="stack" :label="copy.rows.subsize" chevron data-testid="profileEdit.subsize" @click="openRow('subsize')">
            <span class="truncate" :class="subSize ? 'figures text-ink-muted' : 'text-ink-faint'">{{ subSize || empty }}</span>
          </UiRow>
          <UiRow as="button" icon="read" :label="copy.rows.autobuy" chevron data-testid="profileEdit.autobuy" @click="openRow('autobuy')">
            <span v-if="authors.length" class="flex shrink-0 items-center gap-xxs" aria-hidden="true">
              <UiAvatar
                v-for="author in authors.slice(0, COVERS_SHOWN)"
                :key="author.name"
                :initials="initialsAvatar(author.name).initials"
                size="xs"
              />
            </span>
            <span class="figures text-caption" :class="authors.length ? 'text-ink-muted' : 'text-ink-faint'" data-testid="profileEdit.autobuyCount">
              {{ authors.length || empty }}
            </span>
          </UiRow>
          <UiRow as="button" icon="library" :label="copy.rows.recommend" chevron data-testid="profileEdit.recommend" @click="openRow('recommend')">
            <span v-if="recommend" class="flex shrink-0 items-center gap-xxs" aria-hidden="true">
              <UiCover :title="recommend.title" :authors="recommend.author ? [recommend.author] : []" :src="recommend.cover" size="xxs" decorative />
            </span>
            <span class="truncate" :class="recommend ? 'text-ink-muted' : 'text-ink-faint'" data-testid="profileEdit.recommendValue">{{ recommend?.title || empty }}</span>
          </UiRow>
        </EditGroupSection>

        <!-- Mehr über dich -->
        <EditGroupSection group="more" :refusals="refusals.more" @open="openRow" @dismiss="dismiss">
          <UiRow as="button" icon="eye" :label="copy.rows.screens" chevron data-testid="profileEdit.screens" @click="openRow('screens')">
            <span v-if="screens.length" class="flex shrink-0 items-center gap-xxs" aria-hidden="true">
              <UiCover
                v-for="screen in screens.slice(0, COVERS_SHOWN)"
                :key="screen.title"
                :title="screen.title"
                :src="screen.cover"
                kind="screen"
                size="xxs"
                decorative
              />
            </span>
            <span class="figures text-caption" :class="screens.length ? 'text-ink-muted' : 'text-ink-faint'">{{ screens.length || empty }}</span>
          </UiRow>
          <UiRow as="button" icon="drop" :label="copy.rows.drinks" chevron data-testid="profileEdit.drinks" @click="openRow('drinks')">
            <span class="truncate" :class="drinks ? 'text-ink-muted' : 'text-ink-faint'">{{ drinks || empty }}</span>
          </UiRow>
          <UiRow as="button" icon="sun" :label="copy.rows.hobbies" chevron data-testid="profileEdit.hobbies" @click="openRow('hobbies')">
            <span class="truncate" :class="hobbies ? 'text-ink-muted' : 'text-ink-faint'">{{ hobbies || empty }}</span>
          </UiRow>
          <UiRow as="button" icon="paw" :label="copy.rows.pets" chevron data-testid="profileEdit.pets" @click="openRow('pets')">
            <span class="truncate" :class="pets ? 'text-ink-muted' : 'text-ink-faint'">{{ pets || empty }}</span>
          </UiRow>
          <UiRow as="button" icon="heart" :label="copy.rows.emojis" chevron data-testid="profileEdit.emojis" @click="openRow('emojis')">
            <span v-if="emojis" class="text-callout">{{ emojis }}</span>
            <span v-else class="text-ink-faint">{{ empty }}</span>
          </UiRow>
        </EditGroupSection>

        <!-- Externe Links -->
        <EditGroupSection group="links" :footnote="copy.footnotes.links" :refusals="refusals.links" @open="openRow" @dismiss="dismiss">
          <UiRow
            v-for="platform in platformRows"
            :key="platform"
            as="button"
            :label="copy.rows[platform]"
            chevron
            :data-testid="`profileEdit.${platform}`"
            @click="openRow(platform)"
          >
            <template #lead><PlatformMark :platform="platform" /></template>
            <span class="truncate" :class="linkValue(platform) ? 'text-ink-muted' : 'text-ink-faint'">{{ linkValue(platform) || empty }}</span>
          </UiRow>
        </EditGroupSection>
      </div>

      <EditSheet v-model:open="sheetOpen" :row="shownRow" :cycle="cycle" />
    </template>
  </main>
</template>

<style scoped>
/* Her words in the serif italic the profile shows them in, short enough to fit beside the label. */
.quote {
  max-width: 11rem;
  font-family: var(--font-serif);
  font-style: italic;
}
</style>
