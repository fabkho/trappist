<script setup lang="ts">
import { computed } from 'vue'
import { groups as copy } from '~/copy/groups'
import { communities as communityCopy } from '~/copy/communities'
import type { GroupInfo } from '~/data/groups'

// The head of a group chat (docs/plans/groups.md, § UI, g2): the conversation begins with the group's face (its picture,
// its book's cover or two members' faces), its name in the serif and one mono line („Gruppe · 4 Mitglieder“,
// „Buddy-Read · 6 Mitglieder“ for a call's group). The page puts it in the thread's head slot, where the 1:1's head stands;
// the buttons of the top bar (back, info) are the page's.
const props = defineProps<{
  info: GroupInfo
  /** Herself: the pair of faces is two other members (the group's list row shows the same two). */
  me: string | null
}>()

const faces = computed(() =>
  props.info.members
    .filter((m) => m.id !== props.me)
    .slice(0, 2)
    .map((m) => ({ id: m.id, name: m.name, avatarUrl: m.avatarUrl })),
)
const isCommunity = computed(() => props.info.visibility === 'public')
const meta = computed(() => copy.head.meta(props.info.memberCount, props.info.book !== null, props.info.visibility ?? 'private'))
</script>

<template>
  <span class="who" data-testid="group.head">
    <InboxGroupFace size="head" :title="info.name" :photo-url="info.photoUrl" :cover="info.book?.cover ?? null" :faces="faces" />
    <span class="name book-title">
      <span class="truncate" data-testid="chat.name">{{ info.name }}</span>
    </span>
  </span>
  <p class="figures relative mt-sm flex items-center gap-xxs text-meta text-ink-faint" data-testid="chat.stageMeta">
    <span
      v-if="isCommunity"
      class="inline-flex items-center"
      role="img"
      :aria-label="communityCopy.marks.public"
      data-testid="chat.publicMark"
    >
      <UiIcon name="globe" :size="13" aria-hidden="true" />
    </span>
    {{ meta }}
  </p>
</template>

<style scoped>
.who {
  position: relative;
  display: flex;
  max-width: 100%;
  flex-direction: column;
  align-items: center;
  gap: var(--spacing-md);
}
.name {
  display: flex;
  max-width: 100%;
  align-items: center;
  gap: var(--spacing-xs);
  font-size: var(--text-title);
  line-height: var(--text-title--line-height);
  letter-spacing: var(--text-title--letter-spacing);
  font-weight: var(--text-title--font-weight);
  font-family: var(--font-serif);
}
</style>
