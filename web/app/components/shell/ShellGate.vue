<script setup lang="ts">
import { shell } from '~/copy/shell'
import { useProfileStore } from '~/stores/profile'

// What guards Karte, Friends and Feed in the page (spec 4.1 U5): an unfinished profile
// sees the locked state, a finished one sees the screen. It reads the profile
// store, so it opens the moment the wizard's `load()` flips `isComplete`. The
// route itself is never refused: she should be able to see what she is missing.
defineProps<{ kind: 'karte' | 'inbox' | 'feed' }>()

const profile = useProfileStore()
</script>

<template>
  <ShellLocked v-if="profile.profile && !profile.isComplete" :kind="kind" />

  <div v-else-if="!profile.profile && profile.status === 'error'" class="flex flex-col gap-md">
    <ErrorBanner data-testid="gate.error">{{ shell.loadFailed.banner }}</ErrorBanner>
    <UiButton tone="secondary" block data-testid="gate.retry" @click="profile.load()">
      {{ shell.loadFailed.retry }}
    </UiButton>
  </div>

  <div v-else>
    <slot />
  </div>
</template>
