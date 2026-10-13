<script setup lang="ts">
import { authorPhotoUrl } from '~/data/authorPhoto'
import { initialsAvatar } from '~/data/initialsAvatar'
import type { AutobuyAuthor } from '~/data/more'

/**
 * Her Auto-Buy-Autor:innen as one horizontal row, the book rows' scroller (ProfileShelf: the same bleed to the
 * screen's edges, gap, hidden scrollbar): each place a round avatar (her Open Library photo over her initials;
 * a free-text author has the initials) and the name under it, two lines at most. The default slot follows the
 * last author: on her own profile the „+“ place. Photos load lazily (UiAvatar `lazy`), a missing one leaves the
 * initials.
 */
defineProps<{
  id: string
  heading: string
  authors: readonly AutobuyAuthor[]
  testids: { section: string; shelf: string; author: string }
}>()
</script>

<template>
  <section :aria-labelledby="id" :data-testid="testids.section">
    <div class="flex min-h-(--size-touch) flex-col justify-center">
      <h2 :id="id" class="eyebrow">{{ heading }}</h2>
    </div>
    <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pt-sm pb-xs" :data-testid="testids.shelf">
      <div
        v-for="author in authors"
        :key="author.olKey ?? author.name"
        class="flex w-(--size-cover-md) shrink-0 flex-col items-center gap-sm"
        :data-testid="testids.author"
      >
        <UiAvatar :initials="initialsAvatar(author.name).initials" :photo="authorPhotoUrl(author.olKey, 'M')" lazy size="xl" />
        <span class="book-title line-clamp-2 w-full text-center text-caption text-ink">{{ author.name }}</span>
      </div>
      <slot />
    </div>
  </section>
</template>
