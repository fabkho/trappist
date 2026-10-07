<script setup lang="ts">
import { safety as copy } from '~/copy/safety'
import { useSafetyStore } from '~/stores/safety'
import { useSessionStore } from '~/stores/session'

// "Blockierte Mitglieder" (SPEC.md §4.5, #19): whom she has blocked, newest
// first. Layout C (docs/design-sketches/sicherheit): the round back button, the
// large title, what blocking means, one row group — face, name, "Freigeben" as a
// quiet pill — and the question in Libellus' confirmation dialog (UiConfirm, its
// action in ink: it can be taken back). Nobody blocked: Libellus' empty state with
// a shield for its drawing. Reached from the row in Einstellungen.
//
// The route is `/profil/einstellungen/blockiert`, set below. The file sits beside
// the other profile pages because, while `profil/einstellungen.vue` is a page
// without a `<NuxtPage />`, a file in a folder `einstellungen/` would be its
// child route and never draw. Once the settings page is `einstellungen/index.vue`
// this can move to `einstellungen/blockiert.vue`; the explicit path stays valid.
definePageMeta({
  layout: 'tabs',
  path: '/profil/einstellungen/blockiert',
})
useHead({ title: copy.list.title })

const store = useSafetyStore()
const session = useSessionStore()

/** The member the dialog asks about (the store's `confirmingUnblock`). */
const asking = computed(() => store.blocks.find((b) => b.memberId === store.confirmingUnblock) ?? null)
/** Who the dialog names, kept while it leaves (the store has let her go by then). */
const named = ref<{ memberId: string; name: string } | null>(null)
watch(asking, (b) => b && (named.value = b))
const dialogOpen = computed({
  get: () => asking.value !== null,
  set: (open: boolean) => {
    if (!open) store.keepBlock()
  },
})

watch(
  () => session.user?.id ?? null,
  (id) => {
    if (id) void store.openBlocks(id)
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <UiTopBar :back-label="copy.list.back" back-testid="blocked.back" @back="navigateTo('/profil/einstellungen')" />

    <header class="pt-bar">
      <h1 class="text-large-title" data-testid="blocked.title">{{ copy.list.title }}</h1>
    </header>

    <div class="flex flex-col gap-md pt-md" data-testid="blocked.screen" :data-status="store.blocksStatus">
      <!-- Loading: the rows' places, breathing in Libellus' wave. -->
      <div
        v-if="store.blocksStatus === 'idle' || store.blocksStatus === 'loading'"
        class="flex flex-col gap-sm pt-md"
        role="status"
        :aria-label="copy.list.loading"
        data-testid="blocked.loading"
      >
        <UiSkeleton class="h-(--size-row) rounded-md" />
        <UiSkeleton class="h-(--size-row) rounded-md" :wave="1" />
      </div>

      <div v-else-if="store.blocksStatus === 'error'" class="flex flex-col gap-md pt-md" data-testid="blocked.loadError">
        <ErrorBanner>{{ store.blocksError }}</ErrorBanner>
        <UiButton tone="secondary" block data-testid="blocked.retry" @click="store.loadBlocks()">{{ copy.list.loadFailed.retry }}</UiButton>
      </div>

      <!-- Nobody blocked: Libellus' empty state, a shield for its drawing. -->
      <div v-else-if="store.blocks.length === 0" class="pt-xxl">
        <UiEmptyState screen="blocked" :title="copy.list.empty.title" :text="copy.list.empty.text">
          <template #art>
            <svg viewBox="0 0 120 120" fill="none" class="size-(--size-cover-xl) text-ink-faint" aria-hidden="true">
              <path d="M60 14 22 28v30c0 25 17 41 38 48 21-7 38-23 38-48V28z" stroke="currentColor" stroke-width="1" stroke-linejoin="round" />
              <path d="M60 26 32 36v22c0 19 12 31 28 37" stroke="currentColor" stroke-width="1" stroke-dasharray="3 4" />
            </svg>
          </template>
          <ErrorBanner v-if="store.unblockError" data-testid="blocked.error">{{ store.unblockError }}</ErrorBanner>
        </UiEmptyState>
      </div>

      <template v-else>
        <p class="text-body text-ink-muted" data-testid="blocked.intro">{{ copy.list.intro }}</p>
        <ErrorBanner v-if="store.unblockError" data-testid="blocked.error">{{ store.unblockError }}</ErrorBanner>
        <UiListMotion tag="ul" class="blocked-list overflow-hidden rounded-md bg-fill edge-faint" :aria-label="copy.list.listLabel" data-testid="blocked.list">
          <li v-for="b in store.blocks" :key="b.memberId" class="blocked-item" data-testid="blocked.item" :data-member-id="b.memberId">
            <div class="flex min-h-(--size-row-min) items-center gap-ms px-inset">
              <MemberAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl" size="sm" />
              <span class="min-w-0 flex-1 truncate text-body text-ink" data-testid="blocked.name">{{ b.name }}</span>
              <UiButton
                tone="quiet"
                size="sm"
                :aria-label="copy.list.unblockLabel(b.name)"
                data-testid="blocked.unblock"
                @click="store.askUnblock(b.memberId)"
              >
                {{ copy.list.unblock }}
              </UiButton>
            </div>
          </li>
        </UiListMotion>
      </template>
    </div>

    <UiConfirm
      v-model:open="dialogOpen"
      :title="named ? copy.list.unblockTitle(named.name) : ''"
      :text="named ? copy.list.unblockAsk(named.name) : ''"
      :action="copy.list.unblockConfirm"
      tone="primary"
      testid="blocked.dialog"
      @confirm="asking && store.unblock(asking.memberId)"
    />
  </div>
</template>

<style scoped>
/* Each row stands in a list item: UiRow's divider, drawn here. */
.blocked-item + .blocked-item {
  position: relative;
}
.blocked-item + .blocked-item::before {
  position: absolute;
  top: 0;
  right: 0;
  left: var(--spacing-inset);
  height: var(--stroke-hairline);
  background: var(--color-hairline-strong);
  content: '';
}
</style>
