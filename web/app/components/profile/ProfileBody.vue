<script setup lang="ts">
import type { Book } from '~/data/profile'
import { shell } from '~/copy/shell'

// The five parts of a profile — Wochenenden, Lieblingsgenre, Nicht meins, Top 3,
// Über mich — drawn from plain facts, so "Mein Profil" and the map's profile
// sheet render the very same body (docs/DESIGN.md §7). It knows nothing of who
// is looking: the head, the actions and the frame belong to the screen.
//
// - `kacheln` (decided): the Inbox's Bento tiles.
// - `offen`: the documented alternative — no containers, hairlines and
//   whitespace group. Kept switchable with this one prop, not the default.
//
// A part with nothing in it is left out, which is how an unfinished profile
// shows "what she has so far"; a finished one always has the required parts.
const props = withDefaults(
  defineProps<{
    /** Titles of her weekends; the count is their number. */
    weekends: string[]
    /** Genre as it reads (label, or her own wording for "Andere"). */
    genre: string | null
    hate: Book[]
    top: Book[]
    about: string | null
    layout?: 'kacheln' | 'offen'
  }>(),
  { layout: 'kacheln' },
)

const hasPair = computed(() => !!props.genre || props.hate.length > 0)
</script>

<template>
  <!-- Kacheln -->
  <div v-if="layout === 'kacheln'" class="flex flex-col gap-sm">
    <AppTile v-if="weekends.length" data-testid="profile.weekends">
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

    <div v-if="hasPair" class="grid gap-sm" :class="genre && hate.length ? 'grid-cols-2' : 'grid-cols-1'">
      <AppTile v-if="genre" data-testid="profile.genre">
        <SectionLabel>{{ shell.profile.genre }}</SectionLabel>
        <p class="mt-sm text-label text-ink">{{ genre }}</p>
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

    <AppTile v-if="about" data-testid="profile.about">
      <SectionLabel>{{ shell.profile.about }}</SectionLabel>
      <AppCallout class="mt-sm block" emphasis>{{ about }}</AppCallout>
    </AppTile>
  </div>

  <!-- Offen -->
  <div v-else class="flex flex-col">
    <section v-if="weekends.length" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.weekends">
      <div class="flex items-center gap-sm">
        <SectionLabel class="min-w-0 flex-1">{{ shell.profile.weekends }}</SectionLabel>
        <span class="shrink-0 text-caption tabular-nums text-ink-faint">{{ weekends.length }}</span>
      </div>
      <SparkleList class="mt-sm">
        <SparkleItem v-for="title in weekends" :key="title">{{ title }}</SparkleItem>
      </SparkleList>
    </section>

    <section v-if="genre" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.genre">
      <SectionLabel>{{ shell.profile.genre }}</SectionLabel>
      <p class="mt-sm text-body text-ink">{{ genre }}</p>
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

    <section v-if="about" class="border-t-(length:--stroke-hairline) border-outline/50 py-md" data-testid="profile.about">
      <SectionLabel>{{ shell.profile.about }}</SectionLabel>
      <AppCallout class="mt-sm block" emphasis>{{ about }}</AppCallout>
    </section>
  </div>
</template>
