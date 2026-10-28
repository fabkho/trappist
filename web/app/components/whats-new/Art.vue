<script setup lang="ts">
import type { Component } from 'vue'
import { isKnownArt, type WhatsNewArt } from '~/utils/whatsNewArt'
import BuddyRead from './art/BuddyRead.vue'
import GroupChat from './art/GroupChat.vue'
import ChatReply from './art/ChatReply.vue'
import ChatOrder from './art/ChatOrder.vue'
import FeedBooks from './art/FeedBooks.vue'
import FeedComments from './art/FeedComments.vue'
import FeedPolls from './art/FeedPolls.vue'
import ProfileRecommend from './art/ProfileRecommend.vue'
import TwoPlaces from './art/TwoPlaces.vue'

// The picture of one „Was ist neu“ item (r10-whats-new-rich, docs/plans/whats-new-rich.md): the drawing
// a note file asks for with `art: <name>` under its bullet, in an inset panel (the room's own colour, a
// faint hairline: an inset ground, so a drawing sits in the sheet the way a group of rows does).
//
// The set is fixed and lives in the app (`utils/whatsNewArt.ts`, one component per name in `art/`):
// a note file names a picture, it never carries one. A name this build does not know draws nothing —
// the item's sentence is still there, in the order it was written.
//
// A drawing says nothing on its own, so the panel is `aria-hidden`: the bullet's sentence is what a
// screen reader hears, and it is the sentence that carries the item. What moves inside the drawing
// follows the same rule as everything else in the app — with Reduce Motion it stands still (each scene
// keeps a still that shows the same thing, docs/MOTION.md).
const props = defineProps<{ art: string }>()

/** Every name in the set and the component that draws it; TypeScript holds this map and the names together. */
const SCENES: Record<WhatsNewArt, Component> = {
  'buddy-read': BuddyRead,
  'chat-order': ChatOrder,
  'chat-reply': ChatReply,
  'feed-books': FeedBooks,
  'feed-comments': FeedComments,
  'feed-polls': FeedPolls,
  'group-chat': GroupChat,
  'profile-recommend': ProfileRecommend,
  'two-places': TwoPlaces,
}

const scene = computed(() => (isKnownArt(props.art) ? SCENES[props.art] : null))
</script>

<template>
  <div v-if="scene" class="rounded-md bg-surface p-md edge-faint" :data-art="art" data-testid="whatsNew.art" aria-hidden="true">
    <component :is="scene" />
  </div>
</template>
