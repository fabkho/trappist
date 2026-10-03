<script setup lang="ts">
import { safety as copy } from '~/copy/safety'
import { useSafetyStore } from '~/stores/safety'
import { useSessionStore } from '~/stores/session'

// "Blockierte Mitglieder" (SPEC.md §4.5, #19): whom she has blocked, newest
// first — face, name, "Freigeben" with a question in the row. Reached from the
// row in Einstellungen.
//
// The route is `/profil/einstellungen/blockiert`, set below. The file sits beside
// the other profile pages because, while `profil/einstellungen.vue` is a page
// without a `<NuxtPage />`, a file in a folder `einstellungen/` would be its
// child route and never draw. Once the settings page is `einstellungen/index.vue`
// this can move to `einstellungen/blockiert.vue`; the explicit path stays valid.
definePageMeta({
  layout: 'tabs',
  path: '/profil/einstellungen/blockiert',
  pageTransition: { name: 'push', mode: 'out-in' },
})
useHead({ title: copy.list.title })

const store = useSafetyStore()
const session = useSessionStore()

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
    <ShellNavBar :title="copy.list.title" back-to="/profil/einstellungen" :back-label="copy.list.back" />

    <div class="flex flex-col gap-md" data-testid="blocked.screen" :data-status="store.blocksStatus">
      <!-- Loading: static blocks, no shimmer (docs/MOTION.md) -->
      <div v-if="store.blocksStatus === 'idle' || store.blocksStatus === 'loading'" class="flex flex-col gap-sm" role="status" :aria-label="copy.list.loading" data-testid="blocked.loading">
        <div class="h-xxl rounded-xl bg-surface-container" />
        <div class="h-xxl rounded-xl bg-surface-container" />
      </div>

      <div v-else-if="store.blocksStatus === 'error'" class="flex flex-col gap-md" data-testid="blocked.loadError">
        <ErrorBanner>{{ store.blocksError }}</ErrorBanner>
        <AppButton tone="secondary" data-testid="blocked.retry" @click="store.loadBlocks()">{{ copy.list.loadFailed.retry }}</AppButton>
      </div>

      <!-- Nobody blocked -->
      <div v-else-if="store.blocks.length === 0" class="flex flex-col items-center gap-sm px-md py-xl text-center" data-testid="blocked.empty">
        <span class="text-ink-faint"><ShellIcon name="shield" size="xl" :stroke="1.3" /></span>
        <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ copy.list.empty.title }}</h2>
        <p class="text-body text-balance text-ink-muted">{{ copy.list.empty.text }}</p>
        <ErrorBanner v-if="store.unblockError" class="mt-sm" data-testid="blocked.error">{{ store.unblockError }}</ErrorBanner>
      </div>

      <template v-else>
        <p class="text-label text-ink-muted" data-testid="blocked.intro">{{ copy.list.intro }}</p>
        <ErrorBanner v-if="store.unblockError" data-testid="blocked.error">{{ store.unblockError }}</ErrorBanner>
        <ul class="flex flex-col gap-sm" :aria-label="copy.list.listLabel" data-testid="blocked.list">
          <li v-for="b in store.blocks" :key="b.memberId">
            <AppTile flush class="flex flex-col gap-sm px-md py-sm" data-testid="blocked.item" :data-member-id="b.memberId">
              <div class="flex items-center gap-md">
                <AppAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl ?? undefined" size="md" />
                <span class="min-w-0 flex-1 truncate font-serif text-body font-semibold text-ink italic" data-testid="blocked.name">
                  {{ b.name }}
                </span>
                <AppButton
                  v-if="store.confirmingUnblock !== b.memberId"
                  tone="secondary"
                  :block="false"
                  class="shrink-0"
                  :aria-label="copy.list.unblockLabel(b.name)"
                  data-testid="blocked.unblock"
                  @click="store.askUnblock(b.memberId)"
                >
                  {{ copy.list.unblock }}
                </AppButton>
              </div>
              <div v-if="store.confirmingUnblock === b.memberId" class="flex flex-col gap-sm" role="group" :aria-label="copy.list.unblockLabel(b.name)">
                <p class="text-caption text-ink-muted" data-testid="blocked.ask">{{ copy.list.unblockAsk(b.name) }}</p>
                <div class="flex items-center gap-sm">
                  <AppButton tone="secondary" :block="false" class="flex-1" data-testid="blocked.keep" @click="store.keepBlock()">
                    {{ copy.list.keep }}
                  </AppButton>
                  <AppButton tone="primary" :block="false" class="flex-1" data-testid="blocked.confirm" @click="store.unblock(b.memberId)">
                    {{ copy.list.unblockConfirm }}
                  </AppButton>
                </div>
              </div>
            </AppTile>
          </li>
        </ul>
      </template>
    </div>
  </div>
</template>
