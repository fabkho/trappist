<script setup lang="ts">
import { computed } from 'vue'
import { genreNames } from '~/copy/genres'
import { drinkNames, hobbyNames, moreCopy, READING_LANGUAGE_LABELS } from '~/copy/more'
import { shell } from '~/copy/shell'
import { instagramUrl, type Handles, type MoreAboutMe } from '~/data/more'
import type { Book } from '~/data/profile'
import { useMemberStore } from '~/stores/member'
import { useProfileStore } from '~/stores/profile'
import CAmbient from '../ui/CAmbient.vue'
import CCover from '../ui/CCover.vue'
import CIcon from '../ui/CIcon.vue'
import CRow from '../ui/CRow.vue'
import CRowGroup from '../ui/CRowGroup.vue'
import { reasonsBetween, type Side } from '../../b/kit/reasons'

// The parts of a profile in layout C, in Libellus' language: her words as the serif line a book
// page gives a quote, the four figures between hairlines (Libellus' Profile), her books as
// covers on shelves that scroll sideways (Home's "Want to read"), and everything else as
// Libellus' grouped rows — label on the left, value on the right. What the two of you share
// rides on a raised card lit by that book's cover, as Home's Currently reading card is lit.
//
// Same props as the app's ProfileBody, so "Mein Profil" and the member sheet render this body
// unchanged; `layout` is ignored (Libellus has one way of showing a profile).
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

const sub = computed(() => props.more?.subBooks ?? [])
const screens = computed(() => props.more?.screens ?? [])
const hobbies = computed(() => (props.more ? hobbyNames(props.more) : []))
const drinks = computed(() => (props.more ? drinkNames(props.more) : []))
const language = computed(() => (props.more?.readingLanguage ? READING_LANGUAGE_LABELS[props.more.readingLanguage] : null))
const emojis = computed(() => props.more?.emojis ?? [])

/** Libellus' four figures, Bookretreats' counts: her books, her weekends, her genres, her screens. */
const figures = computed(() => [
  {
    key: 'books',
    label: 'Bücher',
    value: props.top.length + sub.value.length + props.hate.length,
    line: [props.top.length ? `${props.top.length} Top` : null, sub.value.length ? `${sub.value.length} SuB` : null]
      .filter(Boolean)
      .join(' · '),
    edge: 'border-r-(length:--stroke-hairline) border-b-(length:--stroke-hairline) pr-md',
  },
  {
    key: 'weekends',
    label: shell.profile.weekends,
    value: props.host ? '–' : props.weekends.length,
    line: props.host ? 'bei allen dabei' : (props.weekends[0] ?? ''),
    edge: 'border-b-(length:--stroke-hairline) pl-md',
  },
  {
    key: 'genres',
    label: shell.profile.genres,
    value: props.genres.length,
    line: props.genres.join(' · '),
    edge: 'border-r-(length:--stroke-hairline) pr-md',
  },
  {
    key: 'screens',
    label: 'Serien & Filme',
    value: screens.value.length,
    line: screens.value[0] ?? '',
    edge: 'pl-md',
  },
])

// What the two share: her side from the props (and the sheet's member for her city), mine from
// my own profile. Not on my own profile.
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

const likes = computed(() => props.genres.length + hobbies.value.length + drinks.value.length > 0)
</script>

<template>
  <div class="flex flex-col gap-xl">
    <!-- What the two of you share, on a card lit by that book. -->
    <article
      v-if="!own"
      class="relative flex flex-col overflow-hidden rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
      data-testid="profile.shared"
    >
      <CAmbient :title="sharedBook?.title ?? member.profile?.name ?? null" shape="card" />
      <p class="relative eyebrow">Was euch verbindet</p>
      <div v-if="reasons.length" class="relative mt-ms flex items-start gap-ms">
        <CCover v-if="sharedBook" :title="sharedBook.title" :author="sharedBook.author" size="sm" decorative />
        <ul class="flex min-w-0 flex-col gap-xs">
          <li v-for="(reason, index) in reasons" :key="reason.text" :class="index === 0 ? 'text-callout book-title' : 'text-subhead text-ink-muted'">
            {{ reason.text }}
          </li>
        </ul>
      </div>
      <p v-else class="relative mt-xs text-subhead text-ink-muted">
        Noch nicht viel. Vielleicht findet ihr es im Gespräch heraus.
      </p>
    </article>

    <!-- Her own words. -->
    <p v-if="about" class="quote text-callout text-ink" data-testid="profile.about">{{ about }}</p>

    <!-- The four figures, between hairlines, two by two. -->
    <dl class="grid grid-cols-2 border-y-(length:--stroke-hairline) border-hairline-strong" data-testid="profile.figures">
      <div v-for="cell in figures" :key="cell.key" class="cell flex min-w-0 flex-col gap-xs border-hairline py-md" :class="cell.edge">
        <dt class="eyebrow">{{ cell.label }}</dt>
        <dd class="value text-figure tabular-nums" :style="{ '--chars': String(cell.value).length }">{{ cell.value }}</dd>
        <dd class="truncate text-meta text-ink-faint figures">{{ cell.line }}</dd>
      </div>
    </dl>

    <!-- Her books, as covers on a shelf. -->
    <section v-if="top.length" data-testid="profile.top">
      <div class="flex h-(--size-touch) items-center justify-between">
        <h2 class="eyebrow">{{ shell.profile.top }}</h2>
        <span class="eyebrow text-ink-faint">{{ top.length }}</span>
      </div>
      <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs">
        <div v-for="book in top" :key="book.title" class="flex w-(--size-cover-lg) shrink-0 flex-col gap-sm">
          <CCover :title="book.title" :author="book.author" size="lg" glow decorative />
          <span class="flex flex-col gap-xxs">
            <span class="book-title line-clamp-2 text-caption text-ink">{{ book.title }}</span>
            <span v-if="book.author" class="line-clamp-1 text-meta text-ink-faint">{{ book.author }}</span>
          </span>
        </div>
        <NuxtLink
          v-if="own && top.length < 3"
          to="/profil/bearbeiten/top"
          class="flex aspect-2/3 w-(--size-cover-lg) shrink-0 items-center justify-center rounded-cover border border-dashed border-hairline-strong text-ink-faint"
          aria-label="Top 3 ergänzen"
        >
          <CIcon name="plus" :size="20" />
        </NuxtLink>
      </div>
    </section>

    <section v-if="sub.length" data-testid="profile.sub">
      <div class="flex h-(--size-touch) items-center justify-between">
        <h2 class="eyebrow">{{ moreCopy.sub }}</h2>
        <span class="eyebrow text-ink-faint">{{ sub.length }}</span>
      </div>
      <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs">
        <div v-for="book in sub" :key="book.title" class="flex w-(--size-cover-md) shrink-0 flex-col gap-sm">
          <CCover :title="book.title" :author="book.author" size="md" decorative />
          <span class="book-title line-clamp-2 text-meta text-ink-muted">{{ book.title }}</span>
        </div>
      </div>
    </section>

    <section v-if="hate.length" data-testid="profile.hate">
      <div class="flex h-(--size-touch) items-center justify-between">
        <h2 class="eyebrow">{{ shell.profile.hate }}</h2>
        <span class="eyebrow text-ink-faint">{{ hate.length }}</span>
      </div>
      <ul class="flex flex-col">
        <li v-for="book in hate" :key="book.title" class="row flex items-center gap-ms py-ms">
          <CCover :title="book.title" :author="book.author" size="sm" class="faded" decorative />
          <span class="flex min-w-0 flex-col">
            <span class="book-title truncate text-callout text-ink-muted">{{ book.title }}</span>
            <span v-if="book.author" class="truncate text-caption text-ink-faint">{{ book.author }}</span>
          </span>
        </li>
      </ul>
    </section>

    <section v-if="screens.length" data-testid="profile.screens">
      <div class="flex h-(--size-touch) items-center justify-between">
        <h2 class="eyebrow">{{ moreCopy.screens }}</h2>
        <span class="eyebrow text-ink-faint">{{ screens.length }}</span>
      </div>
      <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs">
        <div v-for="title in screens" :key="title" class="flex w-(--size-cover-md) shrink-0 flex-col gap-sm">
          <CCover :title="title" kind="screen" size="md" decorative />
          <span class="book-title line-clamp-2 text-meta text-ink-muted">{{ title }}</span>
        </div>
      </div>
    </section>

    <!-- Everything else as Libellus' grouped rows. -->
    <section v-if="likes || emojis.length" data-testid="profile.genres">
      <div class="flex h-(--size-touch) items-center">
        <h2 class="eyebrow">{{ own ? 'Was du magst' : 'Mag sie' }}</h2>
      </div>
      <CRowGroup>
        <CRow v-if="genres.length" :label="shell.profile.genres" :value="genres.join(', ')" data-testid="profile.genre" />
        <CRow v-if="hobbies.length" :label="moreCopy.hobbies" :value="hobbies.join(', ')" />
        <CRow v-if="drinks.length" :label="moreCopy.drinks" :value="drinks.join(', ')" />
        <CRow v-if="language" :label="moreCopy.readingLanguage" :value="language" />
        <CRow v-if="emojis.length" :label="moreCopy.emojisShort" :value="emojis.join(' ')" />
      </CRowGroup>
    </section>

    <section v-if="host || weekends.length">
      <div class="flex h-(--size-touch) items-center justify-between">
        <h2 class="eyebrow">{{ shell.profile.weekends }}</h2>
        <span v-if="!host" class="eyebrow text-ink-faint">{{ weekends.length }}</span>
      </div>
      <p v-if="host" class="text-subhead text-ink-muted" data-testid="profile.weekendsHost">{{ shell.profile.weekendsHost }}</p>
      <CRowGroup v-else data-testid="profile.weekends">
        <CRow v-for="title in weekends" :key="title" icon="calendar" :label="title" />
      </CRowGroup>
    </section>

    <section v-if="handles && (handles.instagram || handles.goodreads)">
      <div class="flex h-(--size-touch) items-center">
        <h2 class="eyebrow">{{ moreCopy.online }}</h2>
      </div>
      <CRowGroup data-testid="profile.online">
        <CRow
          v-if="handles.instagram"
          label="Instagram"
          :to="instagramUrl(handles.instagram)"
          chevron
          mono
          :value="moreCopy.instagramLink(handles.instagram)"
          :aria-label="moreCopy.instagramLabel(handles.instagram)"
          data-testid="profile.instagram"
        />
        <CRow v-if="handles.goodreads" label="Goodreads" mono :value="handles.goodreads" data-testid="profile.goodreads" />
      </CRowGroup>
      <p v-if="own" class="pt-sm text-caption text-ink-faint">{{ moreCopy.onlineOwnNote }}</p>
    </section>
  </div>
</template>

<style scoped>
/* Her own words, set the way Libellus sets what a member writes: the serif, in italic. */
.quote {
  font-family: var(--font-serif);
  font-style: italic;
  margin: 0;
}

/* The figure cell measures itself against its own width, as Libellus' Profile does. */
.cell {
  container-type: inline-size;
}
.cell > :last-child {
  min-height: var(--text-meta--line-height);
}
.value {
  display: flex;
  height: var(--text-figure--line-height);
  align-items: center;
  font-size: min(var(--text-figure), calc(100cqi / (max(var(--chars, 3), 3) * 0.62)));
}

/* A book she cannot stand: the cover a little withdrawn. */
.faded {
  filter: grayscale(0.55);
  opacity: 0.85;
}

/* Libellus' inset divider under the text. */
.row {
  position: relative;
}
.row + .row::before {
  position: absolute;
  top: 0;
  right: 0;
  left: calc(var(--size-cover-sm) + var(--spacing-ms));
  height: var(--stroke-hairline);
  content: '';
  background: var(--color-hairline);
}
</style>
