<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import type { FeedImage } from '~/data/feed'
import { useFeedStore } from '~/stores/feed'
import { gridFor } from './imageGrid'

// The photos of a post in its card (docs/plans/feed.md, wave F3): one to four, laid out as `imageGrid.ts` says
// (Instagram's: one in its own proportions, two side by side, one large with two beside it, two by two). Every
// tile is a button: a tap shows the photo whole in `UiMediaViewer`, which grows out of the tile and shrinks back
// into it (340 ms in, 240 ms out, docs/MOTION.md). The files are private: the URLs are signed and asked for
// through the Feed store (`ensureMedia`), a skeleton stands in until they are there, and a photo that fails to
// load because its URL ran out asks again (`mediaFailed`). A tile loads lazily: a page of posts is longer
// than the screen, and a picture nobody has scrolled to yet is bytes nobody needs (web/AGENTS.md, "Storage images").
const props = defineProps<{
  images: FeedImage[]
  /** Whose photos: the author's name, for the labels. */
  name: string
}>()

const store = useFeedStore()
const shown = computed(() => props.images.slice(0, 4))
const grid = computed(() => gridFor(shown.value))
const paths = computed(() => shown.value.map((i) => i.path))
watch(paths, (next) => store.ensureMedia(next), { immediate: true })

const open = ref(false)
const index = ref(0)
const origin = ref<HTMLElement | null>(null)
const viewing = computed(() => shown.value[index.value] ?? null)
const viewUrl = computed(() => (viewing.value ? store.mediaUrl(viewing.value.path) : null))

function view(at: number, event: Event) {
  origin.value = event.currentTarget instanceof HTMLElement ? event.currentTarget : null
  index.value = at
  open.value = true
}
</script>

<template>
  <div v-if="shown.length > 0" class="feed-images grid gap-xs" :style="{ aspectRatio: grid.aspect, gridTemplateColumns: grid.columns, gridTemplateRows: grid.rows }" :data-count="shown.length" data-testid="feed.images">
    <button
      v-for="(image, i) in shown"
      :key="image.path"
      type="button"
      class="relative min-h-0 min-w-0 overflow-hidden rounded-md bg-fill-strong"
      :style="{ gridColumn: grid.cells[i]?.column, gridRow: grid.cells[i]?.row }"
      :aria-label="copy.photos.open(i + 1, shown.length, name)"
      data-testid="feed.image"
      @click="view(i, $event)"
    >
      <img
        v-if="store.mediaUrl(image.path)"
        :src="store.mediaUrl(image.path)!"
        :alt="copy.photos.alt(i + 1, shown.length, name)"
        class="size-full object-cover"
        draggable="false"
        loading="lazy"
        decoding="async"
        @error="store.mediaFailed(image.path)"
      />
      <UiSkeleton v-else class="size-full" />
      <span
        v-if="image.kind === 'gif'"
        class="figures absolute bottom-xs left-xs rounded-pill bg-ink/60 px-sm py-xxs text-meta text-on-ink"
        aria-hidden="true"
        >{{ copy.photos.gif }}</span
      >
    </button>
    <UiMediaViewer
      :open="open"
      :url="viewUrl"
      :label="copy.photos.alt(index + 1, shown.length, name)"
      :dialog-label="copy.photos.viewer"
      :close-label="copy.photos.close"
      :origin="origin"
      testid="feed.viewer"
      @close="open = false"
    />
  </div>
</template>
