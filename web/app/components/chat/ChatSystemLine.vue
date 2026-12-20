<script setup lang="ts">
import { computed } from 'vue'
import { groups as copy, systemLine, type Person } from '~/copy/groups'
import { firstName } from '~/data/groups'

// A group's system line, centred and quiet, no bubble (docs/plans/groups.md, § UI, System lines): worded from the ids
// the database names, never stored as text. „Du“ / „dich“ for herself, a member's first name, „Gelöschtes Mitglied“ for
// a member who has gone (`null`), and „Ehemaliges Mitglied“ for one the group no longer lists (she left or was removed).
// A key this app does not know says nothing (nothing is drawn rather than the key).
const props = defineProps<{
  /** The key (`message.body`: `group_added`, …). */
  body: string
  actorId: string | null
  subjectId: string | null
  /** The members the group lists (names by id). */
  members: ReadonlyArray<{ id: string; name: string }>
  /** Herself. */
  me: string | null
  /** The title of a call's group's book, for its opening line. */
  book?: string | null
  /** A public group's lines say „Community“ instead of „Gruppe“ (`copy/groups.ts`). */
  visibility?: 'private' | 'public'
}>()

function person(id: string | null): Person {
  if (id === null) return { id: null, name: null }
  const known = props.members.find((m) => m.id === id)
  return { id, name: known ? firstName(known.name) : copy.thread.unknownSender }
}

const words = computed(() =>
  systemLine(props.body, { actor: person(props.actorId), subject: person(props.subjectId) }, props.me, props.book ?? null, props.visibility ?? 'private'),
)
</script>

<template>
  <p v-if="words" class="system px-lg py-xs text-center text-caption text-ink-faint" data-testid="chat.system">{{ words }}</p>
</template>
