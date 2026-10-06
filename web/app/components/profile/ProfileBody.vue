<script setup lang="ts">
import type { Book } from '~/data/profile'
import type { Handles, MoreAboutMe } from '~/data/more'
import { shell } from '~/copy/shell'

// The parts of a profile — Wochenenden, Lieblingsgenres, Nicht meins, Top 3,
// "Mehr über dich" (SuB-Leichen, Serien & Filme; after Über mich: Lesesprache,
// Emojis, Drink, Hobbys, Online), Über mich — drawn from plain facts, so "Mein Profil" and the map's profile
// sheet render the very same body (docs/DESIGN.md §7). It knows nothing of who
// is looking: the head, the actions and the frame belong to the screen.
//
// - `kacheln` (decided): the Inbox's Bento tiles.
// - `offen`: the documented alternative — no containers, hairlines and
//   whitespace group. Kept switchable with this one prop, not the default.
//
// A part with nothing in it is left out, which is how an unfinished profile
// shows "what she has so far"; a finished one always has the required parts.
// The host (Gastgeberin) picks no weekends: she is at all of them, so her
// weekends part is one line instead of the chips (any she picked before are
// not shown).
const props = withDefaults(
  defineProps<{
    /** Titles of her weekends; the count is their number. Ignored for the host. */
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
    /** Her own profile: the handles say who else sees them. */
    own?: boolean
    layout?: 'kacheln' | 'offen'
  }>(),
  { layout: 'kacheln', host: false, more: null, handles: null, own: false },
)

const hasPair = computed(() => props.genres.length > 0 || props.hate.length > 0)
</script>

<template>
  <!-- Kacheln -->
  <div v-if="layout === 'kacheln'" class="flex flex-col gap-sm">
    <AppTile v-if="host" data-testid="profile.weekends">
      <SectionLabel>{{ shell.profile.weekends }}</SectionLabel>
      <p class="mt-sm text-body text-ink-muted" data-testid="profile.weekendsHost">{{ shell.profile.weekendsHost }}</p>
    </AppTile>
    <AppTile v-else-if="weekends.length" data-testid="profile.weekends">
      <div class="flex items-center gap-sm">
        <SectionLabel class="min-w-0 flex-1">{{ shell.profile.weekends }}</SectionLabel>
        <span class="shrink-0 text-caption tabular-nums text-ink-faint" data-testid="profile.weekendCount">
          {{ weekends.length }}
        </span>
      </div>
      <SparkleList class="mt-sm">
        <SparkleItem v-for="title in weekends" :key="title">{{ title }}</SparkleItem>
      </SparkleList>
    </AppTile>

    <div v-if="hasPair" class="grid gap-sm" :class="genres.length && hate.length ? 'grid-cols-2' : 'grid-cols-1'">
      <AppTile v-if="genres.length" data-testid="profile.genres">
        <SectionLabel>{{ shell.profile.genres }}</SectionLabel>
        <SparkleList class="mt-sm">
          <SparkleItem v-for="name in genres" :key="name" :compact="hate.length > 0" data-testid="profile.genre">{{ name }}</SparkleItem>
        </SparkleList>
      </AppTile>

      <AppTile v-if="hate.length" data-testid="profile.hate">
        <SectionLabel>{{ shell.profile.hate }}</SectionLabel>
        <ul class="mt-sm flex list-none flex-col gap-xs p-0">
          <li v-for="book in hate" :key="book.title" class="text-label text-ink-muted">
            {{ book.title }}
            <span v-if="book.author" class="block text-caption text-ink-faint">{{ book.author }}</span>
          </li>
        </ul>
      </AppTile>
    </div>

    <AppTile v-if="top.length" data-testid="profile.top">
      <SectionLabel>{{ shell.profile.top }}</SectionLabel>
      <SparkleList class="mt-sm">
        <SparkleItem v-for="book in top" :key="book.title">
          <span class="text-ink">{{ book.title }}</span>
          <span v-if="book.author" class="text-ink-muted"> — {{ book.author }}</span>
        </SparkleItem>
      </SparkleList>
    </AppTile>

    <ProfileMore v-if="more" :more="more" part="reading" />

    <AppTile v-if="about" data-testid="profile.about">
      <SectionLabel>{{ shell.profile.about }}</SectionLabel>
      <AppCallout class="mt-sm block" emphasis>{{ about }}</AppCallout>
    </AppTile>

    <ProfileMore v-if="more" :more="more" :handles="handles" :own="own" part="rest" />
  </div>

  <!-- Offen -->
  <div v-else class="flex flex-col">
    <section v-if="host" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.weekends">
      <SectionLabel>{{ shell.profile.weekends }}</SectionLabel>
      <p class="mt-sm text-body text-ink-muted" data-testid="profile.weekendsHost">{{ shell.profile.weekendsHost }}</p>
    </section>
    <section v-else-if="weekends.length" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.weekends">
      <div class="flex items-center gap-sm">
        <SectionLabel class="min-w-0 flex-1">{{ shell.profile.weekends }}</SectionLabel>
        <span class="shrink-0 text-caption tabular-nums text-ink-faint">{{ weekends.length }}</span>
      </div>
      <SparkleList class="mt-sm">
        <SparkleItem v-for="title in weekends" :key="title">{{ title }}</SparkleItem>
      </SparkleList>
    </section>

    <section v-if="genres.length" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.genres">
      <SectionLabel>{{ shell.profile.genres }}</SectionLabel>
      <SparkleList class="mt-sm">
        <SparkleItem v-for="name in genres" :key="name" data-testid="profile.genre">{{ name }}</SparkleItem>
      </SparkleList>
    </section>

    <section v-if="top.length" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.top">
      <SectionLabel>{{ shell.profile.top }}</SectionLabel>
      <SparkleList class="mt-sm">
        <SparkleItem v-for="book in top" :key="book.title">
          <span class="text-ink">{{ book.title }}</span>
          <span v-if="book.author" class="text-ink-muted"> — {{ book.author }}</span>
        </SparkleItem>
      </SparkleList>
    </section>

    <section v-if="hate.length" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.hate">
      <SectionLabel>{{ shell.profile.hate }}</SectionLabel>
      <p class="mt-sm text-body text-ink-muted">{{ hate.map((b) => b.title).join(', ') }}</p>
    </section>

    <ProfileMore v-if="more" :more="more" part="reading" layout="offen" />

    <section v-if="about" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.about">
      <SectionLabel>{{ shell.profile.about }}</SectionLabel>
      <AppCallout class="mt-sm block" emphasis>{{ about }}</AppCallout>
    </section>

    <ProfileMore v-if="more" :more="more" :handles="handles" :own="own" part="rest" layout="offen" />
  </div>
</template>
