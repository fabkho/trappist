<script setup lang="ts">
import { communities as copy } from '~/copy/communities'
import type { CommunityRow } from '~/data/communities'

// The public face of a community for someone who is not in it (docs/plans/chat-list-and-communities.md, C2; mock C2):
// its picture, the public mark, title, description and member count, and „Beitreten“. No roster, no messages, no chat
// media: those are the members' (`community_public()`). Shown in the preview bottom sheet over discovery.
const props = withDefaults(defineProps<{ row: CommunityRow; joining?: boolean; error?: string | null }>(), {
  joining: false,
  error: null,
})
const emit = defineEmits<{ join: [] }>()
</script>

<template>
  <div class="flex flex-col gap-lg" data-testid="communityPreview">
    <div class="flex flex-col items-center gap-xs text-center">
      <InboxGroupFace size="head" :title="props.row.title" :photo-url="props.row.photoUrl" />
      <p class="figures inline-flex items-center gap-xxs text-meta text-ink-faint" data-testid="communityPreview.publicMark">
        <UiIcon name="globe" :size="13" aria-hidden="true" />
        {{ copy.preview.publicMark }}
      </p>
      <h2 class="text-title font-medium text-ink" data-testid="communityPreview.title">{{ props.row.title }}</h2>
      <p v-if="props.row.description" class="text-subhead text-ink-muted" data-testid="communityPreview.description">{{ props.row.description }}</p>
      <p class="figures text-meta text-ink-faint" data-testid="communityPreview.memberCount">{{ copy.memberCount(props.row.memberCount) }}</p>
    </div>
    <ErrorBanner v-if="props.error" data-testid="communityPreview.joinError">{{ props.error }}</ErrorBanner>
    <UiButton block size="md" :disabled="props.joining" data-testid="communityPreview.join" @click="emit('join')">
      {{ props.joining ? copy.preview.joining : copy.preview.join }}
    </UiButton>
  </div>
</template>
