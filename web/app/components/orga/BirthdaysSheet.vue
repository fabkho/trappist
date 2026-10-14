<script setup lang="ts">
import type { Birthday } from '~/data/admin'
import { orgaContent as copy } from '~/copy/orga-content'
import { dayMonth } from './dates'

// A day's own list (r10): the month view shows one face and "+n" under a day, so
// the others used to be invisible. The face under a day is a button and opens this
// sheet with everyone who has her birthday that day — face, name, the age she
// turns (the same "wird 39" the lists above the calendar show; no new data) and
// her member page behind the row, the route every birthday row in the Orga takes.
// The day is the group's mono label ("24. Oktober"), as the lists above the
// calendar label their days; "Fertig" at the top right closes a list only read (no
// Cancel), and the scrim, Escape, a swipe down and the system Back do too. A day
// with one birthday opens the same sheet with its one row, so a day always behaves
// the same way.
const props = defineProps<{
  /** The day whose list is open (ISO), null while it is closed. */
  day: string | null
  /** Everyone with a birthday that day, in the list's order. */
  birthdays: Birthday[]
}>()
const emit = defineEmits<{ close: [] }>()

const open = computed({
  get: () => props.day !== null,
  set: (next) => {
    if (!next) emit('close')
  },
})

/** The last day: the panel stays mounted while it slides away, and its label has to stay too. */
const shownDay = ref('')
watch(
  () => props.day,
  (day) => {
    if (day) shownDay.value = day
  },
  { immediate: true },
)
/** The day as the group's label ("24. Oktober"). */
const dayLabel = computed(() => (shownDay.value ? dayMonth(shownDay.value) : ''))
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="copy.birthdays.title"
    :action="copy.birthdays.daySheetDone"
    :cancel="false"
    testid="birthdays.sheet"
    @action="emit('close')"
  >
    <OrgaGroup :label="dayLabel">
      <OrgaRow
        v-for="b in birthdays"
        :key="b.memberId"
        :to="`/orga/mitglieder/${b.memberId}`"
        :label="copy.openMember(b.name)"
        data-testid="birthdays.sheetRow"
        :data-member-id="b.memberId"
        :data-date="b.birthday"
      >
        <template #lead>
          <MemberAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl" size="sm" />
        </template>
        <span class="block truncate text-body text-ink">{{ b.name }}</span>
        <template #sub>{{ copy.birthdays.turning(b.turning) }}</template>
      </OrgaRow>
    </OrgaGroup>
  </UiSheet>
</template>
