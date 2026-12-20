<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import CommunityDiscovery from '~/components/communities/CommunityDiscovery.vue'
import CommunityPreview from '~/components/communities/CommunityPreview.vue'
import { communities as copy } from '~/copy/communities'
import type { CommunityRow } from '~/data/communities'
import { useCommunitiesStore } from '~/stores/communities'

// The public preview of a community for someone who is not in it (docs/plans/chat-list-and-communities.md, C2; mock
// C2): `community_public()` holds only the public face (title, description, signed picture, member count). It stands
// as a rounded bottom sheet over dimmed discovery (`CommunityDiscovery`, the same screen as `/communities`), with a
// grabber and „Fertig“; backdrop and „Fertig“ close it back to `/communities`. „Beitreten“ joins through the store
// (optimistic patch, errors in the community's sentences) and opens the chat. A member who lands on this address goes
// straight to the chat; the deep link stays the same.
definePageMeta({ layout: 'plain' })
useHead({ title: copy.preview.title })

const store = useCommunitiesStore()
const route = useRoute()
const id = computed(() => String(route.params.id))

const row = ref<CommunityRow | null>(null)
const status = ref<'loading' | 'ready' | 'error' | 'missing'>('loading')
const error = ref<string | null>(null)
const joining = ref(false)
const joinError = ref<string | null>(null)
const open = ref(true)
let seq = 0

const sheetOpen = computed({
  get: () => open.value,
  set: (value: boolean) => {
    if (!value) close()
  },
})

async function load(force = false) {
  const request = ++seq
  if (force || !row.value) {
    status.value = 'loading'
    error.value = null
  }
  joinError.value = null
  const result = await store.preview(id.value)
  if (request !== seq) return
  if (result.error !== null) {
    status.value = 'error'
    error.value = result.error
    return
  }
  if (!result.data) {
    row.value = null
    status.value = 'missing'
    return
  }
  row.value = result.data
  status.value = 'ready'
  if (result.data.joined) await navigateTo(`/friends/${id.value}`, { replace: true })
}

onMounted(() => void load())
watch(id, () => void load())

async function join() {
  if (joining.value || !row.value) return
  joining.value = true
  joinError.value = null
  const failed = await store.join(id.value)
  joining.value = false
  if (failed) {
    joinError.value = failed
    return
  }
  open.value = false
  await navigateTo(`/friends/${id.value}`)
}

function close() {
  if (!open.value) return
  open.value = false
  void navigateTo('/communities', { replace: true })
}
</script>

<template>
  <div>
    <CommunityDiscovery />
    <UiSheet
      v-model:open="sheetOpen"
      :title="copy.preview.title"
      testid="communityPreviewSheet"
      :cancel="false"
      :action="copy.preview.close"
      @action="close"
    >
      <div class="flex flex-col gap-md pb-lg">
        <div v-if="status === 'loading'" role="status" :aria-label="copy.preview.loading" class="py-xl text-center text-subhead text-ink-muted" data-testid="communityPreview.loading">
          {{ copy.preview.loading }}
        </div>

        <div v-else-if="status === 'error'" class="flex flex-col gap-md py-md">
          <ErrorBanner data-testid="communityPreview.error">{{ error ?? copy.preview.loadFailed }}</ErrorBanner>
          <UiButton tone="secondary" size="md" data-testid="communityPreview.retry" @click="load(true)">{{ copy.preview.retry }}</UiButton>
        </div>

        <div v-else-if="status === 'missing'" class="flex flex-col items-center gap-md py-xl text-center" data-testid="communityPreview.missing">
          <p class="text-subhead text-ink-muted">{{ copy.preview.notFound }}</p>
          <UiButton tone="secondary" size="md" data-testid="communityPreview.toCommunities" @click="close">{{ copy.preview.notFoundBack }}</UiButton>
        </div>

        <CommunityPreview v-else-if="row" :row="row" :joining="joining" :error="joinError" @join="join" />
      </div>
    </UiSheet>
  </div>
</template>
