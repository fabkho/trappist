<script setup lang="ts">
import { computed, ref } from 'vue'
import { groups as copy } from '~/copy/groups'
import { communities as communityCopy } from '~/copy/communities'
import { useChatStore } from '~/stores/chat'
import { muteChoiceOf, muteSummary, muteUntil, MUTE_CHOICES, type MuteChoice } from '~/utils/groupMute'

// The mute entry of a group's info sheet (docs/plans/groups.md, D12, § Push and mute): one row, „Benachrichtigungen“ with
// where it stands („Ton an“, „Stumm bis 18:30“, „Immer stumm“), opening a sheet with four choices: „8 Stunden“, „1 Woche“,
// „Immer“, „Ton an“. A choice is made by touching it: it saves at once and the sheet closes. Its own component so the
// management rows of the info sheet (G4) and this one never edit the same lines. Not in the shared base: it speaks to the
// chat store and carries the group's own German; the parts it is made of (UiSheet, UiRow) are the base's.
const props = withDefaults(
  defineProps<{ conversationId: string; mutedUntil: string | null; community?: boolean; inline?: boolean }>(),
  { community: false, inline: false },
)

const store = useChatStore()
const open = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)

const summary = computed(() => muteSummary(props.mutedUntil))
/** A community keeps „Stumm“ apart from its notifications switch and says „Community“ in the sheet. */
const muteCopy = computed(() =>
  props.community
    ? { row: communityCopy.info.mute, title: communityCopy.mute.title, note: communityCopy.mute.note, close: communityCopy.mute.close }
    : { row: copy.info.mute.row, title: copy.info.mute.title, note: copy.info.mute.note, close: copy.info.mute.close },
)
/** The choice that is the state (a running timer has none: no radio is on, the row says until when). */
const current = computed(() => muteChoiceOf(props.mutedUntil))

function show() {
  error.value = null
  open.value = true
}

async function choose(choice: MuteChoice) {
  if (busy.value) return
  busy.value = true
  error.value = null
  const failed = await store.muteGroup(props.conversationId, muteUntil(choice))
  busy.value = false
  if (failed) {
    error.value = failed
    return
  }
  open.value = false
}
</script>

<template>
  <UiRowGroup v-if="!inline">
    <UiRow as="button" :label="muteCopy.row" :value="summary" chevron data-testid="group.mute" @click="show">
      <template #lead>
        <!-- A bell with a stroke through it, on the icon grid (the base has no bell-off yet). -->
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" :style="{ strokeWidth: 'var(--stroke-icon)' }" class="text-ink-faint" aria-hidden="true">
          <path d="M18 14.5V11a6 6 0 0 0-9.3-5M6 11v3.5L4.5 17h11M10 20a2 2 0 0 0 4 0M3 3l18 18" />
        </svg>
      </template>
    </UiRow>
  </UiRowGroup>
  <UiRow v-else as="button" :label="muteCopy.row" :value="summary" chevron data-testid="group.mute" @click="show">
    <template #lead>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" :style="{ strokeWidth: 'var(--stroke-icon)' }" class="text-ink-faint" aria-hidden="true">
        <path d="M18 14.5V11a6 6 0 0 0-9.3-5M6 11v3.5L4.5 17h11M10 20a2 2 0 0 0 4 0M3 3l18 18" />
      </svg>
    </template>
  </UiRow>

  <UiSheet v-model:open="open" :title="muteCopy.title" testid="group.muteSheet" :cancel="false" :action="muteCopy.close" @action="open = false">
    <div class="flex flex-col gap-md pb-lg">
      <!-- A native radio group: arrow keys move and select, VoiceOver says „1 of 4“; each row is a 44 px target. -->
      <fieldset class="m-0 border-0 p-0" :disabled="busy">
        <legend class="sr-only">{{ copy.info.mute.legend }}</legend>
        <UiRowGroup>
          <label
            v-for="choice in MUTE_CHOICES"
            :key="choice"
            class="mute-choice relative flex min-h-(--size-touch) cursor-pointer items-center justify-between gap-ms px-inset text-body"
            :data-testid="`group.mute.${choice}`"
          >
            <span>{{ copy.info.mute.choices[choice] }}</span>
            <input
              type="radio"
              name="group-mute"
              class="peer absolute inset-0 m-0 size-full cursor-pointer opacity-0"
              :value="choice"
              :checked="current === choice"
              @change="choose(choice)"
            />
            <UiIcon name="check" :size="18" class="text-accent opacity-0 peer-checked:opacity-100" aria-hidden="true" />
          </label>
        </UiRowGroup>
      </fieldset>
      <p class="text-caption text-ink-faint" data-testid="group.muteNote">{{ muteCopy.note }}</p>
      <p v-if="error" class="text-subhead text-error" role="alert" data-testid="group.muteError">{{ error }}</p>
    </div>
  </UiSheet>
</template>

<style scoped>
.mute-choice:has(:focus-visible) {
  outline: 2px solid var(--color-accent);
  outline-offset: -2px;
}
</style>
