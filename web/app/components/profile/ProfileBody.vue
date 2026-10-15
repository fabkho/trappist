<script setup lang="ts">
import { shell } from '~/copy/shell'
import { weekendsLine, type ListedWeekend } from '~/copy/volumes'
import { drinkNames, hobbyNames, moreCopy, petNames, readingFormatNames, subSizeLine } from '~/copy/more'
import type { Reason } from '~/data/matching'
import PlatformMark from '~/components/profile-edit/PlatformMark.vue'
import ProfileAuthors from './ProfileAuthors.vue'
import ProfileRecommend from './ProfileRecommend.vue'
import { AUTOBUY_MAX, goodreadsLink, PLATFORMS, platformUrl, SCREENS_MAX, type Handles, type MoreAboutMe } from '~/data/more'
import { BOOKS_MAX, TOP_BOOKS_MIN, type Book } from '~/data/profile'

// The body of a profile (layout C, the owner's option 4 of layout-sketches/c-profil), under
// ProfileHead on Mein Profil and the member sheet, alone in the Orga's member detail:
//
// - a facts sheet, as Libellus' book page lists a book's facts: what she reads, drinks, does,
//   which Volumes she was at;
// - „Online“: under its own eyebrow, one row per link she filled in (the handles only where the viewer may see them:
//   herself, a connected member, the Orga), further rows of the facts' style (label left, link out with ↗ right);
// - her dream city („Würde gern mal leben in“) is one more row of that facts sheet;
// - „Auto-Buy-Autor:innen“: a row of round photos right under Online (ProfileAuthors, the books' scroller);
// - „Was euch verbindet“ (ProfileShared), when the screen passes `shared` (the sheet only);
// - „Empfiehlt jedem“ (ProfileRecommend): the one book she recommends, a card with her sentence as a quote; a tap on another
//   member's card opens the book sheet;
// - her books in three piles, each its own part under its own heading (the owner: Lieblingsbücher
//   and SuB in one row made no sense), each the same row of covers with the title under each
//   (ProfileShelf, up to ten books, scrolling sideways): „Lieblingsbücher“, „SuB-Leichen“,
//   „Hat mir nicht gefallen“;
// - Serien & Filme as posters: the same row of covers (ProfileShelf, `kind="screen"`).
//
// No counts (the owner: which books and weekends, not how many), and nothing is said twice:
// with `withHead` her emojis and her words stand in the head above, so the body leaves them
// out; without a head (the Orga's member detail) it shows them first. A part with nothing in
// it is left out. The host picks no weekends: „Wochenenden“ says she is at all of them.
// `layout` is the old Kacheln / Offen switch, kept for callers and ignored.
const props = withDefaults(
  defineProps<{
    /** Her weekends as they read („Volume 3“, „Weekend London“) and when they were. Ignored for the host. */
    weekends: ListedWeekend[]
    /** She is the host: "Bei allen Volumes dabei, als Gastgeberin" instead of her Volumes. */
    host?: boolean
    /** Genres as they read, up to three (label, or her own wording for "Andere"). */
    genres: string[]
    hate: Book[]
    top: Book[]
    about: string | null
    /** "Mehr über dich" (optional fields); absent or empty parts are not shown. */
    more?: MoreAboutMe | null
    /** Her six links (Online), only where the viewer may see them (connected, herself, the Orga). */
    handles?: Handles | null
    /** Her own profile: the ways to fill up her Lieblingsbücher (and, on Mein Profil, her SuB-Leichen). */
    own?: boolean
    /** ProfileHead stands above and carries her emojis and her words. */
    withHead?: boolean
    /** „Was euch verbindet“ (`sharedWith()`): undefined or null shows no card, [] the quiet sentence. */
    shared?: readonly Reason[] | null
    layout?: 'kacheln' | 'offen'
    /** Another member's books are buttons: a tap emits `open-book` (the member sheet shows the book, MemberBookSheet, outside its drawer). */
    openBooks?: boolean
    /**
     * Her own shelves' empty places: `link` (the default) one dashed place after Lieblingsbücher that are not full (ten),
     * leading to Profil bearbeiten; `search` one dashed place after the Lieblingsbücher and one after the SuB-Leichen
     * while each has room, asking for the book search right there (`add`; Mein Profil of a complete
     * profile; an empty SuB is then just its place and what a SuB is); `slots` every missing one of the first three
     * Lieblingsbücher as a quiet dashed outline (the wizard's preview, where the form is right below); `none` nothing.
     */
    addTop?: 'link' | 'search' | 'slots' | 'none'
  }>(),
  { host: false, more: null, handles: null, own: false, withHead: false, shared: null, layout: 'kacheln', addTop: 'link' },
)
/** `addTop="search"`: a „+“ on her shelf was tapped, for the book search of that list. */
const emit = defineEmits<{ add: [list: 'top' | 'sub']; 'open-book': [book: Book] }>()

const facts = shell.profile.facts
const sub = computed(() => props.more?.subBooks ?? [])
const screens = computed(() => props.more?.screens ?? [])
const hobbies = computed(() => (props.more ? hobbyNames(props.more) : []))
const drinks = computed(() => (props.more ? drinkNames(props.more) : []))
const formats = computed(() => (props.more ? readingFormatNames(props.more.readingFormats) : []))
const pets = computed(() => (props.more ? petNames(props.more.pets) : []))
/** The city she would like to live in: one more row of the facts sheet. */
const dreamCity = computed(() => props.more?.dreamCity ?? null)
/** The book she recommends to everyone, a card of its own under the shared reasons. */
const recommend = computed(() => props.more?.recommend ?? null)
const subLine = computed(() => (props.more ? subSizeLine(props.more) : ''))
/** Her Auto-Buy-Autor:innen, in her order: a row of round photos under „Online“. */
const autobuy = computed(() => props.more?.autobuyAuthors ?? [])
const language = computed(() => (props.more?.readingLanguage ? facts.readsIn(props.more.readingLanguage) : null))
const emojis = computed(() => (props.withHead ? [] : (props.more?.emojis ?? [])))
/**
 * Her links as rows: the row is the link (new tab). Goodreads reads „Profil öffnen“ when it is a link and
 * her name as plain text, no link, when it is a legacy name; the others read @name.
 */
const online = computed(() =>
  PLATFORMS.flatMap((platform) => {
    const value = props.handles?.[platform]
    if (!value) return []
    const label = facts[platform]
    const href = platformUrl(platform, value)
    if (platform === 'goodreads') {
      const link = goodreadsLink(value)
      return [{ platform, label, href, text: href ? facts.openProfile : value, aria: moreCopy.goodreadsLabel('Goodreads', link?.name ?? null) }]
    }
    // Fable and Bookie are links to her profile with no name to show.
    if (platform === 'fable' || platform === 'bookie') {
      return [{ platform, label, href, text: facts.openProfile, aria: moreCopy.profileLabel(label as 'Fable' | 'Bookie') }]
    }
    return [{ platform, label, href, text: moreCopy.nameLink(value), aria: moreCopy.nameLabel(value, label) }]
  }),
)
const weekendsShown = computed(() => props.host || props.weekends.length > 0)
const hasFacts = computed(
  () =>
    props.genres.length > 0 ||
    !!language.value ||
    formats.value.length > 0 ||
    !!subLine.value ||
    drinks.value.length > 0 ||
    hobbies.value.length > 0 ||
    pets.value.length > 0 ||
    !!dreamCity.value ||
    weekendsShown.value,
)
/** Mein Profil's „+“ after her SuB-Leichen while there is room (an empty pile is just that place). */
const subPlace = computed(() => props.own && props.addTop === 'search' && sub.value.length < BOOKS_MAX)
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
        <template v-if="formats.length">
          <dt class="eyebrow">{{ facts.format }}</dt>
          <dd class="text-subhead text-ink" data-testid="profile.formats">
            <template v-for="(name, index) in formats" :key="name">
              <template v-if="index">, </template><span data-testid="profile.format">{{ name }}</span>
            </template>
          </dd>
        </template>
        <template v-if="subLine">
          <dt class="eyebrow">{{ facts.sub }}</dt>
          <dd class="text-subhead text-ink" data-testid="profile.subSize">{{ subLine }}</dd>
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
        <template v-if="pets.length">
          <dt class="eyebrow">{{ facts.pets }}</dt>
          <dd class="text-subhead text-ink" data-testid="profile.pets">
            <template v-for="(name, index) in pets" :key="name">
              <template v-if="index">, </template><span data-testid="profile.pet">{{ name }}</span>
            </template>
          </dd>
        </template>
        <template v-if="dreamCity">
          <dt class="eyebrow">{{ facts.dreamCity }}</dt>
          <dd class="text-subhead text-ink break-words" data-testid="profile.dreamCity">{{ dreamCity }}</dd>
        </template>
        <template v-if="weekendsShown">
          <dt class="eyebrow">{{ facts.weekends }}</dt>
          <dd v-if="host" class="text-subhead text-ink" data-testid="profile.weekends">
            <span data-testid="profile.weekendsHost">{{ shell.profile.weekendsHost }}</span>
          </dd>
          <dd v-else class="text-subhead text-ink" data-testid="profile.weekends">{{ weekendsLine(weekends) }}</dd>
        </template>
      </dl>
    </div>

    <!-- Online: her links as further rows of the same facts sheet, under their own eyebrow: the platform's name
         at the left, the link (or her plain name) at the right; the value is the tap target. -->
    <section v-if="online.length" aria-labelledby="profile-online" data-testid="profile.online">
      <div class="flex h-(--size-touch) items-center">
        <h2 id="profile-online" class="eyebrow">{{ facts.online }}</h2>
      </div>
      <dl class="facts facts-links">
        <template v-for="link in online" :key="link.platform">
          <dt class="eyebrow flex items-center gap-sm"><PlatformMark :platform="link.platform" />{{ link.label }}</dt>
          <dd class="text-subhead">
            <a
              v-if="link.href"
              :href="link.href"
              target="_blank"
              rel="noopener noreferrer"
              class="facts-link text-accent-ink"
              :aria-label="link.aria"
              :data-testid="`profile.${link.platform}`"
            >
              <span class="truncate underline decoration-hairline-strong underline-offset-3">{{ link.text }}</span>
              <UiIcon name="external" :size="14" class="shrink-0" />
            </a>
            <span v-else class="facts-link text-ink" :data-testid="`profile.${link.platform}`">
              <span class="truncate">{{ link.text }}</span>
            </span>
          </dd>
        </template>
      </dl>
    </section>

    <!-- Auto-Buy-Autor:innen: right under Online, a row of round photos (ProfileAuthors, the books' scroller). Left
         out when empty, except on her own profile, where a „+“ place leads to Profil bearbeiten (as the books' rows). -->
    <ProfileAuthors
      v-if="autobuy.length || (own && (addTop === 'link' || addTop === 'search'))"
      id="profile-autobuy"
      :heading="shell.profile.autobuy"
      :authors="autobuy"
      :testids="{ section: 'profile.autobuy', shelf: 'profile.autobuyShelf', author: 'profile.autobuyAuthor' }"
    >
      <NuxtLink
        v-if="own && (addTop === 'link' || addTop === 'search') && autobuy.length < AUTOBUY_MAX"
        to="/profil/bearbeiten?feld=autobuy"
        class="flex size-(--size-cover-md) shrink-0 items-center justify-center rounded-pill border border-dashed border-hairline-strong text-ink-faint"
        :aria-label="shell.profile.books.addAuthor"
        data-testid="profile.addAutobuy"
      >
        <UiIcon name="plus" :size="20" />
      </NuxtLink>
    </ProfileAuthors>

    <ProfileShared v-if="shared" :reasons="shared" :books="books" />

    <!-- „Empfiehlt jedem“: the one book she recommends, as a card. On her own profile a dashed place stands in while she has none. -->
    <ProfileRecommend
      v-if="recommend || (own && (addTop === 'link' || addTop === 'search'))"
      :book="recommend"
      :own="own"
      :openable="openBooks"
      @open="emit('open-book', $event)"
    />

    <!-- Her books in three piles, each its own part under its own heading and each the same row of
         covers with the title under each: Lieblingsbücher, SuB-Leichen, Hat mir nicht gefallen (up to ten books
         apiece; the row scrolls sideways). On her own profile a „+“ place follows the books while
         there is room. A SuB that is empty is left out, except on Mein Profil, where its „+“ starts it;
         what a SuB is stands under its heading (the owner asked). -->
    <ProfileShelf
      v-if="top.length || (own && addTop !== 'none')"
      id="profile-top"
      :heading="shell.profile.top"
      :books="top"
      kind="top"
      glow
      :openable="openBooks"
      :testids="{ section: 'profile.books', shelf: 'profile.topShelf', book: 'profile.top' }"
      @open="emit('open-book', $event as Book)"
    >
      <NuxtLink
        v-if="own && addTop === 'link' && top.length < BOOKS_MAX"
        to="/profil/bearbeiten?feld=top"
        class="flex aspect-2/3 w-(--size-cover-lg) shrink-0 self-start items-center justify-center rounded-cover border border-dashed border-hairline-strong text-ink-faint"
        :aria-label="shell.profile.books.addTop"
        data-testid="profile.addTop"
      >
        <UiIcon name="plus" :size="20" />
      </NuxtLink>
      <button
        v-else-if="own && addTop === 'search' && top.length < BOOKS_MAX"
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
          v-for="place in Math.max(0, TOP_BOOKS_MIN - top.length)"
          :key="`slot-${place}`"
          class="aspect-2/3 w-(--size-cover-lg) shrink-0 self-start rounded-cover border border-dashed border-hairline-strong"
          aria-hidden="true"
        />
      </template>
    </ProfileShelf>

    <ProfileShelf
      v-if="sub.length || subPlace"
      id="profile-sub"
      :heading="shell.profile.books.sub"
      :hint="shell.profile.books.subHint"
      :books="sub"
      kind="sub"
      :testids="{ section: 'profile.subs', shelf: 'profile.subShelf', book: 'profile.sub', hint: 'profile.subHint' }"
    >
      <button
        v-if="subPlace"
        type="button"
        class="add-place flex aspect-2/3 w-(--size-cover-lg) shrink-0 self-start items-center justify-center rounded-cover border border-dashed border-hairline-strong text-ink-faint"
        :aria-label="shell.profile.books.addSub"
        data-shelf="add-sub"
        data-testid="profile.addSub"
        @click="emit('add', 'sub')"
      >
        <UiIcon name="plus" :size="20" />
      </button>
    </ProfileShelf>

    <ProfileShelf
      v-if="hate.length"
      id="profile-hate"
      :heading="shell.profile.hate"
      :books="hate"
      kind="hate"
      :openable="openBooks"
      :testids="{ section: 'profile.hate', shelf: 'profile.hateShelf', book: 'profile.hateBook' }"
      @open="emit('open-book', $event as Book)"
    />

    <!-- Lieblings-Serien & Filme: the same row of covers, with their posters (TMDB's, kept by us). On her own
         profile a „+“ place follows while there is room: the way to Profil bearbeiten. -->
    <ProfileShelf
      v-if="screens.length"
      id="profile-screens"
      :heading="shell.profile.screens"
      :books="screens"
      kind="screen"
      :testids="{ section: 'profile.screens', shelf: 'profile.screensShelf', book: 'profile.screen' }"
    >
      <NuxtLink
        v-if="own && (addTop === 'link' || addTop === 'search') && screens.length < SCREENS_MAX"
        to="/profil/bearbeiten?feld=screens"
        class="flex aspect-2/3 w-(--size-cover-lg) shrink-0 self-start items-center justify-center rounded-cover border border-dashed border-hairline-strong text-ink-faint"
        :aria-label="shell.profile.books.addScreen"
        data-testid="profile.addScreen"
      >
        <UiIcon name="plus" :size="20" />
      </NuxtLink>
    </ProfileShelf>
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

/* The links: each row a fingertip tall, the whole value the tap target; the label column has room for the
   platform's mark and INSTAGRAM. */
.facts-links {
  grid-template-columns: 8.75rem minmax(0, 1fr);
}
.facts-links dt,
.facts-links dd {
  display: flex;
  align-items: center;
  min-height: var(--size-touch);
  padding-block: 0;
}
.facts-link {
  display: flex;
  align-items: center;
  gap: var(--spacing-xs);
  min-width: 0;
  min-height: var(--size-touch);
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
</style>
