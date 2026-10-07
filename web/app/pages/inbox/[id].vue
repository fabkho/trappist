<script setup lang="ts">
// A chat's old address, `/inbox/<conversation id>`, as a push notification
// still opens it (`supabase/functions/push/payload.ts`): the same conversation
// under Friends, `/friends/<conversation id>`, query and hash kept.
definePageMeta({
  redirect: (to) => ({
    path: `/friends/${encodeURIComponent(String(to.params.id))}`,
    query: to.query,
    hash: to.hash,
  }),
})
</script>

<template>
  <div />
</template>
