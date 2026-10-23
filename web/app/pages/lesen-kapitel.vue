<script setup lang="ts">
// A chapter's comment thread of a buddy read (docs/plans/groups.md, G12, mock g12): the chat page in chapter mode, at
// `/friends/<conversation>/lesen/<buddyRead>/<position>` (the explicit path, as `pages/lesen.vue`).
definePageMeta({ layout: false, path: '/friends/:id/lesen/:read/:position' })
</script>

<template>
  <ChatPage />
</template>
