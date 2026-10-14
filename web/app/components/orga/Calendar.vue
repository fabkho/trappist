<script setup lang="ts">
import type { Birthday } from '~/data/admin'
import { orgaContent as copy } from '~/copy/orga-content'
import { birthdaysByDay } from './birthdays'
import { monthGrid, monthYear, longDate, dayMonth } from './dates'

// The month view of Geburtstage (layout C, docs/design-sketches/orga): a quiet
// calendar on the page — the month as a headline with two round buttons,
// Monday-first weeks in mono, today an ink disc, the days gone by faint. A
// birthday is the face of who has it (the first, "+n" for more) under the day;
// that face is a button and opens the day's own list (`OrgaBirthdaysSheet`),
// so who the "+1" stands for is one tap away — and a day with a single birthday
// opens the same sheet with its one row. Prev/next move by a month; the page
// loads that month.
const props = defineProps<{
  year: number
  month: number
  today: string
  birthdays: Birthday[]
  loading?: boolean
}>()
defineEmits<{ prev: []; next: [] }>()

const cells = computed(() => monthGrid(props.year, props.month))
const byDay = computed(() => birthdaysByDay(props.birthdays))
/** Everyone with a birthday on that day (empty for a day nobody has one). */
const dayAt = (iso: string) => byDay.value.get(iso) ?? []
/** The day whose list is open (ISO), null while no sheet is. */
const openDay = ref<string | null>(null)
</script>

<template>
  <div class="flex flex-col gap-sm" data-testid="birthdays.month" :data-month="`${year}-${String(month).padStart(2, '0')}`" :aria-busy="loading || undefined">
    <div class="flex items-center gap-sm">
      <h3 class="min-w-0 flex-1 text-headline text-ink" aria-live="polite" data-testid="birthdays.monthTitle">
        {{ monthYear(year, month) }}
      </h3>
      <UiRoundButton icon="back" :label="copy.birthdays.prevMonth" data-testid="birthdays.prevMonth" @click="$emit('prev')" />
      <UiRoundButton icon="chevron" :label="copy.birthdays.nextMonth" data-testid="birthdays.nextMonth" @click="$emit('next')" />
    </div>

    <div class="grid grid-cols-7 gap-y-xs">
      <span
        v-for="day in copy.birthdays.weekdays"
        :key="day"
        class="eyebrow pt-sm text-center"
        aria-hidden="true"
      >
        {{ day }}
      </span>
        <div
          v-for="(cell, i) in cells"
          :key="cell?.iso ?? `empty-${i}`"
          class="flex min-h-(--size-row) flex-col items-center gap-xs py-xs"
          :aria-current="cell?.iso === today ? 'date' : undefined"
          :data-testid="cell ? 'birthdays.day' : undefined"
          :data-date="cell?.iso"
          :data-count="cell ? dayAt(cell.iso).length : undefined"
        >
          <template v-if="cell">
            <span class="sr-only">{{ copy.birthdays.dayLabel(longDate(cell.iso), dayAt(cell.iso).map((b) => b.name)) }}</span>
            <span
              class="flex size-(--spacing-lg) items-center justify-center rounded-pill figures text-caption"
              :class="cell.iso === today ? 'bg-ink text-on-ink' : cell.iso < today ? 'text-ink-faint' : 'text-ink-muted'"
              aria-hidden="true"
            >
              {{ cell.day }}
            </span>
            <button
              v-if="dayAt(cell.iso).length"
              type="button"
              class="-m-sm flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              :class="cell.iso < today ? 'opacity-60' : ''"
              :aria-label="copy.birthdays.dayBirthdays(dayMonth(cell.iso))"
              data-testid="birthdays.dayFace"
              :data-member-id="dayAt(cell.iso)[0]!.memberId"
              @click="openDay = cell.iso"
            >
              <span class="relative block">
                <MemberAvatar
                  :member-id="dayAt(cell.iso)[0]!.memberId"
                  :name="dayAt(cell.iso)[0]!.name"
                  :photo="dayAt(cell.iso)[0]!.avatarUrl ?? undefined"
                  size="xs"
                />
                <span
                  v-if="dayAt(cell.iso).length > 1"
                  class="absolute -right-xs -bottom-xs flex size-md items-center justify-center rounded-pill bg-accent figures text-meta leading-none text-on-ink"
                  aria-hidden="true"
                >
                  +{{ dayAt(cell.iso).length - 1 }}
                </span>
              </span>
            </button>
          </template>
        </div>
    </div>

    <p v-if="!loading && birthdays.length === 0" class="text-center text-caption text-ink-faint" data-testid="birthdays.monthEmpty">
      {{ copy.birthdays.monthEmpty }}
    </p>

    <OrgaBirthdaysSheet :day="openDay" :birthdays="openDay ? dayAt(openDay) : []" @close="openDay = null" />
  </div>
</template>
