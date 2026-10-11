<script setup lang="ts">
import type { IconName } from '#ui/components/ui/Icon.vue'
import { genreNames } from '~/copy/genres'
import { moreCopy } from '~/copy/more'
import { wizardCopy as copy } from '~/copy/wizard'
import { ageFrom, type Book, type OwnProfile } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { EDIT_SECTIONS, type EditSection } from '~/composables/useWizardStep'

/**
 * Edit mode (#7; layout C): a pushed screen the way Libellus pushes one — the round glass
 * back button over the page, the large title, then the wizard's sections as one group of
 * hairline rows, each opening its step with "Speichern" instead of "Weiter". A row shows
 * what is in it at its end: her face, the first three covers of her Lieblingsbücher and of Nicht meins (and „+7“ for the rest), her
 * emojis, else the summary in a quiet line. Below them "Deine Wochenenden": hers,
 * read-only, and "Einladungscode einlösen" for another weekend (not for the host, who is
 * at every weekend). Only for a complete profile; an incomplete one is finished in the
 * wizard first. Back always goes up to the Profil.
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
useHead({ title: copy.edit.title })

const profileStore = useProfileStore()
const me = computed(() => profileStore.profile)

// The photo leads, as on the profile itself; then the wizard's order, with Über mich inside Über dich.
const order = EDIT_SECTIONS

/** A section's mark on the layer's icon grid. */
const marks: Record<Exclude<EditSection, 'photo'>, IconName> = {
  about: 'person',
  'weekends-genre': 'calendar',
  top: 'star',
  hate: 'close',
  more: 'plus',
}

// "Mehr über dich": how many parts she filled in (her emojis, if any, stand at the row's end instead).
function moreSummary(p: OwnProfile): string {
  const m = p.more
  const parts = [
    m.screens.length,
    m.subBooks.length,
    m.readingLanguage ? 1 : 0,
    m.drinks.length,
    m.emojis.length,
    m.hobbies.length,
    p.handles.instagram ? 1 : 0,
    p.handles.goodreads ? 1 : 0,
    p.handles.reado ? 1 : 0,
    p.handles.storygraph ? 1 : 0,
    p.handles.tiktok ? 1 : 0,
  ].filter((n) => n > 0).length
  if (parts === 0) return copy.edit.empty
  return moreCopy.summary(parts)
}

const titles = (books: Book[]) =>
  books.length ? books.map((book) => book.title).join(', ') : copy.edit.empty

const summaries = computed<Record<EditSection, string>>(() => {
  const p = me.value
  if (!p) return { about: '', photo: '', 'weekends-genre': '', top: '', hate: '', more: '' }
  const genres = genreNames(p.genres, p.genreOther).join(', ')
  return {
    photo: p.avatarUrl ? copy.edit.photoSet : copy.edit.photoNone,
    about: [p.name, p.birthDate ? String(ageFrom(p.birthDate)) : null, p.city]
      .filter(Boolean)
      .join(' · '),
    // Her weekends are listed under "Deine Wochenenden" below, so the row names her genres
    // (nothing said twice); the host, who has no list there, reads that she is at all of them.
    'weekends-genre': [p.isHost ? copy.edit.weekendsHost : null, genres].filter(Boolean).join(' · ') || copy.edit.empty,
    top: titles(p.topBooks),
    hate: titles(p.hateBooks),
    more: moreSummary(p),
  }
})

/** How many covers a row shows at its end; the rest of up to ten books is „+7“. */
const COVERS_SHOWN = 3
const booksOf = (section: EditSection): Book[] => {
  if (!me.value) return []
  if (section === 'top') return me.value.topBooks
  if (section === 'hate') return me.value.hateBooks
  return []
}
/** What a row shows at its end instead of words: the first books as covers. */
const covers = (section: EditSection): Book[] => booksOf(section).slice(0, COVERS_SHOWN)
const moreCovers = (section: EditSection): number => Math.max(0, booksOf(section).length - COVERS_SHOWN)
const emojis = computed(() => me.value?.more.emojis ?? [])

// Back always leads up to the Profil: not by history, which after a section
// (/profil/bearbeiten/top) would lead back into it.
function back() {
  void navigateTo('/profil')
}
</script>

<template>
  <main class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface">
    <div class="flex flex-1 flex-col px-screen pb-xxl">
      <UiTopBar :back-label="copy.edit.toProfile" back-testid="profileEdit.back" @back="back" />

      <header class="pt-bar">
        <h1 class="text-large-title" data-testid="profileEdit.title">{{ copy.edit.title }}</h1>
      </header>

      <ErrorBanner v-if="profileStore.status === 'error'" class="mt-lg" data-testid="profileEdit.loadError">
        {{ profileStore.error ?? copy.loadFailed }}
      </ErrorBanner>

      <div v-else-if="me" class="flex flex-col gap-xl pt-xl">
        <UiRowGroup>
          <UiRow
            v-for="section in order"
            :key="section"
            :to="`/profil/bearbeiten/${section}`"
            :label="copy.edit.sections[section]"
            chevron
            :data-testid="`profileEdit.${section}`"
          >
            <template #lead>
              <MemberAvatar v-if="section === 'photo'" :member-id="me.id" :name="me.name" :photo="me.avatarUrl" size="sm" />
              <UiIcon v-else :name="marks[section]" :size="18" class="text-ink-faint" />
            </template>

            <template v-if="covers(section).length || (section === 'more' && emojis.length)">
              <span v-if="covers(section).length" class="flex shrink-0 items-center gap-xxs" aria-hidden="true">
                <UiCover
                  v-for="book in covers(section)"
                  :key="book.title"
                  :title="book.title"
                  :authors="book.author ? [book.author] : []"
                  :src="book.cover ?? null"
                  size="xs"
                  decorative
                />
                <span v-if="moreCovers(section)" class="figures pl-xs text-meta text-ink-faint">+{{ moreCovers(section) }}</span>
              </span>
              <span v-else class="shrink-0 text-callout" aria-hidden="true">{{ emojis.join('') }}</span>
              <span class="sr-only">{{ summaries[section] }}</span>
            </template>
            <span v-else class="truncate text-ink-faint">{{ summaries[section] }}</span>
          </UiRow>
        </UiRowGroup>

        <ProfileRedeemInvite v-if="!me.isHost" />
      </div>
    </div>
  </main>
</template>
