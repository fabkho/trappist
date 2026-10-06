<script setup lang="ts">
import { computed } from 'vue'
import { genreNames } from '~/copy/genres'
import { drinkNames, hobbyNames, moreCopy, READING_LANGUAGE_LABELS } from '~/copy/more'
import { shell } from '~/copy/shell'
import { instagramUrl, type Handles, type MoreAboutMe } from '~/data/more'
import type { Book } from '~/data/profile'
import { useMemberStore } from '~/stores/member'
import { useProfileStore } from '~/stores/profile'
import BChip from '../kit/BChip.vue'
import BChips from '../kit/BChips.vue'
import BCover from '../kit/BCover.vue'
import BFacts from '../kit/BFacts.vue'
import BHero from '../kit/BHero.vue'
import BLabel from '../kit/BLabel.vue'
import BShelf from '../kit/BShelf.vue'
import BSpines from '../kit/BSpines.vue'
import { reasonsBetween, type Side } from '../kit/reasons'

// "Regal" (design language B, the owner's pick from layout-sketches/profil.png): the profile as a
// bookcase instead of a stack of ✦ lists. Her words as a quote, three small facts, what the two
// of you share as the one raised card (not on her own profile), the Top 3 as covers on a board,
// the SuB-Leichen as a pile of spines, everything she likes as one set of chips. Same props as
// ProfileBody, so the sheet and Mein Profil render it unchanged; `layout` is ignored.
const props = withDefaults(
  defineProps<{
    weekends: string[]
    host?: boolean
    genres: string[]
    hate: Book[]
    top: Book[]
    about: string | null
    more?: MoreAboutMe | null
    handles?: Handles | null
    own?: boolean
    layout?: 'kacheln' | 'offen'
  }>(),
  { host: false, more: null, handles: null, own: false, layout: 'kacheln' },
)

const language = computed(() => (props.more?.readingLanguage ? READING_LANGUAGE_LABELS[props.more.readingLanguage] : null))
const facts = computed(() =>
  [
    language.value ? { value: language.value, label: props.own ? 'liest du' : 'liest sie' } : null,
    props.more?.emojis.length ? { value: props.more.emojis.join(' '), label: 'Emojis' } : null,
    props.host
      ? { value: 'alle', label: 'Wochenenden' }
      : props.weekends.length
        ? { value: String(props.weekends.length), label: props.weekends.length === 1 ? 'Wochenende' : 'Wochenenden' }
        : null,
  ].filter((fact): fact is { value: string; label: string } => fact !== null),
)
const hobbies = computed(() => (props.more ? hobbyNames(props.more) : []))
const drinks = computed(() => (props.more ? drinkNames(props.more) : []))
const likes = computed(() => props.genres.length + hobbies.value.length + drinks.value.length > 0)
const sub = computed(() => props.more?.subBooks ?? [])
const screens = computed(() => props.more?.screens ?? [])

// What the two share: her side from the props (and the sheet's member for her city), mine
// from my own profile. Not on my own profile.
const member = useMemberStore()
const profile = useProfileStore()
const reasons = computed(() => {
  const mine = profile.profile
  if (props.own || !mine?.isComplete) return []
  const me: Side = {
    weekends: mine.weekends.map((weekend) => weekend.title),
    genres: genreNames(mine.genres, mine.genreOther),
    top: mine.topBooks,
    hate: mine.hateBooks,
    sub: mine.more.subBooks,
    more: mine.more,
    city: mine.city,
  }
  const her: Side = {
    weekends: props.weekends,
    genres: props.genres,
    top: props.top,
    hate: props.hate,
    sub: sub.value,
    more: props.more,
    city: member.profile?.city ?? null,
  }
  return reasonsBetween(me, her).slice(0, 3)
})
const sharedBook = computed(() => reasons.value.find((reason) => reason.book)?.book ?? null)
</script>

<template>
  <div class="b-body" data-layout-b="profile">
    <p v-if="about" class="b-body__quote" data-testid="profile.about">{{ about }}</p>

    <BFacts v-if="facts.length" :facts="facts" class="b-body__facts" />

    <BHero v-if="!own" :member-id="member.profile?.id" :name="member.profile?.name" class="b-body__shared" data-testid="profile.shared">
      <p class="b-body__shared-label">Was euch verbindet</p>
      <div v-if="reasons.length" class="b-body__shared-body">
        <BCover v-if="sharedBook" :title="sharedBook.title" :author="sharedBook.author" size="sm" />
        <ul class="b-body__reasons">
          <li v-for="reason in reasons" :key="reason.text">{{ reason.text }}</li>
        </ul>
      </div>
      <p v-else class="b-body__reasons-none">Noch nicht viel. Vielleicht findet ihr es im Gespräch heraus.</p>
    </BHero>

    <template v-if="top.length">
      <BLabel :count="own && top.length < 3 ? `${top.length} von 3` : null">{{ shell.profile.top }}</BLabel>
      <BShelf board data-testid="profile.top">
        <figure v-for="book in top" :key="book.title" class="b-body__book">
          <BCover :title="book.title" :author="book.author" size="lg" />
          <figcaption class="b-body__book-title">{{ book.title }}</figcaption>
          <figcaption v-if="book.author" class="b-body__book-author">{{ book.author }}</figcaption>
        </figure>
        <NuxtLink v-if="own && top.length < 3" to="/profil/bearbeiten/top" class="b-body__slot" aria-label="Top 3 ergänzen">+</NuxtLink>
      </BShelf>
    </template>

    <template v-if="sub.length">
      <BLabel>{{ moreCopy.sub }}</BLabel>
      <BSpines :books="sub" data-testid="profile.sub" />
    </template>

    <template v-if="hate.length">
      <BLabel>{{ shell.profile.hate }}</BLabel>
      <ul class="b-body__hate" data-testid="profile.hate">
        <li v-for="book in hate" :key="book.title" class="b-body__hate-book">
          <BCover :title="book.title" :author="book.author" size="sm" class="b-body__hate-cover" />
          <span>
            <span class="b-body__hate-title">{{ book.title }}</span>
            <span v-if="book.author" class="b-body__hate-author">{{ book.author }}</span>
          </span>
        </li>
      </ul>
    </template>

    <template v-if="likes">
      <BLabel>{{ own ? 'Was du magst' : 'Mag sie' }}</BLabel>
      <BChips data-testid="profile.genres">
        <BChip v-for="name in genres" :key="`g-${name}`" tone="soft" data-testid="profile.genre">{{ name }}</BChip>
        <BChip v-for="name in hobbies" :key="`h-${name}`">{{ name }}</BChip>
        <BChip v-for="name in drinks" :key="`d-${name}`" tone="line">{{ name }}</BChip>
      </BChips>
    </template>

    <template v-if="screens.length">
      <BLabel>{{ moreCopy.screens }}</BLabel>
      <BChips data-testid="profile.screens">
        <BChip v-for="title in screens" :key="title" tone="line" data-testid="profile.screen">▶ {{ title }}</BChip>
      </BChips>
    </template>

    <template v-if="host || weekends.length">
      <BLabel :count="host ? null : weekends.length">{{ shell.profile.weekends }}</BLabel>
      <p v-if="host" class="b-body__host" data-testid="profile.weekendsHost">{{ shell.profile.weekendsHost }}</p>
      <BChips v-else data-testid="profile.weekends">
        <BChip v-for="title in weekends" :key="title" tone="soft">{{ title }}</BChip>
      </BChips>
    </template>

    <template v-if="handles && (handles.instagram || handles.goodreads)">
      <BLabel>{{ moreCopy.online }}</BLabel>
      <div class="b-body__online" data-testid="profile.online">
        <a
          v-if="handles.instagram"
          :href="instagramUrl(handles.instagram)"
          target="_blank"
          rel="noopener noreferrer"
          class="b-body__link"
          :aria-label="moreCopy.instagramLabel(handles.instagram)"
          data-testid="profile.instagram"
        >
          Instagram {{ moreCopy.instagramLink(handles.instagram) }}
        </a>
        <span v-if="handles.goodreads" class="b-body__goodreads" data-testid="profile.goodreads">Goodreads {{ handles.goodreads }}</span>
        <span v-if="own" class="b-body__note">{{ moreCopy.onlineOwnNote }}</span>
      </div>
    </template>
  </div>
</template>

<style scoped>
.b-body {
  display: flex;
  flex-direction: column;
}
.b-body__quote {
  margin: 0 0 var(--spacing-md);
  padding: 2px 0 2px var(--spacing-md);
  border-left: 3px solid var(--color-accent);
  font-family: var(--font-serif);
  font-size: var(--text-quote);
  line-height: var(--text-quote--line-height);
  color: var(--color-on-accent-soft);
}
.b-body__facts {
  margin-bottom: var(--spacing-sm);
}
.b-body__shared {
  margin-top: var(--spacing-sm);
}
.b-body__shared-label {
  margin: 0;
  font-size: var(--text-caption);
  font-weight: 600;
  color: var(--color-ink-muted);
}
.b-body__shared-body {
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
  margin-top: var(--spacing-rule);
}
.b-body__reasons {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-xs);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
  color: var(--color-ink);
}
.b-body__reasons li:first-child {
  font-family: var(--font-serif);
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
}
.b-body__reasons-none {
  margin: var(--spacing-xs) 0 0;
  font-size: var(--text-label);
  color: var(--color-ink-muted);
}
.b-body__book {
  width: 96px;
  margin: 0;
  flex-shrink: 0;
}
.b-body__slot {
  display: flex;
  align-self: flex-start;
  width: 96px;
  aspect-ratio: 2 / 3;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 1px dashed var(--color-outline);
  border-radius: 4px;
  font-size: 1.75rem;
  color: var(--color-ink-faint);
  text-decoration: none;
}
.b-body__book-title {
  margin-top: var(--spacing-sm);
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink);
}
.b-body__book-author {
  font-size: 0.75rem;
  line-height: 1rem;
  color: var(--color-ink-muted);
}
.b-body__hate {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-md);
  margin: 0;
  padding: 0;
  list-style: none;
}
.b-body__hate-book {
  display: flex;
  align-items: center;
  gap: var(--spacing-rule);
}
.b-body__hate-cover {
  filter: grayscale(0.6);
  opacity: 0.85;
}
.b-body__hate-title {
  display: block;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: var(--text-label);
  color: var(--color-ink);
}
.b-body__hate-author {
  display: block;
  font-size: var(--text-caption);
  color: var(--color-ink-muted);
}
.b-body__host {
  margin: 0;
  font-size: var(--text-body);
  color: var(--color-ink-muted);
}
.b-body__online {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-xs);
  font-size: var(--text-body);
}
.b-body__link {
  color: var(--color-accent);
  font-weight: 500;
  text-decoration: none;
}
.b-body__goodreads {
  color: var(--color-ink);
}
.b-body__note {
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
}
</style>
