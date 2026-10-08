<script setup lang="ts">
import { shell } from '~/copy/shell'
import { drinkNames, hobbyNames, moreCopy } from '~/copy/more'
import type { Reason } from '~/data/matching'
import { goodreadsLink, instagramUrl, type Handles, type MoreAboutMe } from '~/data/more'
import type { Book } from '~/data/profile'

// The body of a profile (layout C, the owner's option 4 of layout-sketches/c-profil), under
// ProfileHead on Mein Profil and the member sheet, alone in the Orga's member detail:
//
// - a facts sheet, as Libellus' book page lists a book's facts: what she reads, drinks, does,
//   where she was, where to find her (the handles only where the viewer may see them:
//   herself, a connected member, the Orga);
// - „Was euch verbindet“ (ProfileShared), when the screen passes `shared` (the sheet only);
// - her books on one shelf, „Ihre / Deine Bücher“: the Top 3 first, then the SuB, each
//   labelled under its title;
// - Serien & Filme as posters; Nicht meins as quiet rows.
//
// No counts (the owner: which books and weekends, not how many), and nothing is said twice:
// with `withHead` her emojis and her words stand in the head above, so the body leaves them
// out; without a head (the Orga's member detail) it shows them first. A part with nothing in
// it is left out. The host picks no weekends: „Dabei“ says she is at all of them.
// `layout` is the old Kacheln / Offen switch, kept for callers and ignored.
const props = withDefaults(
  defineProps<{
    /** Titles of her weekends. Ignored for the host. */
    weekends: string[]
    /** She is the host: "Bei allen Wochenenden dabei, als Gastgeberin" instead of her weekends. */
    host?: boolean
    /** Genres as they read, up to three (label, or her own wording for "Andere"). */
    genres: string[]
    hate: Book[]
    top: Book[]
    about: string | null
    /** "Mehr über dich" (optional fields); absent or empty parts are not shown. */
    more?: MoreAboutMe | null
    /** Instagram and Goodreads/READO, only where the viewer may see them (connected, herself, the Orga). */
    handles?: Handles | null
    /** Her own profile: „Deine Bücher“, the way to fill up the Top 3, who else sees the handles. */
    own?: boolean
    /** ProfileHead stands above and carries her emojis and her words. */
    withHead?: boolean
    /** „Was euch verbindet“ (`sharedWith()`): undefined or null shows no card, [] the quiet sentence. */
    shared?: readonly Reason[] | null
    layout?: 'kacheln' | 'offen'
    /**
     * Her own shelf's empty places while the Top 3 is not full: `link` (the default) one dashed place that
     * leads to Profil bearbeiten, `search` one dashed place that asks for the book search right there
     * (`add`; Mein Profil of a complete profile), and the same after her SuB while it has one to two
     * books, `slots` every empty place as a quiet dashed outline (the wizard's preview, where the form is
     * right below), `none` nothing.
     */
    addTop?: 'link' | 'search' | 'slots' | 'none'
  }>(),
  { host: false, more: null, handles: null, own: false, withHead: false, shared: null, layout: 'kacheln', addTop: 'link' },
)
/** `addTop="search"`: a „+“ on her shelf was tapped, for the book search of that list. */
const emit = defineEmits<{ add: [list: 'top' | 'sub'] }>()

const facts = shell.profile.facts
const sub = computed(() => props.more?.subBooks ?? [])
const screens = computed(() => props.more?.screens ?? [])
const posters = computed(() => props.more?.screenCovers ?? [])
const hobbies = computed(() => (props.more ? hobbyNames(props.more) : []))
const drinks = computed(() => (props.more ? drinkNames(props.more) : []))
const language = computed(() => (props.more?.readingLanguage ? facts.readsIn(props.more.readingLanguage) : null))
const emojis = computed(() => (props.withHead ? [] : (props.more?.emojis ?? [])))
const instagram = computed(() => props.handles?.instagram || null)
const goodreads = computed(() => props.handles?.goodreads || null)
/** Her Goodreads/READO entry as a link when it is one (a name stays text). */
const goodreadsHref = computed(() => goodreadsLink(goodreads.value))
const weekendsShown = computed(() => props.host || props.weekends.length > 0)
const hasFacts = computed(
  () =>
    props.genres.length > 0 ||
    !!language.value ||
    drinks.value.length > 0 ||
    hobbies.value.length > 0 ||
    weekendsShown.value ||
    !!instagram.value ||
    !!goodreads.value,
)
/** Everything she named, for the shared book's cover. */
const books = computed(() => [...props.top, ...sub.value, ...props.hate])
</script>

<template>
  <div class="flex flex-col gap-xl">
    <!-- Without a head above (the Orga): her emojis and her words first. -->
    <div v-if="!withHead && (emojis.length || about)" class="flex flex-col gap-sm">
      <p v-if="emojis.length" class="body-emojis" :aria-label="emojis.join(' ')" data-testid="profile.emojis">
        <span v-for="emoji in emojis" :key="emoji" aria-hidden="true" data-testid="profile.emoji">{{ emoji }}</span>
      </p>
      <p v-if="about" class="body-quote text-callout text-ink" data-testid="profile.about">{{ about }}</p>
    </div>

    <!-- The facts sheet: a mono label on the left, the value on the right, a hairline under each. -->
    <div v-if="hasFacts" class="flex flex-col gap-sm">
      <dl class="facts" data-testid="profile.facts">
        <template v-if="genres.length || language">
          <dt class="eyebrow">{{ facts.reads }}</dt>
          <dd class="text-subhead text-ink" data-testid="profile.genres">
            <template v-for="(name, index) in genres" :key="name">
              <template v-if="index">, </template><span data-testid="profile.genre">{{ name }}</span>
            </template>
            <template v-if="language">
              <template v-if="genres.length"> · </template><span data-testid="profile.readingLanguage">{{ language }}</span>
            </template>
          </dd>
        </template>
        <template v-if="drinks.length">
          <dt class="eyebrow">{{ facts.drinks }}</dt>
          <dd class="text-subhead text-ink" data-testid="profile.drinks">
            <template v-for="(name, index) in drinks" :key="name">
              <template v-if="index">, </template><span data-testid="profile.drink">{{ name }}</span>
            </template>
          </dd>
        </template>
        <template v-if="hobbies.length">
          <dt class="eyebrow">{{ facts.hobbies }}</dt>
          <dd class="text-subhead text-ink" data-testid="profile.hobbies">
            <template v-for="(name, index) in hobbies" :key="name">
              <template v-if="index">, </template><span data-testid="profile.hobby">{{ name }}</span>
            </template>
          </dd>
        </template>
        <template v-if="weekendsShown">
          <dt class="eyebrow">{{ facts.weekends }}</dt>
          <dd v-if="host" class="text-subhead text-ink" data-testid="profile.weekends">
            <span data-testid="profile.weekendsHost">{{ shell.profile.weekendsHost }}</span>
          </dd>
          <dd v-else class="text-subhead text-ink" data-testid="profile.weekends">{{ weekends.join(', ') }}</dd>
        </template>
        <template v-if="instagram">
          <dt class="eyebrow">{{ facts.instagram }}</dt>
          <dd class="min-w-0 text-subhead text-ink">
            <a
              :href="instagramUrl(instagram)"
              target="_blank"
              rel="noopener noreferrer"
              class="underline decoration-hairline-strong underline-offset-4"
              :aria-label="moreCopy.instagramLabel(instagram)"
              data-testid="profile.instagram"
            >
              {{ moreCopy.instagramLink(instagram) }}
            </a>
          </dd>
        </template>
        <template v-if="goodreads">
          <dt class="eyebrow">{{ facts.goodreads }}</dt>
          <dd v-if="goodreadsHref" class="min-w-0 truncate text-subhead text-ink">
            <a
              :href="goodreadsHref.href"
              target="_blank"
              rel="noopener noreferrer"
              class="underline decoration-hairline-strong underline-offset-4"
              :aria-label="moreCopy.goodreadsLabel(goodreadsHref.site, goodreadsHref.name)"
              data-testid="profile.goodreads"
            >
              {{ moreCopy.goodreadsLink(goodreadsHref.site, goodreadsHref.name) }}
            </a>
          </dd>
          <dd v-else class="min-w-0 truncate text-subhead text-ink" data-testid="profile.goodreads">{{ goodreads }}</dd>
        </template>
      </dl>
    </div>

    <ProfileShared v-if="shared" :reasons="shared" :books="books" />

    <!-- Her books on one shelf: the Top 3 first, then the SuB, each named under its title. -->
    <section v-if="top.length || sub.length || (own && addTop !== 'none')" data-testid="profile.books">
      <div class="flex h-(--size-touch) items-center">
        <h2 class="eyebrow">{{ own ? shell.profile.books.own : shell.profile.books.hers }}</h2>
      </div>
      <!-- `data-shelf` names each place, so a book added on the spot can move the rest aside (shelfFlight.ts). -->
      <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs" data-testid="profile.shelf">
        <div
          v-for="book in top"
          :key="`top-${book.title}`"
          class="flex w-(--size-cover-lg) shrink-0 flex-col gap-sm"
          :data-shelf="`top-${book.title}`"
          data-testid="profile.top"
        >
          <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover ?? null" size="lg" glow decorative />
          <span class="flex flex-col gap-xxs">
            <span class="book-title line-clamp-2 text-caption text-ink">{{ book.title }}</span>
            <span class="text-meta text-ink-faint">{{ shell.profile.top }}</span>
          </span>
        </div>
        <NuxtLink
          v-if="own && addTop === 'link' && top.length < 3"
          to="/profil/bearbeiten/top"
          class="flex aspect-2/3 w-(--size-cover-lg) shrink-0 self-start items-center justify-center rounded-cover border border-dashed border-hairline-strong text-ink-faint"
          :aria-label="shell.profile.books.addTop"
          data-testid="profile.addTop"
        >
          <UiIcon name="plus" :size="20" />
        </NuxtLink>
        <button
          v-else-if="own && addTop === 'search' && top.length < 3"
          type="button"
          class="add-place flex aspect-2/3 w-(--size-cover-lg) shrink-0 self-start items-center justify-center rounded-cover border border-dashed border-hairline-strong text-ink-faint"
          :aria-label="shell.profile.books.addTop"
          data-shelf="add-top"
          data-testid="profile.addTop"
          @click="emit('add', 'top')"
        >
          <UiIcon name="plus" :size="20" />
        </button>
        <template v-else-if="own && addTop === 'slots'">
          <span
            v-for="place in Math.max(0, 3 - top.length)"
            :key="`slot-${place}`"
            class="aspect-2/3 w-(--size-cover-lg) shrink-0 self-start rounded-cover border border-dashed border-hairline-strong"
            aria-hidden="true"
          />
        </template>
        <div
          v-for="book in sub"
          :key="`sub-${book.title}`"
          class="flex w-(--size-cover-lg) shrink-0 flex-col gap-sm"
          :data-shelf="`sub-${book.title}`"
          data-testid="profile.sub"
        >
          <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover ?? null" size="lg" decorative />
          <span class="flex flex-col gap-xxs">
            <span class="book-title line-clamp-2 text-caption text-ink">{{ book.title }}</span>
            <span class="text-meta text-ink-faint">{{ shell.profile.books.sub }}</span>
          </span>
        </div>
        <!-- Her SuB's empty place, once she keeps one there (Mehr über dich stays optional). -->
        <button
          v-if="own && addTop === 'search' && sub.length > 0 && sub.length < 3"
          type="button"
          class="add-place flex aspect-2/3 w-(--size-cover-lg) shrink-0 self-start items-center justify-center rounded-cover border border-dashed border-hairline-strong text-ink-faint"
          :aria-label="shell.profile.books.addSub"
          data-shelf="add-sub"
          data-testid="profile.addSub"
          @click="emit('add', 'sub')"
        >
          <UiIcon name="plus" :size="20" />
        </button>
      </div>
    </section>

    <section v-if="screens.length" data-testid="profile.screens">
      <div class="flex h-(--size-touch) items-center">
        <h2 class="eyebrow">{{ shell.profile.screens }}</h2>
      </div>
      <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs">
        <div v-for="(title, index) in screens" :key="title" class="flex w-(--size-cover-md) shrink-0 flex-col gap-sm">
          <UiCover :title="title" :src="posters[index] ?? null" kind="screen" size="md" decorative />
          <span class="book-title line-clamp-2 text-meta text-ink-muted" data-testid="profile.screen">{{ title }}</span>
        </div>
      </div>
    </section>

    <section v-if="hate.length" data-testid="profile.hate">
      <div class="flex h-(--size-touch) items-center">
        <h2 class="eyebrow">{{ shell.profile.hate }}</h2>
      </div>
      <ul class="flex flex-col">
        <li v-for="book in hate" :key="book.title" class="hate-row flex items-center gap-ms py-ms">
          <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover ?? null" size="sm" class="faded" decorative />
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
  grid-template-columns: 6rem minmax(0, 1fr);
  margin: 0;
  border-top: var(--stroke-hairline) solid var(--color-hairline-strong);
}
.facts dt,
.facts dd {
  margin: 0;
  padding-block: 11px;
  line-height: 20px;
  border-bottom: var(--stroke-hairline) solid var(--color-hairline);
}

/* Her emojis and words, where no head above carries them. */
.body-emojis {
  display: flex;
  gap: 0.35em;
  font-size: 24px;
  line-height: 1.2;
}
.body-quote {
  font-family: var(--font-serif);
  font-style: italic;
}

/* An empty place on her shelf that opens the book search: pressed, it gives a little (Libellus' press). */
.add-place {
  transition:
    transform var(--duration-instant) var(--ease-standard),
    background-color var(--duration-quick) var(--ease-standard);
}
.add-place:active {
  transform: scale(0.97);
}
@media (hover: hover) {
  .add-place:hover {
    background-color: var(--color-fill);
  }
}

/* A book she cannot stand: the cover a little withdrawn. */
.faded {
  filter: grayscale(0.55);
  opacity: 0.85;
}

/* Libellus' inset divider under the text. */
.hate-row {
  position: relative;
}
.hate-row + .hate-row::before {
  position: absolute;
  top: 0;
  right: 0;
  left: calc(var(--size-cover-sm) + var(--spacing-ms));
  height: var(--stroke-hairline);
  content: '';
  background: var(--color-hairline);
}
</style>
