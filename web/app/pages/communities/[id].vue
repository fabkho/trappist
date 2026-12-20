<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import CommunityPreview from '~/components/communities/CommunityPreview.vue'
import { communities as copy } from '~/copy/communities'
import type { CommunityRow } from '~/data/communities'
import { useCommunitiesStore } from '~/stores/communities'

// The public preview of a community for someone who is not in it (docs/plans/chat-list-and-communities.md, C2; mock
// C2): `community_public()` holds only the public face (title, description, signed picture, member count). „Beitreten“
// joins through the store (optimistic patch, errors in the community's sentences) and opens the chat. A member who
// lands on this address goes straight to the chat. Back leads to discovery.
definePageMeta({ layout: 'tabs' })
useHead({ title: copy.preview.title })

const store = useCommunitiesStore()
const route = useRoute()
const id = computed(() => String(route.params.id))

const row = ref<CommunityRow | null>(null)
const status = ref<'loading' | 'ready' | 'error' | 'missing'>('loading')
const error = ref<string | null>(null)
const joining = ref(false)
const joinError = ref<string | null>(null)
let seq = 0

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
  await navigateTo(`/friends/${id.value}`)
}

function back() {
  void navigateTo('/communities')
}
</script>

<template>
  <div>
    <UiTopBar :title="copy.preview.title" :back-label="copy.preview.back" back-testid="communityPreview.back" @back="back" />
    <ShellGate kind="inbox">
      <div class="flex flex-col gap-md pt-md">
        <div v-if="status === 'loading'" role="status" :aria-label="copy.preview.loading" class="py-xl text-center text-subhead text-ink-muted" data-testid="communityPreview.loading">
          {{ copy.preview.loading }}
        </div>

        <div v-else-if="status === 'error'" class="flex flex-col gap-md py-md">
          <ErrorBanner data-testid="communityPreview.error">{{ error ?? copy.preview.loadFailed }}</ErrorBanner>
          <UiButton tone="secondary" size="md" data-testid="communityPreview.retry" @click="load(true)">{{ copy.preview.retry }}</UiButton>
        </div>

        <div v-else-if="status === 'missing'" class="flex flex-col items-center gap-md py-xl text-center" data-testid="communityPreview.missing">
          <p class="text-subhead text-ink-muted">{{ copy.preview.notFound }}</p>
          <UiButton tone="secondary" size="md" data-testid="communityPreview.toCommunities" @click="back">{{ copy.preview.notFoundBack }}</UiButton>
        </div>

        <CommunityPreview v-else-if="row" :row="row" :joining="joining" :error="joinError" @join="join" />
      </div>
    </ShellGate>
  </div>
</template>
