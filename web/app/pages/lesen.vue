<script setup lang="ts">
import { useBuddyRead, type BuddyRow } from '#layers/chat/app/composables/useBuddyRead'
import type { BuddyChapter, ChapterPlan } from '#layers/chat/app/types/adapter'
import { chapterAt, insertBefore } from '#layers/chat/app/utils/chapters'
import { buddyRead as copy } from '~/copy/buddyRead'
import { initialsAvatar } from '~/data/initialsAvatar'
import { firstName } from '~/data/groups'
import { useBuddyReadStore } from '~/stores/buddyRead'

// The buddy read (docs/plans/groups.md, „The buddy read“, mock g11), `/friends/<conversation>/lesen/<buddyRead>`: a pushed screen.
// The head (cover, title in the serif, author, a mono line „Buddy-Read · 22 Kapitel · ab 1. November“, „Zum Aufruf“), „Dein Stand“ as a
// row that opens „Wie weit bist du?“, and the chapters in one `UiRowGroup` of the base's `UiThreadRow`: number, title, the faces of
// who is there, the count and a „neu“ dot; a veiled row (ahead of her marker) shows its number, count and faces only, and opens
// through a `UiConfirm`. Without chapters it says so, with „Kapitel einteilen“ for admins. The ⋯ of the top bar is the admins'
// (D21): „Kapitel bearbeiten“, „Buddy-Read abschließen“, „Archivieren“, each behind a question. The page reads the read; the veil is the
// layer's rule (`useBuddyRead`), the calls are the store's. The comments are on the chapter's own page (the chat page in chapter mode).
definePageMeta({ layout: false, path: '/friends/:id/lesen/:read' })

const route = useRoute()
const store = useBuddyReadStore()

const conversationId = computed(() => String(route.params.id))
const readId = computed(() => String(route.params.read))
const read = computed(() => store.reads[readId.value] ?? null)
const failure = computed(() => store.failures[readId.value] ?? null)
const view = useBuddyRead(read, { peeked: store.peeked, version: () => store.peekTick })

useHead(() => ({ title: read.value ? copy.screen.title(read.value.book.title) : copy.name }))

async function load(force = false) {
  await store.load(readId.value, { force })
}
watch(readId, () => void load(), { immediate: true })
// Back from a thread: the counts changed.
onMounted(() => void load())

function back() {
  void navigateTo(`/friends/${conversationId.value}`)
}

const regular = computed(() => (read.value?.chapters ?? []).filter((c) => c.kind === 'chapter'))
const hasChapters = computed(() => regular.value.length > 0)
const since = computed(() =>
  read.value ? new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' }).format(new Date(read.value.createdAt)) : null,
)
const memberOf = (id: string) => read.value?.marks.find((m) => m.memberId === id) ?? null

function facesOf(row: BuddyRow): { initials: string; photo: string | null; label: string }[] {
  return row.here.flatMap((id) => {
    const mark = memberOf(id)
    return mark ? [{ initials: initialsAvatar(mark.name).initials, photo: mark.avatarUrl, label: firstName(mark.name) }] : []
  })
}
const hereLabel = (row: BuddyRow) => copy.screen.here(row.here.flatMap((id) => (memberOf(id) ? [firstName(memberOf(id)!.name)] : [])))

// ------------------------------------------------------------ opening a chapter

const peeking = ref<BuddyRow | null>(null)
const peekingKept = ref<BuddyRow | null>(null)
watch(peeking, (next) => next && (peekingKept.value = next))
const peekOpen = computed({
  get: () => peeking.value !== null,
  set: (open: boolean) => !open && (peeking.value = null),
})

function go(row: BuddyRow) {
  void navigateTo(`/friends/${conversationId.value}/lesen/${readId.value}/${row.position}`)
}
function openRow(row: BuddyRow) {
  if (row.open) return go(row)
  // „Kapitel 9 kann dir etwas verraten.“ — she decides; her marker does not move.
  peeking.value = row
}
function confirmPeek() {
  const row = peeking.value
  if (!row) return
  store.peek(row.id)
  peeking.value = null
  go(row)
}
// The title of the chapter her marker stands on („Bis Prolog gelesen“); a position is no number once a chapter can be inserted (D26).
const markerTitle = computed(() => chapterAt(read.value?.chapters ?? [], view.marker.value)?.title ?? null)

// ------------------------------------------------------------------ her marker

const markerOpen = ref(false)
const markerBusy = ref(false)
const markerError = ref<string | null>(null)
async function saveMarker(readThrough: number) {
  if (markerBusy.value) return
  markerBusy.value = true
  markerError.value = await store.setMarker(readId.value, readThrough)
  markerBusy.value = false
  if (!markerError.value) markerOpen.value = false
}

// ------------------------------------------------------------ admins (D21)

const menuOpen = ref(false)
const actionError = ref<string | null>(null)
const asking = ref<'finish' | 'archive' | 'reopen' | null>(null)
const askingKept = ref<'finish' | 'archive' | 'reopen'>('finish')
watch(asking, (next) => next && (askingKept.value = next))
const askOpen = computed({
  get: () => asking.value !== null,
  set: (open: boolean) => !open && (asking.value = null),
})
const askBusy = ref(false)
const askError = ref<string | null>(null)
const askWords = computed(() => copy.screen[`${askingKept.value}Ask` as const])

function ask(what: 'finish' | 'archive' | 'reopen') {
  menuOpen.value = false
  askError.value = null
  asking.value = what
}
async function confirmAsk() {
  const what = asking.value
  if (!what || askBusy.value) return
  askBusy.value = true
  askError.value = await store[what](readId.value)
  askBusy.value = false
  if (!askError.value) asking.value = null
}

const editOpen = ref(false)
const editBusy = ref(false)
const editError = ref<string | null>(null)
function openEdit() {
  menuOpen.value = false
  editError.value = null
  editOpen.value = true
}
async function runEdit(call: () => Promise<string | null>) {
  if (editBusy.value) return
  editBusy.value = true
  editError.value = await call()
  editBusy.value = false
}
async function saveTitles(renames: { chapterId: string; title: string }[]) {
  await runEdit(async () => {
    for (const rename of renames) {
      const error = await store.renameChapter(readId.value, rename.chapterId, rename.title)
      if (error) return error
    }
    editOpen.value = false
    return null
  })
}

// „Kapitel einfügen“ (D26): from a chapter of the edit sheet, „Davor“ / „Danach“, a title (quick picks „Prolog“, „Epilog“,
// „Zwischenspiel“). The edit sheet makes way for it and comes back, so the admin goes on from the list with the new chapter in it.
const insertOpen = ref(false)
const insertBusy = ref(false)
const insertError = ref<string | null>(null)
const insertAnchor = ref<BuddyChapter | null>(null)
function openInsert(chapter: BuddyChapter) {
  editOpen.value = false
  insertError.value = null
  insertAnchor.value = chapter
  insertOpen.value = true
}
watch(insertOpen, (isOpen) => {
  // Cancel, Back or a done insert: the edit sheet is where she was.
  if (!isOpen && insertAnchor.value) editOpen.value = true
})
async function insertChapter(entry: { title: string; placement: 'before' | 'after' }) {
  const anchor = insertAnchor.value
  if (!anchor || insertBusy.value || !read.value) return
  const before = insertBefore(read.value.chapters, anchor, entry.placement)
  if (!before) return
  insertBusy.value = true
  insertError.value = await store.addChapter(readId.value, entry.title, before)
  insertBusy.value = false
  if (!insertError.value) insertOpen.value = false
}

const divideOpen = ref(false)
const divideBusy = ref(false)
const divideError = ref<string | null>(null)
function openDivide() {
  editOpen.value = false
  divideError.value = null
  divideOpen.value = true
}
async function divide(plan: ChapterPlan | null) {
  if (!plan || divideBusy.value) return
  divideBusy.value = true
  divideError.value = await store.divide(readId.value, plan)
  divideBusy.value = false
  if (!divideError.value) divideOpen.value = false
}
</script>

<template>
  <div>
    <UiTopBar :back-label="copy.back" back-testid="buddy.back" @back="back">
      <template v-if="read?.canManage" #trailing>
        <UiRoundButton icon="more" :label="copy.screen.more" aria-haspopup="dialog" data-testid="buddy.menu" @click="menuOpen = true" />
      </template>
    </UiTopBar>

    <main class="flex flex-col gap-xl pb-xxl pt-bar" data-testid="buddy.screen" :data-status="read ? 'ready' : failure ? 'error' : 'loading'">
      <template v-if="read">
        <header class="flex items-start gap-md px-inset" data-testid="buddy.head">
          <UiCover size="md" :title="read.book.title" :authors="read.book.author ? [read.book.author] : []" :src="read.book.cover ?? undefined" decorative />
          <div class="flex min-w-0 flex-col gap-xs">
            <h1 class="book-title wrap-anywhere text-large-title" data-testid="buddy.title">{{ read.book.title }}</h1>
            <p v-if="read.book.author" class="wrap-anywhere text-subhead text-ink-muted" data-testid="buddy.author">{{ read.book.author }}</p>
            <p class="figures text-meta text-ink-faint" data-testid="buddy.meta">{{ copy.screen.meta(regular.length, since) }}</p>
            <p v-if="read.status !== 'active'" class="figures text-meta text-ink-muted" data-testid="buddy.statusBadge">
              {{ read.status === 'finished' ? copy.screen.finishedBadge : copy.screen.archivedBadge }}
            </p>
            <NuxtLink v-if="read.sourceId" :to="`/feed/${read.sourceId}`" class="text-callout text-accent" data-testid="buddy.toCall">{{ copy.screen.toCall }}</NuxtLink>
          </div>
        </header>

        <ErrorBanner v-if="actionError" class="mx-inset" data-testid="buddy.actionError">{{ actionError }}</ErrorBanner>
        <p v-if="read.status === 'archived'" class="px-inset text-caption text-ink-muted" data-testid="buddy.archivedNote">{{ copy.screen.archivedNote }}</p>

        <section v-if="hasChapters" class="px-inset" :aria-labelledby="`buddy-stand`">
          <h2 id="buddy-stand" class="eyebrow pb-xs">{{ copy.screen.standHeading }}</h2>
          <UiRowGroup>
            <UiRow as="button" chevron :label="copy.screen.stand(markerTitle)" data-testid="buddy.stand" @click="markerOpen = true" />
          </UiRowGroup>
        </section>

        <section v-if="hasChapters" :aria-labelledby="`buddy-chapters`">
          <h2 id="buddy-chapters" class="eyebrow px-inset pb-xs">{{ copy.screen.chaptersHeading }}</h2>
          <div class="chapters mx-inset overflow-hidden rounded-md bg-fill edge-faint" data-testid="buddy.chapters">
            <UiThreadRow
              v-for="row in view.rows.value"
              :key="row.id"
              :number="copy.rowNumber(row)"
              :label="copy.rowLabel(row)"
              :title="row.title"
              :count="row.count"
              :unread="row.unread"
              :faces="facesOf(row)"
              :faces-label="hereLabel(row)"
              :veiled="row.veiled"
              testid="buddy.chapter"
              :data-position="row.position"
              @open="openRow(row)"
            />
          </div>
        </section>

        <section v-else class="px-inset" data-testid="buddy.empty">
          <UiEmptyState screen="buddy" :title="copy.screen.empty" :text="read.canManage ? '' : copy.screen.emptyMember">
            <UiButton v-if="read.canManage && read.status !== 'archived'" size="md" data-testid="buddy.divide" @click="openDivide">{{ copy.screen.divide }}</UiButton>
          </UiEmptyState>
        </section>
      </template>

      <div v-else-if="failure" class="flex flex-col gap-sm px-inset" data-testid="buddy.loadError">
        <ErrorBanner>{{ failure }}</ErrorBanner>
        <UiButton tone="secondary" size="md" data-testid="buddy.reload" @click="load(true)">{{ copy.retry }}</UiButton>
      </div>
      <div v-else class="flex flex-col gap-md px-inset" aria-busy="true" data-testid="buddy.loading">
        <UiSkeleton class="h-(--size-cover-md) w-full rounded-lg" />
      </div>
    </main>

    <!-- Opening a veiled chapter anyway: Cancel says „Lieber nicht“ (the veil is a courtesy, keeping it is no cancellation). -->
    <UiConfirm
      v-model:open="peekOpen"
      :title="peekingKept ? copy.peek.title(copy.veiledName(peekingKept)) : ''"
      :text="copy.peek.text(markerTitle)"
      :action="copy.peek.confirm"
      :cancel-label="copy.peek.cancel"
      tone="primary"
      testid="buddy.peek"
      @confirm="confirmPeek"
    />

    <BuddyMarkerSheet v-if="read" v-model:open="markerOpen" :chapters="regular" :current="read.readThrough" :busy="markerBusy" :error="markerError" @save="saveMarker" />

    <template v-if="read?.canManage">
      <UiSheet v-model:open="menuOpen" :title="copy.screen.menu.title" testid="buddy.menuSheet" :cancel="false" :action="copy.screen.menu.close" @action="menuOpen = false">
        <UiRowGroup class="mb-lg">
          <UiRow v-if="read.status !== 'archived'" as="button" icon="pencil" :label="copy.screen.menu.edit" data-testid="buddy.menuEdit" @click="openEdit" />
          <UiRow v-if="read.status === 'active'" as="button" icon="check" :label="copy.screen.menu.finish" data-testid="buddy.menuFinish" @click="ask('finish')" />
          <UiRow v-if="read.status !== 'active'" as="button" icon="history" :label="copy.screen.menu.reopen" data-testid="buddy.menuReopen" @click="ask('reopen')" />
          <UiRow v-if="read.status !== 'archived'" as="button" icon="stack" :label="copy.screen.menu.archive" data-testid="buddy.menuArchive" @click="ask('archive')" />
        </UiRowGroup>
      </UiSheet>

      <UiConfirm
        v-model:open="askOpen"
        :title="askWords.title"
        :text="askWords.text"
        :action="askWords.confirm"
        :busy="askBusy"
        :error="askError"
        :tone="askingKept === 'archive' ? 'danger' : 'primary'"
        testid="buddy.ask"
        @confirm="confirmAsk"
      />

      <BuddyEditSheet
        v-model:open="editOpen"
        :chapters="read.chapters"
        :busy="editBusy"
        :error="editError"
        @save="saveTitles"
        @add="runEdit(() => store.addChapter(readId))"
        @insert="openInsert"
        @remove="(chapter) => runEdit(() => store.removeChapter(readId, chapter.id))"
        @divide="openDivide"
      />
 <BuddyInsertSheet
        v-model:open="insertOpen"
        :anchor="insertAnchor"
        :chapters="read.chapters"
        :busy="insertBusy"
        :error="insertError"
        @submit="insertChapter"
      />
      <BuddyChaptersSheet v-model:open="divideOpen" mode="divide" :book-title="read.book.title" :busy="divideBusy" :error="divideError" @submit="divide" />
    </template>
  </div>
</template>

<style scoped>
/* Large text (Dynamic Type at its largest, 200 %): every size in a row grows with the root font size, the circles of the faces do
   not, and the title is left a few letters. Rem units in a container query follow the font size, so this holds from about 130 %
   on (the list is 21 rem wide at 100 %, 10 rem at 200 %): the faces (decoration, the row's name says who is here) make way,
   the number column gives back its minimum, and the title may take two lines before it is cut. */
.chapters {
  container-type: inline-size;
}
@container (max-width: 17rem) {
  .chapters :deep(.faces-box) {
    display: none;
  }
  .chapters :deep(.thread-row > :first-child) {
    min-width: 0;
  }
  .chapters :deep(.thread-row > .truncate) {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .chapters :deep(.thread-row) {
    padding-block: var(--spacing-sm);
  }
}
</style>
