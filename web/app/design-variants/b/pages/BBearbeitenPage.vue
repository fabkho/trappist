<script setup lang="ts">
import { computed } from 'vue'
import { genreNames } from '~/copy/genres'
import { moreCopy } from '~/copy/more'
import { wizardCopy as copy } from '~/copy/wizard'
import { ageFrom, type Book, type OwnProfile, type PassableStep } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { WIZARD_FORM_STEPS } from '~/composables/useWizardStep'
import BCover from '../kit/BCover.vue'
import BGroup from '../kit/BGroup.vue'
import BHead from '../kit/BHead.vue'
import BRow from '../kit/BRow.vue'
import BRedeemInvite from '../profile/BRedeemInvite.vue'

/**
 * Profil bearbeiten in language B (layout-sketches/b-2-profil.png, second column): no box
 * any more, rows — and every row already shows what is in it (her face, the covers of her
 * Top 3, her emojis). Below them "Deine Wochenenden" as chips and the invite code as the
 * screen's one hero. The logic is pages/profil/bearbeiten/index.vue's, unchanged.
 */
useHead({ title: copy.edit.title })

const profileStore = useProfileStore()
const me = computed(() => profileStore.profile)

// The photo leads, as on the profile itself; then the wizard's order.
const order: PassableStep[] = ['photo', ...WIZARD_FORM_STEPS.filter((step) => step !== 'photo')]

// A section's mark, in the shell's style (24 grid, rounded line, currentColor); "Über mich"
// is the quotation mark itself, as in the sketch, because no line icon says "her words".
const shapes: Record<Exclude<PassableStep, 'photo' | 'bio'>, string> = {
  about: '<path d="M4.4 19.6h3.1L19.2 7.9a2.2 2.2 0 0 0-3.1-3.1L4.4 16.5v3.1Z"/>',
  'weekends-genre': '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.2V12l3.2 1.9"/>',
  top: '<path d="M12 3.8c.9 4.5 3.7 7.3 8.2 8.2-4.5.9-7.3 3.7-8.2 8.2-.9-4.5-3.7-7.3-8.2-8.2 4.5-.9 7.3-3.7 8.2-8.2Z"/>',
  hate: '<path d="m6.8 6.8 10.4 10.4M17.2 6.8 6.8 17.2"/>',
  more: '<path d="M12 5.2v13.6M5.2 12h13.6"/>',
}

// "Mehr über dich": how many parts she filled in; her emojis stand at the end of the row.
function moreParts(p: OwnProfile): number {
  const m = p.more
  return [
    m.screens.length,
    m.subBooks.length,
    m.readingLanguage ? 1 : 0,
    m.drinks.length,
    m.emojis.length,
    m.hobbies.length,
    p.handles.instagram ? 1 : 0,
    p.handles.goodreads ? 1 : 0,
  ].filter((n) => n > 0).length
}

const titles = (books: Book[]) => (books.length ? books.map((book) => book.title).join(', ') : copy.edit.empty)

const summaries = computed<Record<PassableStep, string>>(() => {
  const p = me.value
  if (!p) return { about: '', photo: '', 'weekends-genre': '', top: '', hate: '', bio: '', more: '' }
  const genres = genreNames(p.genres, p.genreOther).join(', ')
  const parts = moreParts(p)
  return {
    photo: p.avatarUrl ? copy.edit.photoSet : copy.edit.photoNone,
    about: [p.name, p.birthDate ? String(ageFrom(p.birthDate)) : null, p.city].filter(Boolean).join(' · '),
    'weekends-genre': [
      p.isHost
        ? copy.edit.weekendsHost
        : p.weekends.length
          ? copy.edit.weekends(p.weekends.length)
          : copy.edit.weekendsNone,
      genres,
    ]
      .filter(Boolean)
      .join(' · '),
    top: titles(p.topBooks),
    hate: titles(p.hateBooks),
    bio: p.bio || copy.edit.empty,
    more: parts === 0 ? copy.edit.empty : moreCopy.summary(parts),
  }
})

// What a row shows at its end: the books as covers, her emojis as themselves.
const covers = (section: PassableStep): Book[] => {
  if (!me.value) return []
  if (section === 'top') return me.value.topBooks
  if (section === 'hate') return me.value.hateBooks
  return []
}
const emojis = computed(() => me.value?.more.emojis ?? [])
</script>

<template>
  <main class="b-edit">
    <BHead title="Bearbeiten" eyebrow="Mein Profil" back="/profil" :back-label="copy.edit.toProfile" />

    <ErrorBanner v-if="profileStore.status === 'error'" data-testid="profileEdit.loadError">
      {{ profileStore.error ?? copy.loadFailed }}
    </ErrorBanner>

    <template v-else-if="me">
      <BGroup class="b-edit__rows">
        <BRow
          v-for="(section, index) in order"
          :key="section"
          :to="`/profil/bearbeiten/${section}`"
          chevron
          :last="index === order.length - 1"
          :data-testid="`profileEdit.${section}`"
        >
          <template #lead>
            <AppAvatar
              v-if="section === 'photo'"
              :member-id="me.id"
              :name="me.name ?? ''"
              :photo="me.avatarUrl ?? undefined"
              size="md"
            />
            <span v-else-if="section === 'bio'" class="b-edit__glyph" aria-hidden="true">&#10077;</span>
            <svg
              v-else
              class="b-edit__icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
              v-html="shapes[section as keyof typeof shapes]"
            />
          </template>

          <span class="b-edit__name">{{ copy.edit.sections[section] }}</span>
          <span class="b-edit__sub">{{ summaries[section] }}</span>

          <template #end>
            <span v-if="covers(section).length" class="b-edit__covers">
              <BCover
                v-for="book in covers(section)"
                :key="book.title"
                :title="book.title"
                :author="book.author"
                size="xs"
              />
            </span>
            <span v-else-if="section === 'more' && emojis.length" class="b-edit__emojis">{{ emojis.join('') }}</span>
          </template>
        </BRow>
      </BGroup>

      <BRedeemInvite v-if="!me.isHost" class="b-edit__weekends" />
    </template>
  </main>
</template>

<style scoped>
.b-edit {
  display: flex;
  min-height: 100dvh;
  flex-direction: column;
  background: var(--color-surface);
  padding-top: calc(env(safe-area-inset-top) + var(--spacing-lg));
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-xxl));
  padding-left: calc(env(safe-area-inset-left) + var(--spacing-screen));
  padding-right: calc(env(safe-area-inset-right) + var(--spacing-screen));
}
.b-edit__rows {
  margin-top: var(--spacing-sm);
}
.b-edit__icon {
  width: var(--spacing-lg);
  height: var(--spacing-lg);
}
.b-edit__glyph {
  font-family: var(--font-serif);
  font-size: 1.25rem;
  line-height: 1;
  color: var(--color-ink-muted);
}
.b-edit__name {
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  color: var(--color-ink);
}
.b-edit__sub {
  overflow: hidden;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.b-edit__covers {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 3px;
}
.b-edit__emojis {
  flex-shrink: 0;
  font-size: 1.0625rem;
  line-height: 1;
}
.b-edit__weekends {
  margin-top: var(--spacing-lg);
}
</style>
