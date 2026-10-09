<script setup lang="ts">
import { chat } from '~/copy/chat'
import { GIF_FEEDS, latestRequest, TOPIC_QUERIES, type GifFeed, type GifItem } from '~/data/klipy'
import { useChatStore } from '~/stores/chat'

// The GIF picker (owner's decision: a button in the composer; KLIPY since #68, which
// is free where GIPHY's production key is not): a tall sheet with a search field, and
// while it is empty bookish GIFs, chosen by chips under the field — „BookTok“ (where
// it opens), „Lesen“, „Bücher“ and „Trending“ (KLIPY's trending); each chip is one
// KLIPY search, shown as KLIPY ranks it. A search leaves the chips unchosen, a chip
// clears the search. A grid of two columns, "Mehr laden" and KLIPY's "Powered by
// KLIPY" at the foot. KLIPY's terms are why it looks like this: the phone asks KLIPY
// itself and loads its media from KLIPY's URLs (nothing is proxied or copied), the
// results keep KLIPY's order, and the field says "Search KLIPY". A tap sends the GIF
// (its KLIPY address goes into the message) and closes the sheet.
//
// Typing waits 400 ms before it searches, and a page is a dozen: a test key allows
// 100 calls an hour, and KLIPY's answers are cacheable for hours, so the browser
// asks again only for what it has not seen.
const open = defineModel<boolean>('open', { required: true })
/** `q`: the words that found it (a topic chip's search too), for KLIPY's share count. */
const emit = defineEmits<{ pick: [gif: GifItem, q: string] }>()
const store = useChatStore()

const DEBOUNCE_MS = 400

const query = ref('')
/** What shows while nothing is searched. */
const feed = ref<GifFeed>('booktok')
const items = ref<GifItem[]>([])
/** The number of the next page, null on the last. */
const next = ref<number | null>(null)
const status = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const error = ref<string | null>(null)
const searched = ref('')
const requests = latestRequest()
/** The topic the grid on screen was searched for (`TOPIC_QUERIES`, 'trending' for its feed), for the share count. */
const shown = ref<GifFeed>('booktok')
/** Bumped on each new grid, so Vue crossfades the old one out and the new one in. */
const swapKey = ref(0)
const root = ref<HTMLElement | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined

async function load(more = false) {
  const mine = requests.start()
  const q = query.value.trim()
  const topic = feed.value
  // A chip switch keeps the grid up: the status says loading, the items stay until the new ones are in.
  status.value = more ? status.value : 'loading'
  error.value = null
  const result = await store.gifs(q, more ? (next.value ?? 1) : 1, topic)
  if (!requests.isCurrent(mine)) return
  if (result.error !== null || !result.data) {
    error.value = result.error
    status.value = 'error'
    return
  }
  searched.value = q
  shown.value = topic
  if (more) {
    items.value = [...items.value, ...result.data.items]
  } else {
    items.value = result.data.items
    // A new grid crossfades in; a page more just appends to the one on screen.
    swapKey.value++
  }
  next.value = result.data.next
  status.value = 'ready'
}

watch(query, () => {
  clearTimeout(timer)
  timer = setTimeout(() => void load(), DEBOUNCE_MS)
})

/** A chip: its GIFs at once (the grid stays up until they are in), the search cleared, the list back at the top. */
async function choose(next: GifFeed) {
  if (feed.value === next && !searched.value && !query.value.trim() && status.value !== 'error') return
  feed.value = next
  query.value = ''
  await nextTick()
  clearTimeout(timer)
  root.value?.closest<HTMLElement>('[data-sheet-body]')?.scrollTo({ top: 0 })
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
  requests.cancel()
  items.value = []
  status.value = 'idle'
})

onBeforeUnmount(() => clearTimeout(timer))

function pick(gif: GifItem) {
  emit('pick', gif, searched.value || (shown.value === 'trending' ? '' : TOPIC_QUERIES[shown.value]))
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
    <div ref="root" class="flex min-h-[70dvh] flex-col" :data-status="status" data-testid="chat.gifResults">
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
      <div v-else class="relative">
        <!-- A new topic's grid crossfades over the old one (standard; instant with Reduce Motion). -->
        <Transition name="gif-swap">
          <div :key="swapKey" class="grid grid-cols-2 items-start gap-sm" role="list">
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
                <img :src="gif.preview" alt="" loading="lazy" decoding="async" class="size-full object-cover" />
              </button>
            </div>
          </div>
        </Transition>
      </div>

      <div v-if="next !== null && status === 'ready'" class="flex justify-center py-md">
        <UiButton tone="plain" size="md" data-testid="chat.gifMore" @click="load(true)">{{ chat.gifPicker.more }}</UiButton>
      </div>

      <!-- KLIPY's attribution guidelines: "Powered by KLIPY" where its content is shown. It
           stays in view at the foot of the body, as the grid scrolls under it. -->
      <div class="sticky -bottom-md z-10 -mx-ml -mb-md mt-auto flex justify-center border-t-(length:--stroke-hairline) border-hairline bg-surface-sheet px-ml py-sm">
        <p class="text-caption text-ink-muted" data-testid="chat.klipyMark">{{ chat.gifPicker.powered }}</p>
      </div>
    </div>
  </UiSheet>
</template>

<style scoped>
/* A topic's grid crossfades over `standard` (docs/MOTION.md): the old one is taken out of the flow while it fades,
   so the new one takes its place at once. With Reduce Motion `ui.css` makes it instant. */
.gif-swap-enter-active,
.gif-swap-leave-active {
  transition: opacity var(--duration-standard) var(--ease-standard);
}
.gif-swap-leave-active {
  position: absolute;
  inset-inline: 0;
  top: 0;
  pointer-events: none;
}
.gif-swap-enter-from,
.gif-swap-leave-to {
  opacity: 0;
}
</style>
