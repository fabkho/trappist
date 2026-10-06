<script setup lang="ts">
import { genreNames } from '~/copy/genres'
import { moreCopy } from '~/copy/more'
import { wizardCopy as copy } from '~/copy/wizard'
import { ageFrom, type Book, type OwnProfile, type PassableStep } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { WIZARD_FORM_STEPS } from '~/composables/useWizardStep'

/**
 * Edit mode (#7): the wizard's sections as rows, each opening its step with
 * "Speichern" instead of "Weiter". Only for a complete profile; an incomplete
 * one is finished in the wizard first. Below them "Deine Wochenenden": hers,
 * read-only, and "Einladungscode einlösen" for another weekend (not for the
 * host, who is at every weekend).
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

const profileStore = useProfileStore()
const me = computed(() => profileStore.profile)

// The photo leads, as on the profile itself; then the wizard's order.
const order: PassableStep[] = ['photo', ...WIZARD_FORM_STEPS.filter((step) => step !== 'photo')]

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
  return [m.emojis.join(''), moreCopy.summary(parts)].filter(Boolean).join(' · ')
}

const titles = (books: Book[]) =>
  books.length ? books.map((book) => book.title).join(', ') : copy.edit.empty

const summaries = computed<Record<PassableStep, string>>(() => {
  const p = me.value
  if (!p) return { about: '', photo: '', 'weekends-genre': '', top: '', hate: '', bio: '', more: '' }
  const genres = genreNames(p.genres, p.genreOther).join(', ')
  return {
    photo: p.avatarUrl ? copy.edit.photoSet : copy.edit.photoNone,
    about: [p.name, p.birthDate ? String(ageFrom(p.birthDate)) : null, p.city]
      .filter(Boolean)
      .join(' · '),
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
    more: moreSummary(p),
  }
})
</script>

<template>
  <main class="screen-inset flex min-h-dvh flex-col gap-lg bg-surface">
    <header class="flex items-center">
      <NuxtLink
        to="/profil"
        class="-ml-md flex size-(--size-touch) items-center justify-center rounded-pill text-ink"
        :aria-label="copy.edit.toProfile"
        data-testid="profileEdit.back"
      >
        <WizardIcon name="chevronLeft" />
      </NuxtLink>
      <h1 class="flex-1 text-center font-serif text-heading font-medium text-ink italic">
        {{ copy.edit.title }}
      </h1>
      <span class="-mr-md size-(--size-touch)" aria-hidden="true" />
    </header>

    <ErrorBanner v-if="profileStore.status === 'error'" data-testid="profileEdit.loadError">
      {{ profileStore.error ?? copy.loadFailed }}
    </ErrorBanner>

    <AppCard v-else-if="me" flush>
      <NuxtLink
        v-for="(section, index) in order"
        :key="section"
        :to="`/profil/bearbeiten/${section}`"
        class="flex min-h-(--size-row-min) items-center gap-md px-md py-sm"
        :class="index ? 'border-t-(length:--stroke-hairline) border-outline/50' : ''"
        :data-testid="`profileEdit.${section}`"
      >
        <AppAvatar
          v-if="section === 'photo'"
          :member-id="me.id"
          :name="me.name ?? ''"
          :photo="me.avatarUrl ?? undefined"
          size="md"
        />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="text-body text-ink">{{ copy.edit.sections[section] }}</span>
          <span class="truncate text-caption text-ink-muted">{{ summaries[section] }}</span>
        </span>
        <WizardIcon name="chevronRight" :size="20" class="text-ink-faint" />
      </NuxtLink>
    </AppCard>

    <ProfileRedeemInvite v-if="me && !me.isHost && profileStore.status !== 'error'" />
  </main>
</template>
