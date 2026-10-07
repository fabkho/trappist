<script setup lang="ts">
import { computed } from 'vue'
import { genreNames } from '~/copy/genres'
import { moreCopy } from '~/copy/more'
import { wizardCopy as copy } from '~/copy/wizard'
import { ageFrom, type Book, type OwnProfile, type PassableStep } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { WIZARD_FORM_STEPS } from '~/composables/useWizardStep'
import CAvatar from '../ui/CAvatar.vue'
import CCover from '../ui/CCover.vue'
import CIcon from '../ui/CIcon.vue'
import type { CIconName } from '../ui/CIcon.vue'
import CRow from '../ui/CRow.vue'
import CRowGroup from '../ui/CRowGroup.vue'
import CTopBar from '../ui/CTopBar.vue'
import CGlyph from '../kit/CGlyph.vue'
import type { CGlyphName } from '../kit/CGlyph.vue'
import CRedeemInvite from '../profile/CRedeemInvite.vue'

/**
 * Profil bearbeiten in layout C: the pushed screen Libellus pushes — the round glass back
 * button over the page, the large title, then the wizard's sections as one group of hairline
 * rows the way Libellus keeps the Profile's account: the section's mark, its name, and what is
 * in it at the row's end (her face, the covers of her Top 3, her emojis, else the summary in
 * a quiet line). "Deine Wochenenden" and the invite code follow as their own block.
 *
 * The page keeps the original's `layout: false`, so it draws its own column.
 * The logic is pages/profil/bearbeiten/index.vue's, unchanged.
 */
useHead({ title: copy.edit.title })

const profileStore = useProfileStore()
const me = computed(() => profileStore.profile)

// The photo leads, as on the profile itself; then the wizard's order.
const order: PassableStep[] = ['photo', ...WIZARD_FORM_STEPS.filter((step) => step !== 'photo')]

/** A section's mark on Libellus' icon grid: CIcon where it has one, the appendix otherwise. */
const marks: Record<Exclude<PassableStep, 'photo'>, { icon?: CIconName; glyph?: CGlyphName }> = {
  about: { icon: 'person' },
  'weekends-genre': { icon: 'calendar' },
  top: { glyph: 'star' },
  hate: { icon: 'close' },
  bio: { glyph: 'quote' },
  more: { icon: 'plus' },
}

// "Mehr über dich": her emojis lead if she has any, then how many parts she filled in.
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
  ].filter((n) => n > 0).length
  if (parts === 0) return copy.edit.empty
  return moreCopy.summary(parts)
}

const titles = (books: Book[]) => (books.length ? books.map((book) => book.title).join(', ') : copy.edit.empty)

const summaries = computed<Record<PassableStep, string>>(() => {
  const p = me.value
  if (!p) return { about: '', photo: '', 'weekends-genre': '', top: '', hate: '', bio: '', more: '' }
  const genres = genreNames(p.genres, p.genreOther).join(', ')
  return {
    photo: p.avatarUrl ? copy.edit.photoSet : copy.edit.photoNone,
    about: [p.name, p.birthDate ? String(ageFrom(p.birthDate)) : null, p.city].filter(Boolean).join(' · '),
    'weekends-genre': [
      p.isHost ? copy.edit.weekendsHost : p.weekends.length ? copy.edit.weekends(p.weekends.length) : copy.edit.weekendsNone,
      genres,
    ]
      .filter(Boolean)
      .join(' · '),
    top: titles(p.topBooks),
    hate: titles(p.hateBooks),
    bio: p.bio || copy.edit.empty,
    more: moreSummary(p),
  }
})

/** What a row shows at its end instead of words: the books as covers, her emojis as themselves. */
const covers = (section: PassableStep): Book[] => {
  if (!me.value) return []
  if (section === 'top') return me.value.topBooks
  if (section === 'hate') return me.value.hateBooks
  return []
}
const emojis = computed(() => me.value?.more.emojis ?? [])

// Back always leads up to the Profil, as the original's link does: not by history, which after a
// section (/profil/bearbeiten/top) or a sub-page (Blockiert) would lead back into it.
function back() {
  void navigateTo('/profil')
}
</script>

<template>
  <main class="safe-x mx-auto flex min-h-dvh w-full max-w-(--size-max-content) flex-col bg-surface">
    <div class="flex flex-1 flex-col px-screen pb-xxl">
      <CTopBar :back-label="copy.edit.toProfile" back-testid="profileEdit.back" @back="back" />

      <header class="pt-bar">
        <h1 class="text-large-title" data-testid="profileEdit.title">{{ copy.edit.title }}</h1>
      </header>

      <ErrorBanner v-if="profileStore.status === 'error'" class="mt-lg" data-testid="profileEdit.loadError">
        {{ profileStore.error ?? copy.loadFailed }}
      </ErrorBanner>

      <div v-else-if="me" class="flex flex-col gap-xl pt-xl">
        <CRowGroup>
          <CRow
            v-for="section in order"
            :key="section"
            :to="`/profil/bearbeiten/${section}`"
            :label="copy.edit.sections[section]"
            chevron
            :data-testid="`profileEdit.${section}`"
          >
            <template #lead>
              <CAvatar
                v-if="section === 'photo'"
                :member-id="me.id"
                :name="me.name ?? ''"
                :photo="me.avatarUrl"
                size="sm"
              />
              <CIcon v-else-if="marks[section].icon" :name="marks[section].icon!" :size="18" class="text-ink-faint" />
              <CGlyph v-else :name="marks[section].glyph!" :size="18" class="text-ink-faint" />
            </template>

            <span v-if="covers(section).length" class="flex shrink-0 items-center gap-xxs">
              <CCover
                v-for="book in covers(section)"
                :key="book.title"
                :title="book.title"
                :author="book.author"
                size="xs"
                decorative
              />
            </span>
            <span v-else-if="section === 'more' && emojis.length" class="shrink-0 text-callout">{{ emojis.join('') }}</span>
            <span v-else class="truncate text-ink-faint">{{ summaries[section] }}</span>
          </CRow>
        </CRowGroup>

        <CRedeemInvite v-if="!me.isHost" />
      </div>
    </div>
  </main>
</template>
