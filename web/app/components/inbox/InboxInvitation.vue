<script setup lang="ts">
import { inbox as copy } from '~/copy/inbox'
import type { InboxInvitation } from '~/data/inbox'

// A call's group she is invited to (docs/plans/groups.md, D24, mock g17): a row beside the waiting requests in Friends, with the
// book's cover, „Mira hat einen Gruppenchat für „Effi Briest“ eröffnet.“, „Beitreten“ and „Nicht jetzt“ (each a 44 px button
// named with the book). It lights Friends' dot like a request until she answers. The cover opens the call. Props in, emits out.
defineProps<{ invitation: InboxInvitation }>()
const emit = defineEmits<{ join: []; later: []; open: [] }>()
</script>

<template>
  <li class="row flex flex-col gap-sm py-ms" data-testid="inbox.invitation" :data-post-id="invitation.postId">
    <div class="flex items-center gap-ms">
      <button type="button" class="shrink-0" :aria-label="copy.invitation.openCall(invitation.bookTitle)" data-testid="inbox.invitationCover" @click="emit('open')">
        <UiCover :title="invitation.bookTitle" :authors="[]" :src="invitation.bookCover" size="xs" decorative />
      </button>
      <p class="min-w-0 flex-1 text-body" data-testid="inbox.invitationText">
        {{ copy.invitation.text(invitation.authorName.split(/\s+/)[0] ?? invitation.authorName, invitation.bookTitle) }}
      </p>
    </div>
    <div class="flex items-center justify-end gap-xs">
      <UiButton tone="plain" size="sm" :aria-label="copy.invitation.laterLabel(invitation.bookTitle)" data-testid="inbox.invitationLater" @click="emit('later')">
        {{ copy.invitation.later }}
      </UiButton>
      <UiButton tone="quiet" size="sm" :aria-label="copy.invitation.joinLabel(invitation.bookTitle)" data-testid="inbox.invitationJoin" @click="emit('join')">
        {{ copy.invitation.join }}
      </UiButton>
    </div>
  </li>
</template>
