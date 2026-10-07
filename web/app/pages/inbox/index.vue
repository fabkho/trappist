<script setup lang="ts">
// The Inbox is Friends now (docs/matching/decision.md): `/inbox` stays as a
// redirect, so bookmarks, old links and the push notifications' URLs
// (`supabase/functions/push/payload.ts`, `public/push-sw.js`) keep working.
// Query and hash come along (`?mitglied=` opens a sheet there too).
definePageMeta({
  redirect: (to) => ({ path: '/friends', query: to.query, hash: to.hash }),
})
</script>

<template>
  <div />
</template>
