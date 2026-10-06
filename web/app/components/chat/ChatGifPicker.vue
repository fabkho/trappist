<script setup lang="ts">
import { DrawerContent, DrawerDescription, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle } from 'vaul-vue'
import { chat } from '~/copy/chat'
import type { GifItem } from '~/data/chat'
import { useChatStore } from '~/stores/chat'

// The GIF picker (owner's decision: a button in the composer, GIPHY, rating
// PG): a tall sheet with a search field, GIPHY's trending GIFs while it is
// empty, a grid of two columns, "Mehr laden" and GIPHY's "Powered by GIPHY"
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
  const result = await store.gifs(q, more ? (next.value ?? 0) : 0)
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

watch(open, (isOpen) => {
  clearTimeout(timer)
  if (isOpen) {
    query.value = ''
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
  <DrawerRoot v-model:open="open">
    <DrawerPortal>
      <DrawerOverlay class="fixed inset-0 z-40 bg-ink/35" />
      <DrawerContent
        class="chat-gif-sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex h-[88dvh] max-w-(--size-max-content) flex-col rounded-t-(--radius-sheet-large) bg-surface shadow-chrome outline-none"
        data-testid="chat.gifPicker"
        :data-status="status"
      >
        <div class="flex shrink-0 justify-center pt-sm pb-xs" aria-hidden="true">
          <span class="h-xs w-xl rounded-pill bg-outline" />
        </div>
        <div class="flex shrink-0 items-center gap-sm px-screen pt-xs pb-sm">
          <DrawerTitle class="min-w-0 flex-1 font-serif text-heading font-medium text-ink italic">
            {{ chat.gifPicker.title }}
          </DrawerTitle>
          <button
            type="button"
            class="flex size-(--size-touch) items-center justify-center rounded-pill text-ink-muted focus-visible:outline-2 focus-visible:outline-accent"
            :aria-label="chat.gifPicker.close"
            data-testid="chat.gifClose"
            @click="open = false"
          >
            <ChatIcon name="close" size="sm" />
          </button>
        </div>
        <DrawerDescription class="sr-only">{{ chat.gifPicker.powered }}</DrawerDescription>

        <div class="shrink-0 px-screen pb-sm">
          <label for="chat-gif-search" class="sr-only">{{ chat.gifPicker.search }}</label>
          <input
            id="chat-gif-search"
            v-model="query"
            type="search"
            enterkeyhint="search"
            autocomplete="off"
            :placeholder="chat.gifPicker.placeholder"
            class="h-(--size-field) w-full rounded-pill border-(length:--stroke-hairline) border-outline bg-surface-lowest px-md text-body text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
            data-testid="chat.gifSearch"
          />
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-screen" data-testid="chat.gifResults">
          <p class="pb-sm text-caption font-semibold text-ink-muted" data-testid="chat.gifHeading">
            {{ searched ? chat.gifPicker.results(searched) : chat.gifPicker.trending }}
          </p>

          <div v-if="status === 'error'" class="flex flex-col gap-sm py-md">
            <ErrorBanner data-testid="chat.gifError">{{ error }}</ErrorBanner>
            <AppButton tone="secondary" data-testid="chat.gifRetry" @click="load()">{{ chat.gifPicker.retry }}</AppButton>
          </div>
          <div v-else-if="status === 'loading' && items.length === 0" class="grid grid-cols-2 gap-sm" role="status" :aria-label="chat.gifPicker.loading">
            <span v-for="n in 6" :key="n" class="h-(--size-avatar-xl) rounded-md bg-surface-high" />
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
                class="relative block w-full overflow-hidden rounded-md bg-surface-high focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
            <AppButton tone="tertiary" :block="false" data-testid="chat.gifMore" @click="load(true)">{{ chat.gifPicker.more }}</AppButton>
          </div>
        </div>

        <!-- GIPHY's terms: their mark, where the API is used. -->
        <div class="chat-gif-attribution flex shrink-0 justify-center border-t-(length:--stroke-hairline) border-outline/50 pt-sm">
          <img src="/powered-by-giphy.png" :alt="chat.gifPicker.powered" class="h-md w-auto" data-testid="chat.giphyMark" />
        </div>
      </DrawerContent>
    </DrawerPortal>
  </DrawerRoot>
</template>

<style>
.chat-gif-attribution {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-sm));
}
</style>
