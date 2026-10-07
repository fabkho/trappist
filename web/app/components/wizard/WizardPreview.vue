<script setup lang="ts">
import { genreNames } from '~/copy/genres'
import { shell } from '~/copy/shell'
import { wizardCopy as copy } from '~/copy/wizard'
import { booksFrom, moreShown, type BookRow, type DraftStep, type DraftValues } from '~/data/draft'
import { ageFrom, birthDateInRange, type Book, type PassableStep } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import { LIVE_FORM, type WizardMode } from '~/composables/useWizardStep'

/**
 * The top of every wizard step (the owner's direction B of docs/design-sketches/assistent) and of
 * every section of Profil bearbeiten (the owner's A of docs/design-sketches/bearbeiten):
 * her profile as the others will see it, growing while she answers. It is drawn from her
 * draft with the stored profile under it, so what she types stands here at once, and from the
 * profile's own parts (ProfileBody), so it looks exactly like Mein Profil and the member sheet.
 *
 * Each step shows the head and the part it fills, nothing else (nothing said twice):
 * - Über dich, Foto, Über mich: the full head, her face large; what is still missing is a
 *   quiet placeholder bar. On the photo step the face is the step's own button (StepPhoto
 *   teleports it into `#wizard-preview-face`).
 * - Wochenenden & Genres, Top 3, Nicht meins, Mehr über dich: a short head (face, name,
 *   age · town in a row) and the part below it: what she reads, her shelf with the empty
 *   places, the books that are not hers, her emojis and the rest of the facts.
 */
const props = withDefaults(defineProps<{ step: PassableStep; mode?: WizardMode }>(), { mode: 'wizard' })

const profileStore = useProfileStore()
const wizard = useWizardStore()
const p = computed(() => profileStore.profile)

// What each part shows: in the wizard her draft over the stored profile (the forms write the
// draft); in Profil bearbeiten the section's form as she types (LIVE_FORM, provided by the page),
// the rest as stored.
const live = inject(LIVE_FORM, null)
function values<S extends DraftStep>(step: S): DraftValues[S] {
  return (live?.[step] as DraftValues[S] | undefined) ?? wizard.formValues(step, props.mode)
}
const about = computed(() => values('about'))
const genresForm = computed(() => values('weekends-genre'))
const topRows = computed(() => values('top'))
const hateRows = computed(() => values('hate'))
const bio = computed(() => values('bio').trim())
const moreForm = computed(() => values('more'))

const name = computed(() => about.value.name.trim() || p.value?.name || '')
const meta = computed(() => {
  const birth = about.value.birthDate
  const age = birth && birthDateInRange(birth) ? String(ageFrom(birth)) : null
  const parts = [age, about.value.city?.name ?? null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
})
const photo = computed(() => {
  const pending = props.mode === 'wizard' ? wizard.pendingPhoto : null
  if (pending) return pending.url
  return p.value?.avatarUrl ?? null
})
const genres = computed(() => genreNames(genresForm.value.genres, genresForm.value.genreOther))
// Mehr über dich in the preview: her emojis and the facts (language, drinks, hobbies, handles). Her
// SuB and her series stay for the end, where the whole profile stands: on this long step they would
// push the form a screen down.
const shown = computed(() => {
  const { more, handles } = moreShown(moreForm.value, p.value?.more)
  return { more: { ...more, screens: [], screenCovers: [], subBooks: [] }, handles }
})

// Each book with the cover she will see on her shelf: the picked suggestion's, or the one kept.
const { coverOf } = useBookCovers()
function withCovers(rows: readonly BookRow[]): Book[] {
  const named = rows.filter((row) => row.title.trim() !== '')
  return booksFrom(rows).map((book, index) => ({ ...book, cover: named[index] ? coverOf(named[index]) : null }))
}
const top = computed(() => withCovers(topRows.value))
const hate = computed(() => withCovers(hateRows.value))

const full = computed(() => props.step === 'about' || props.step === 'photo' || props.step === 'bio')
const memberId = computed(() => p.value?.id ?? null)
</script>

<template>
  <section class="wizard-preview" :aria-label="copy.preview.label" data-testid="wizard.preview" :data-step="step">
    <!-- The full head: her face large, name, age · town, her words. -->
    <div v-if="full" class="flex flex-col items-center text-center">
      <div id="wizard-preview-face" class="flex min-h-(--size-cover-md) items-center justify-center">
        <span v-if="step !== 'photo'" class="inline-flex rounded-pill shadow-cover" aria-hidden="true">
          <MemberAvatar :member-id="memberId" :name="name" :photo="photo" size="xl" solid />
        </span>
      </div>
      <p v-if="name" class="mt-md max-w-full text-title break-words text-ink" data-testid="wizard.previewName">{{ name }}</p>
      <span v-else class="ghost mt-md h-ms w-[9rem]" aria-hidden="true" />
      <p v-if="meta" class="preview-meta mt-xs figures text-meta text-ink-faint">{{ meta }}</p>
      <span v-else class="ghost mt-sm h-sm w-[6rem]" aria-hidden="true" />
      <template v-if="step === 'bio' || step === 'about'">
        <p v-if="bio" class="preview-quote mt-sm px-md text-callout text-ink">{{ bio }}</p>
        <span v-else class="mt-md flex flex-col items-center gap-sm" aria-hidden="true">
          <span class="ghost h-sm w-[13rem]" :class="step === 'bio' && 'lit'" />
          <span class="ghost h-sm w-[9rem]" :class="step === 'bio' && 'lit'" />
        </span>
      </template>
    </div>

    <!-- The short head, and the part this step fills. -->
    <div v-else class="flex flex-col gap-lg">
      <div class="flex items-center gap-ms" aria-hidden="true">
        <span class="inline-flex rounded-pill shadow-cover">
          <MemberAvatar :member-id="memberId" :name="name" :photo="photo" size="md" solid />
        </span>
        <span class="flex min-w-0 flex-col">
          <span class="truncate text-body-large font-medium text-ink">{{ name }}</span>
          <span v-if="meta" class="preview-meta figures text-meta text-ink-faint">{{ meta }}</span>
        </span>
      </div>

      <template v-if="step === 'weekends-genre'">
        <ProfileBody v-if="genres.length" :weekends="[]" :genres="genres" :top="[]" :hate="[]" :about="null" own with-head add-top="none" />
        <dl v-else class="ghost-facts" aria-hidden="true">
          <dt class="eyebrow">{{ shell.profile.facts.reads }}</dt>
          <dd><span class="ghost lit h-sm w-[9rem]" /></dd>
        </dl>
      </template>

      <ProfileBody
        v-else-if="step === 'top'"
        :weekends="[]"
        :genres="[]"
        :top="top"
        :hate="[]"
        :about="null"
        own
        with-head
        add-top="slots"
      />

      <template v-else-if="step === 'hate'">
        <ProfileBody v-if="hate.length" :weekends="[]" :genres="[]" :top="[]" :hate="hate" :about="null" own with-head add-top="none" />
        <div v-else aria-hidden="true">
          <p class="flex h-(--size-touch) items-center eyebrow">{{ shell.profile.hate }}</p>
          <div class="flex items-center gap-ms py-ms">
            <span class="aspect-2/3 w-(--size-cover-sm) shrink-0 rounded-cover border border-dashed border-hairline-strong" />
            <span class="ghost lit h-sm w-[9rem]" />
          </div>
        </div>
      </template>

      <ProfileBody
        v-else-if="step === 'more'"
        :weekends="[]"
        :genres="genres"
        :top="[]"
        :hate="[]"
        :about="null"
        :more="shown.more"
        :handles="shown.handles"
        own
        add-top="none"
      />
    </div>
  </section>
</template>

<style scoped>
/* What is still missing: a quiet bar where the words will stand; the part this step fills a
   little warmer (the accent's soft fill). */
.ghost {
  display: block;
  border-radius: var(--radius-pill);
  background-color: var(--color-fill-strong);
}
.ghost.lit {
  background-color: var(--color-accent-soft);
}

.preview-meta {
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.preview-quote {
  font-family: var(--font-serif);
  font-style: italic;
  text-wrap: balance;
}

/* The facts sheet's first row, before she has picked a genre (ProfileBody's grid). */
.ghost-facts {
  display: grid;
  grid-template-columns: 6rem minmax(0, 1fr);
  align-items: center;
  border-top: var(--stroke-hairline) solid var(--color-hairline-strong);
  border-bottom: var(--stroke-hairline) solid var(--color-hairline);
  padding-block: var(--spacing-ms);
}
</style>
