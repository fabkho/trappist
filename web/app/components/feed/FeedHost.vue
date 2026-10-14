<script setup lang="ts">
import { firstName } from '~/components/orga/format'
import { feed as copy } from '~/copy/feed'
import { FEED_BODY_MAX, FEED_VISIBILITIES, type FeedVisibility } from '~/data/feed'
import { useFeedStore } from '~/stores/feed'
import { useOrgaStore } from '~/stores/orga'
import { useSafetyStore } from '~/stores/safety'

// Everything the Feed opens over its list, mounted once by the Feed's two pages: the composer (a `UiSheet`, the owner's
// choice over a page, mock e1: her words in the layer's text area, „Wer sieht das?“ always in view with the sentence
// what it means), the „⋯“ menu of a post, the questions before a delete or a hide (`UiConfirm`), and the sheet of who
// reacted. The state is the store's; this only draws it. A report and a block go on in `SafetyHost`.
const store = useFeedStore()
const safety = useSafetyStore()
const orga = useOrgaStore()
const router = useRouter()

// ------------------------------------------------------------------ composer

const editing = computed(() => store.composer.editing !== null)
const composerOpen = computed({
  get: () => store.composer.open,
  set: (open: boolean) => !open && store.closeComposer(),
})
const text = computed({
  get: () => store.composer.text,
  set: (value: string) => store.setText(value),
})
const visibility = computed({
  get: () => store.composer.visibility,
  set: (value: FeedVisibility) => (store.composer.visibility = value),
})
const why = computed(() => (visibility.value === 'all' ? copy.composer.whyAll : copy.composer.whyFriends))
const VISIBILITY = FEED_VISIBILITIES.map((value) => ({ value, label: copy.card.visibility[value], icon: value === 'all' ? 'globe' : 'people' }) as const)

// ---------------------------------------------------------------------- menu

const post = computed(() => store.menuFor)
// The sheet keeps its content through the exit motion.
const shown = ref<typeof store.menuFor>(null)
watch(post, (next) => next && (shown.value = next))
const menuOpen = computed({
  get: () => store.menuFor !== null,
  set: (open: boolean) => !open && store.closeMenu(),
})
const name = computed(() => shown.value?.authorName ?? '')
const mine = computed(() => shown.value?.mine === true)
const isOrga = computed(() => orga.isAdmin)
/** The Orga's rows: on any post; pinning only for „Alle“ and not hidden. */
const canPin = computed(() => shown.value != null && shown.value.visibility === 'all' && !shown.value.hidden)

function edit() {
  const p = shown.value
  if (p) store.openEdit(p)
}
function remove() {
  const p = shown.value
  if (p) store.ask({ kind: 'delete', post: p })
}
function hide() {
  const p = shown.value
  if (p) store.ask({ kind: 'hide', post: p })
}
function pin() {
  const p = shown.value
  if (p) void store.setPinned(p, !p.pinned)
}
function report() {
  const p = shown.value
  if (!p) return
  store.closeMenu()
  safety.start({ memberId: p.authorId, name: p.authorName, conversationId: null, postId: p.id })
  safety.askReport()
}
function block() {
  const p = shown.value
  if (!p) return
  store.closeMenu()
  safety.start({ memberId: p.authorId, name: p.authorName, conversationId: null })
  safety.askBlock()
}

// ----------------------------------------------------------------- the questions

const asked = ref<typeof store.asking>(null)
watch(
  () => store.asking,
  (next) => next && (asked.value = next),
)
const deleteOpen = computed({
  get: () => store.asking?.kind === 'delete',
  set: (open: boolean) => !open && store.cancelAsk(),
})
const hideOpen = computed({
  get: () => store.asking?.kind === 'hide',
  set: (open: boolean) => !open && store.cancelAsk(),
})
const askedName = computed(() => asked.value?.post.authorName ?? '')
const deleteText = computed(() =>
  asked.value?.post.mine ? copy.deleteAsk.text : copy.deleteAsk.orgaText(firstName(askedName.value) || askedName.value),
)

async function confirmDelete() {
  const wasOnDetail = store.detail?.id === asked.value?.post.id
  if ((await store.confirmDelete()) && wasOnDetail) void router.replace('/feed')
}
async function confirmHide() {
  const wasOnDetail = store.detail?.id === asked.value?.post.id
  if ((await store.confirmHide()) && wasOnDetail) void router.replace('/feed')
}

// --------------------------------------------------------------------- reactors

const reactorsOpen = computed({
  get: () => store.reactorsFor !== null,
  set: (open: boolean) => !open && store.closeReactors(),
})
</script>

<template>
  <div>
    <!-- Verfassen / Bearbeiten -->
    <UiSheet
      v-model:open="composerOpen"
      :title="editing ? copy.composer.editTitle : copy.composer.title"
      :action="editing ? copy.composer.save : copy.composer.share"
      :action-disabled="!store.canSubmit"
      testid="feed.composer"
      @action="store.submit()"
    >
      <div class="flex flex-col gap-md">
        <UiTextArea
          id="feed-body"
          v-model="text"
          :label="copy.composer.label"
          :placeholder="copy.composer.placeholder"
          :maxlength="FEED_BODY_MAX"
          data-autofocus
          data-testid="feed.composerText"
        />
        <p class="figures -mt-sm text-right text-footnote text-ink-faint" aria-live="off" data-testid="feed.composerCount">
          {{ copy.composer.counter(store.composer.text.length, FEED_BODY_MAX) }}
        </p>

        <!-- Wer sieht das? Always in view; not changeable once posted (a change would show or hide what others wrote for the other audience). -->
        <section v-if="!editing" class="flex flex-col gap-sm" aria-labelledby="feed-who">
          <h3 id="feed-who" class="eyebrow">{{ copy.composer.who }}</h3>
          <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.composer.whoLabel">
            <UiPill
              v-for="option in VISIBILITY"
              :key="option.value"
              radio
              :pressed="visibility === option.value"
              :data-testid="`feed.visibility.${option.value}`"
              @click="visibility = option.value"
            >
              <span class="inline-flex items-center gap-xs"><UiIcon :name="option.icon" :size="15" />{{ option.label }}</span>
            </UiPill>
          </div>
          <p class="text-caption text-ink-muted" data-testid="feed.composerWhy">{{ why }}</p>
        </section>
        <p v-else class="text-caption text-ink-muted" data-testid="feed.composerEditNote">{{ copy.composer.editNote }}</p>

        <ErrorBanner v-if="store.composer.error" data-testid="feed.composerError">{{ store.composer.error }}</ErrorBanner>
      </div>
    </UiSheet>

    <!-- „⋯“ -->
    <UiSheet v-model:open="menuOpen" :title="copy.menu.title(firstName(name) || name)" testid="feed.menuSheet">
      <div v-if="shown" class="flex flex-col gap-md">
        <UiRowGroup v-if="mine && !shown.hidden">
          <UiRow as="button" icon="pencil" :label="copy.menu.edit" data-testid="feed.edit" @click="edit" />
          <UiRow as="button" tone="danger" icon="trash" :label="copy.menu.delete" data-testid="feed.delete" @click="remove" />
        </UiRowGroup>
        <UiRowGroup v-else-if="mine">
          <UiRow as="button" tone="danger" icon="trash" :label="copy.menu.delete" data-testid="feed.delete" @click="remove" />
        </UiRowGroup>

        <template v-if="isOrga">
          <section class="flex flex-col gap-sm" aria-labelledby="feed-orga">
            <h3 id="feed-orga" class="eyebrow">{{ copy.menu.orga }}</h3>
            <UiRowGroup>
              <UiRow
                v-if="canPin || shown.pinned"
                as="button"
                icon="pin"
                :label="shown.pinned ? copy.menu.unpin : copy.menu.pin"
                :value="shown.pinned ? undefined : store.pinned ? copy.menu.pinReplaces : undefined"
                data-testid="feed.pin"
                @click="pin"
              />
              <UiRow v-if="!shown.hidden" as="button" icon="eyeOff" :label="copy.menu.hide" data-testid="feed.hide" @click="hide" />
              <UiRow
                v-if="!mine"
                as="button"
                tone="danger"
                icon="trash"
                :label="copy.menu.orgaDelete"
                data-testid="feed.orgaDelete"
                @click="remove"
              />
            </UiRowGroup>
            <p class="text-caption text-ink-muted">
              {{ copy.menu.hideNote(firstName(name) || name) }}
              <template v-if="!canPin && !shown.pinned"> {{ copy.menu.pinNote }}</template>
            </p>
          </section>
        </template>

        <UiRowGroup v-if="!mine">
          <UiRow as="button" tone="danger" icon="flag" :label="copy.menu.report" data-testid="feed.report" @click="report" />
          <UiRow
            as="button"
            tone="danger"
            icon="ban"
            :label="copy.menu.block(firstName(name) || name)"
            data-testid="feed.block"
            @click="block"
          />
        </UiRowGroup>
      </div>
    </UiSheet>

    <UiConfirm
      v-model:open="deleteOpen"
      :title="copy.deleteAsk.title"
      :text="deleteText"
      :action="copy.deleteAsk.confirm"
      :busy="store.askBusy"
      :error="store.askError"
      testid="feed.deleteConfirm"
      @confirm="confirmDelete"
    />
    <UiConfirm
      v-model:open="hideOpen"
      :title="copy.hideAsk.title"
      :text="copy.hideAsk.text(firstName(askedName) || askedName)"
      :action="copy.hideAsk.confirm"
      tone="primary"
      :busy="store.askBusy"
      :error="store.askError"
      testid="feed.hideConfirm"
      @confirm="confirmHide"
    />

    <!-- Wer hat reagiert? -->
    <UiSheet v-model:open="reactorsOpen" :title="copy.reactors.title" :cancel="false" :action="copy.reactors.done" testid="feed.reactorsSheet" @action="store.closeReactors()">
      <div class="flex flex-col gap-sm" :data-status="store.reactorsStatus">
        <div v-if="store.reactorsStatus === 'loading'" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading">
          <UiSkeleton class="h-(--size-row) rounded-md" />
          <UiSkeleton class="h-(--size-row) rounded-md" :wave="1" />
        </div>
        <ErrorBanner v-else-if="store.reactorsStatus === 'error'">{{ copy.reactors.loadFailed }}</ErrorBanner>
        <p v-else-if="store.reactors.length === 0" class="text-body text-ink-muted">{{ copy.reactors.empty }}</p>
        <ul v-else class="flex flex-col" data-testid="feed.reactors">
          <li v-for="r in store.reactors" :key="r.memberId" class="flex min-h-(--size-row) items-center gap-ms" data-testid="feed.reactor">
            <MemberAvatar :member-id="r.memberId" :name="r.name" :photo="r.avatarUrl" size="sm" />
            <span class="min-w-0 flex-1 truncate text-body">{{ r.name }}</span>
            <span class="text-title" aria-hidden="true">{{ r.emoji }}</span>
          </li>
        </ul>
      </div>
    </UiSheet>
  </div>
</template>
