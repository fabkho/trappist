<script setup lang="ts">
import { computed } from 'vue'
import { groups as copy } from '~/copy/groups'
import type { Pickable } from '~/data/groupManage'
import { initialsAvatar } from '~/data/initialsAvatar'

// Who to put in a group (docs/plans/groups.md, § UI, mock g4): a thin wrapper over the base's `UiCheckList` (filter, a native
// checkbox row each, the count line, `min` / `max`) with the members she may add, their faces and the chosen faces as a row.
// The picker knows no request: the options are `addable_members()` rows already mapped (`Pickable`). `v-model` is the ids
// ticked, in the order they were ticked. Used by „Mitglieder hinzufügen“ (min 1, max = room left); the creation sheets
// use the idea B search/tray picker (`MemberSearchPicker`).
const props = withDefaults(
  defineProps<{
    options: readonly Pickable[]
    /** The most that can be chosen: 29 for a new group, the room left in an existing one. */
    max?: number
    /** The least: the count line says so while there are fewer. */
    min?: number
    testid?: string
  }>(),
  { max: undefined, min: 0, testid: 'groupPicker' },
)
const picked = defineModel<string[]>({ required: true })

const byId = computed(() => new Map(props.options.map((o) => [o.id, o])))
const chosenOptions = computed(() => picked.value.map((id) => byId.value.get(id)).filter((o): o is Pickable => !!o))
const chosen = computed(() => chosenOptions.value.map((o) => ({ initials: initialsAvatar(o.name).initials, photo: o.avatarUrl, label: o.name })))
const list = computed(() => props.options.map((o) => ({ id: o.id, label: o.name, face: o })))
</script>

<template>
  <div class="flex flex-col gap-sm">
    <UiAvatarStack v-if="chosen.length" :faces="chosen" :label="`${copy.new.chosen}: ${chosen.map((c) => c.label).join(', ')}`" :data-testid="`${testid}.chosen`">
      <template #face="{ index }">
        <MemberAvatar :member-id="chosenOptions[index]?.id ?? null" :name="chosenOptions[index]?.name" :photo="chosenOptions[index]?.avatarUrl" size="sm" solid />
      </template>
    </UiAvatarStack>
    <UiCheckList v-model="picked" :label="copy.new.who.list" :options="list" :min="min" :max="max" :testid="testid">
      <template #face="{ option }">
        <MemberAvatar :member-id="option.id" :name="option.label" :photo="(option.face as Pickable).avatarUrl" size="sm" />
      </template>
    </UiCheckList>
  </div>
</template>
