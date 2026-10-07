<script setup lang="ts">
import { shell } from '~/copy/shell'

// The head tile of "Mein Profil" (docs/DESIGN.md §7): her face, her name in
// the serif italic, "age · city", and the way to edit. The map's profile sheet has
// a head of its own (grabber, ⋯ menu), so this is not part of `ProfileBody`.
defineProps<{
  memberId: string
  name: string | null
  photo: string | null
  /** "34 · Freiburg im Breisgau", or null while there is nothing to say. */
  meta: string | null
  /** Where "Bearbeiten" leads; without it (unfinished profile) there is no button. */
  editTo?: string
}>()
</script>

<template>
  <AppTile>
    <div class="flex items-start gap-md">
      <ProfileAvatar :member-id="memberId" :name="name" :photo="photo" />
      <div class="min-w-0 flex-1">
        <h2 class="font-serif text-title font-medium break-words text-ink italic" data-testid="profile.name">
          {{ name ?? shell.profile.unnamed }}
        </h2>
        <p v-if="meta" class="text-label tabular-nums text-ink-muted" data-testid="profile.meta">{{ meta }}</p>
        <NuxtLink
          v-if="editTo"
          :to="editTo"
          :aria-label="shell.profile.editLabel"
          class="mt-sm inline-flex min-h-(--size-touch) items-center gap-xs rounded-pill bg-surface-low px-md text-label font-medium text-ink focus-visible:outline-2 focus-visible:outline-accent"
          data-testid="profile.edit"
        >
          <ShellIcon name="pencil" size="xs" />
          {{ shell.profile.edit }}
        </NuxtLink>
      </div>
    </div>
  </AppTile>
</template>
