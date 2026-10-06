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
import { reasonsBetween, type Side } from '../../b/kit/reasons'

// The body of a profile in layout C (the owner's option 4 of layout-sketches/c-profil), under
// CProfileHead: a facts sheet as Libellus' book page lists a book's facts (what she reads, drinks,
// does, where she was, where to find her), what the two of you share on a raised card lit by that
// book's cover, her books on one shelf (Top 3, then SuB, each named), her screens, what is not hers.
//
// Same props as the app's ProfileBody, so "Mein Profil" and the member sheet render this body
// unchanged; `layout` is ignored (Libellus has one way of showing a profile).
//
// No counts (the owner: what she reads and where she was matters, not how many), and nothing is
// said twice: her emojis and her words stand only in the head, her weekends only in the facts.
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

/** The facts sheet, in the order of the owner's sketch: what she reads, drinks, does, where she was, where to find her. */
type Fact = { label: string; value: string; testid?: string; href?: string; aria?: string }
const facts = computed<Fact[]>(() => {
  const list: Fact[] = []
  const reads = [props.genres.join(', '), props.more?.readingLanguage === 'mixed' ? 'auf Deutsch & Englisch' : language.value ? `auf ${language.value}` : null].filter(Boolean).join(' · ')
  if (reads) list.push({ label: 'Liest', value: reads, testid: 'profile.genre' })
  if (drinks.value.length) list.push({ label: 'Trinkt', value: drinks.value.join(', ') })
  if (hobbies.value.length) list.push({ label: moreCopy.hobbies, value: hobbies.value.join(', ') })
  if (props.host) list.push({ label: 'Dabei', value: shell.profile.weekendsHost, testid: 'profile.weekendsHost' })
  else if (props.weekends.length) list.push({ label: 'Dabei', value: props.weekends.join(', '), testid: 'profile.weekends' })
  if (props.handles?.instagram) {
    list.push({
      label: 'Instagram',
      value: moreCopy.instagramLink(props.handles.instagram),
      href: instagramUrl(props.handles.instagram),
      aria: moreCopy.instagramLabel(props.handles.instagram),
      testid: 'profile.instagram',
    })
  }
  if (props.handles?.goodreads) list.push({ label: 'Goodreads', value: props.handles.goodreads, testid: 'profile.goodreads' })
  return list
})
</script>

<template>
  <div class="flex flex-col gap-xl">
    <!-- The facts sheet, as Libellus' book page lists a book's facts: a mono label on the left, the
         value on the right, a hairline under each. Everything she likes, where she was and where
         to find her, once. Her emojis and her words stand in the head (CProfileHead). -->
    <dl v-if="facts.length" class="facts" data-testid="profile.facts">
      <template v-for="fact in facts" :key="fact.label">
        <dt class="eyebrow">{{ fact.label }}</dt>
        <dd class="text-subhead text-ink" :data-testid="fact.testid">
          <a v-if="fact.href" :href="fact.href" target="_blank" rel="noopener" class="underline decoration-hairline-strong underline-offset-4" :aria-label="fact.aria">{{ fact.value }}</a>
          <template v-else>{{ fact.value }}</template>
        </dd>
      </template>
    </dl>
    <p v-if="own && handles && (handles.instagram || handles.goodreads)" class="-mt-lg text-caption text-ink-faint">{{ moreCopy.onlineOwnNote }}</p>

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

    <!-- Her books on one shelf: the Top 3 first, then the SuB, each named under its title. -->
    <section v-if="top.length || sub.length || own" data-testid="profile.books">
      <div class="flex h-(--size-touch) items-center justify-between">
        <h2 class="eyebrow">{{ own ? 'Deine Bücher' : 'Ihre Bücher' }}</h2>
      </div>
      <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs">
        <div v-for="book in top" :key="`top-${book.title}`" class="flex w-(--size-cover-lg) shrink-0 flex-col gap-sm" data-testid="profile.top">
          <CCover :title="book.title" :author="book.author" size="lg" glow decorative />
          <span class="flex flex-col gap-xxs">
            <span class="book-title line-clamp-2 text-caption text-ink">{{ book.title }}</span>
            <span class="text-meta text-ink-faint">{{ shell.profile.top }}</span>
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
        <div v-for="book in sub" :key="`sub-${book.title}`" class="flex w-(--size-cover-lg) shrink-0 flex-col gap-sm" data-testid="profile.sub">
          <CCover :title="book.title" :author="book.author" size="lg" decorative />
          <span class="flex flex-col gap-xxs">
            <span class="book-title line-clamp-2 text-caption text-ink">{{ book.title }}</span>
            <span class="text-meta text-ink-faint">SuB</span>
          </span>
        </div>
      </div>
    </section>

    <section v-if="screens.length" data-testid="profile.screens">
      <div class="flex h-(--size-touch) items-center justify-between">
        <h2 class="eyebrow">Serien &amp; Filme</h2>
      </div>
      <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs">
        <div v-for="title in screens" :key="title" class="flex w-(--size-cover-md) shrink-0 flex-col gap-sm">
          <CCover :title="title" kind="screen" size="md" decorative />
          <span class="book-title line-clamp-2 text-meta text-ink-muted">{{ title }}</span>
        </div>
      </div>
    </section>

    <section v-if="hate.length" data-testid="profile.hate">
      <div class="flex h-(--size-touch) items-center justify-between">
        <h2 class="eyebrow">{{ shell.profile.hate }}</h2>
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
  </div>
</template>

<style scoped>
/* Libellus' book facts: a mono label column, the value beside it, a hairline under each pair. */
.facts {
  display: grid;
  grid-template-columns: 6rem 1fr;
  margin: 0;
  border-top: var(--stroke-hairline) solid var(--color-hairline-strong);
}
.facts dt,
.facts dd {
  margin: 0;
  padding-block: 11px;
  border-bottom: var(--stroke-hairline) solid var(--color-hairline);
}
.facts dt {
  line-height: 20px;
}
.facts dd {
  line-height: 20px;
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
