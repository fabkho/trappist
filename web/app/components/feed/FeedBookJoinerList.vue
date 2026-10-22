<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import type { FeedBookJoiner } from '~/data/feedBook'

// The list of „Wer liest mit?“: one row per joiner, in the order they joined, each opening her profile. For the call's author
// with a group, a small „im Chat“ after each joiner who is in it (`inChat`, which only she is told: D24); nothing marks the
// others and there is no list of who has not joined. Props in, an emit out.
defineProps<{ joiners: FeedBookJoiner[]; meId: string | null }>()
const emit = defineEmits<{ member: [id: string] }>()
</script>

<template>
  <UiRowGroup data-testid="feed.joinersList">
    <UiRow
      v-for="m in joiners"
      :key="m.memberId"
      as="button"
      :label="m.memberId === meId ? copy.buddy.me : m.name"
      :aria-label="m.inChat ? copy.joiners.inChatLabel(m.name) : copy.joiners.face(m.name)"
      :value="m.inChat ? copy.joiners.inChat : undefined"
      chevron
      data-testid="feed.joiner"
      @click="emit('member', m.memberId)"
    >
      <template #lead><MemberAvatar :member-id="m.memberId" :name="m.name" :photo="m.avatarUrl" size="sm" /></template>
    </UiRow>
  </UiRowGroup>
</template>
