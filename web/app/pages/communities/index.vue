<script setup lang="ts">
import CommunityDiscovery from '~/components/communities/CommunityDiscovery.vue'
import { communities as copy } from '~/copy/communities'

// Communities discovery (docs/plans/chat-list-and-communities.md, C2; mock C1): the screen is `CommunityDiscovery`,
// shared with the preview sheet (`[id].vue`) so that the sheet always stands over dimmed discovery. No tab bar:
// the plain pushed-screen layout, Back to `/friends` and the safe-area chrome in the discovery header.
definePageMeta({ layout: 'plain' })
useHead({ title: copy.title })
</script>

<template>
  <CommunityDiscovery />
</template>
