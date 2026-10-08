<script setup lang="ts">
import { chat } from '~/copy/chat'
import { GIF_FEEDS, type GifFeed, type GifItem } from '~/data/chat'
import { useChatStore } from '~/stores/chat'

// The GIF picker (owner's decision: a button in the composer, GIPHY, rating
// PG): a tall sheet with a search field, and while it is empty bookish GIFs
// (owner, test round 2: GIPHY has no BookTok feed, so the function blends a few
// searches per topic), chosen by chips under the field — „BookTok“ (where it
// opens), „Lesen“, „Bücher“ and „Trending“ (GIPHY's trending, as before); a
// search leaves the chips unchosen, a chip clears the search. A grid of two columns, "Mehr laden" and GIPHY's "Powered by GIPHY"
// mark at the foot (their terms ask for it, here and only here). Everything
// goes through our function `gifs`: the search words, and every preview,
// which the function fetches and the picker shows from an object URL. The
// phone never talks to GIPHY. A tap sends the GIF and closes the sheet.
//
// Typing waits 400 ms before it searches, and a page is a dozen: GIPHY's
// free key allows 100 calls an hour.
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ pick: [gif: GifItem, preview: string | null] }>()
const store = useChatStore()

const DEBOUNCE_MS = 400

const query = ref('')
/** What shows while nothing is searched. */
const feed = ref<GifFeed>('booktok')
const items = ref<GifItem[]>([])
const next = ref<number | null>(null)
const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const error = ref<string | null>(null)
const searched = ref('')
const previews = reactive<Record<string, string>>({})
let generation = 0
let timer: ReturnType<typeof setTimeout> | undefined

async function load(more = false) {
  const mine = ++generation
  const q = query.value.trim()
  status.value = more ? status.value : 'loading'
  error.value = null
  const result = await store.gifs(q, more ? (next.value ?? 0) : 0, feed.value)
  if (mine !== generation) return
  if (result.error !== null || !result.data) {
    error.value = result.error
    status.value = 'error'
    return
  }
  searched.value = q
  items.value = more ? [...items.value, ...result.data.items] : result.data.items
  next.value = result.data.next
  status.value = 'ready'
  for (const gif of result.data.items) void loadPreview(gif.id)
}

async function loadPreview(id: string) {
  if (previews[id]) return
  const result = await store.gifPreview(id)
  if (result.data && open.value) previews[id] = URL.createObjectURL(result.data)
}

watch(query, () => {
  clearTimeout(timer)
  timer = setTimeout(() => void load(), DEBOUNCE_MS)
})

/** A chip: its GIFs at once, the search cleared. */
async function choose(next: GifFeed) {
  if (feed.value === next && !searched.value && !query.value.trim() && status.value !== 'error') return
  feed.value = next
  query.value = ''
  await nextTick()
  clearTimeout(timer)
  items.value = []
  void load()
}

/** The chip that is showing: none while she searches. */
const chosen = computed(() => (searched.value || query.value.trim() ? null : feed.value))

watch(open, (isOpen) => {
  clearTimeout(timer)
  if (isOpen) {
    query.value = ''
    feed.value = 'booktok'
    void load()
    return
  }
  generation++
  for (const [id, url] of Object.entries(previews)) {
    URL.revokeObjectURL(url)
    delete previews[id]
  }
  items.value = []
  status.value = 'idle'
})

onBeforeUnmount(() => clearTimeout(timer))

function pick(gif: GifItem) {
  const preview = previews[gif.id] ?? null
  // The bubble keeps showing this preview: it is not revoked with the sheet.
  if (preview) delete previews[gif.id]
  emit('pick', gif, preview)
  open.value = false
}

// Two columns, each GIF in the next shorter one, so the grid stays even.
const columns = computed(() => {
  const cols: Array<{ items: GifItem[]; height: number }> = [
    { items: [], height: 0 },
    { items: [], height: 0 },
  ]
  for (const gif of items.value) {
    const col = cols[0]!.height <= cols[1]!.height ? cols[0]! : cols[1]!
    col.items.push(gif)
    col.height += gif.height / gif.width
  }
  return cols.map((c) => c.items)
})
</script>

<template>
  <!-- Cancel is the sheet's own (`chat.gifPicker.title` is its title). UiSheet puts no
       attributes on its panel, so the status is read from the content. The content
       is given a height so the sheet opens tall and does not jump as results arrive. -->
  <UiSheet v-model:open="open" :title="chat.gifPicker.title" testid="chat.gifPicker">
    <div class="flex min-h-[70dvh] flex-col" :data-status="status" data-testid="chat.gifResults">
      <!-- The field stays under the title row while the grid scrolls past it (the offset
           is the body's own padding, which a sticky box keeps clear). -->
      <div class="sticky -top-md z-10 -mx-ml -mt-md bg-surface-sheet px-ml pt-md pb-sm">
        <label for="chat-gif-search" class="sr-only">{{ chat.gifPicker.search }}</label>
        <input
          id="chat-gif-search"
          v-model="query"
          type="search"
          enterkeyhint="search"
          autocomplete="off"
          :placeholder="chat.gifPicker.placeholder"
          class="h-(--size-field) w-full rounded-pill bg-fill px-md text-input text-ink placeholder:text-ink-faint focus:outline-2 focus:outline-accent"
          data-testid="chat.gifSearch"
        />
        <!-- The feeds while nothing is searched: one of them is chosen. -->
        <div
          role="radiogroup"
          :aria-label="chat.gifPicker.feedsLabel"
          class="scrollbar-none -mx-ml flex gap-xs overflow-x-auto px-ml pt-sm"
          data-testid="chat.gifFeeds"
        >
          <UiPill
            v-for="one in GIF_FEEDS"
            :key="one"
            radio
            :pressed="chosen === one"
            class="shrink-0"
            data-testid="chat.gifFeed"
            :data-feed="one"
            @click="choose(one)"
          >
            {{ chat.gifPicker.feeds[one] }}
          </UiPill>
        </div>
      </div>

      <p v-if="searched" class="eyebrow pb-sm" data-testid="chat.gifHeading">{{ chat.gifPicker.results(searched) }}</p>

      <div v-if="status === 'error'" class="flex flex-col items-start gap-sm py-md">
        <ErrorBanner data-testid="chat.gifError">{{ error }}</ErrorBanner>
        <UiButton tone="secondary" size="md" data-testid="chat.gifRetry" @click="load()">{{ chat.gifPicker.retry }}</UiButton>
      </div>
      <div v-else-if="status === 'loading' && items.length === 0" class="grid grid-cols-2 gap-sm" role="status" :aria-label="chat.gifPicker.loading">
        <UiSkeleton v-for="n in 6" :key="n" :wave="n / 12" class="h-(--size-avatar-xl) rounded-md" />
      </div>
      <p v-else-if="status === 'ready' && items.length === 0" class="py-lg text-center text-body text-ink-muted" data-testid="chat.gifNone">
        {{ chat.gifPicker.none(searched) }}
      </p>
      <div v-else class="grid grid-cols-2 items-start gap-sm" role="list">
        <div v-for="(column, c) in columns" :key="c" class="flex flex-col gap-sm">
          <button
            v-for="gif in column"
            :key="gif.id"
            type="button"
            role="listitem"
            class="relative block w-full overflow-hidden rounded-md bg-fill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            :style="{ aspectRatio: `${gif.width} / ${gif.height}` }"
            :aria-label="chat.gifPicker.pick"
            data-testid="chat.gif"
            :data-gif-id="gif.id"
            @click="pick(gif)"
          >
            <img v-if="previews[gif.id]" :src="previews[gif.id]" alt="" class="size-full object-cover" />
          </button>
        </div>
      </div>

      <div v-if="next !== null && status === 'ready'" class="flex justify-center py-md">
        <UiButton tone="plain" size="md" data-testid="chat.gifMore" @click="load(true)">{{ chat.gifPicker.more }}</UiButton>
      </div>

      <!-- GIPHY's terms: their mark, where the API is used. It stays in view at the
           foot of the body, as the grid scrolls under it. -->
      <div class="sticky -bottom-md z-10 -mx-ml -mb-md mt-auto flex justify-center border-t-(length:--stroke-hairline) border-hairline bg-surface-sheet px-ml py-sm">
        <img src="/powered-by-giphy.png" :alt="chat.gifPicker.powered" class="h-md w-auto" data-testid="chat.giphyMark" />
      </div>
    </div>
  </UiSheet>
</template>
