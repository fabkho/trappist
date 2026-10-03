<script setup lang="ts">
import type { Birthday } from '~/data/admin'
import { orgaContent as copy } from '~/copy/orga-content'
import ContentIcon from './ContentIcon.vue'
import { monthGrid, monthYear, longDate } from './format'

// The month view of Geburtstage (Orga prototype C, "Monat"): Monday-first weeks,
// each day with the faces of who has her birthday then (the first face, "+n"
// for more), today on `accentSoft`, the days gone by faint. A face opens her in
// the member detail. Prev/next move by a month; the page loads that month.
const props = defineProps<{
  year: number
  month: number
  today: string
  birthdays: Birthday[]
  loading?: boolean
}>()
defineEmits<{ prev: []; next: [] }>()

const cells = computed(() => monthGrid(props.year, props.month))
const byDay = computed(() => {
  const map = new Map<string, Birthday[]>()
  for (const b of props.birthdays) map.set(b.birthday, [...(map.get(b.birthday) ?? []), b])
  return map
})
const navClass =
  'flex size-(--size-touch) items-center justify-center rounded-pill bg-surface-low text-ink focus-visible:outline-2 focus-visible:outline-accent'
</script>

<template>
  <AppCard class="flex flex-col gap-sm" data-testid="birthdays.month" :data-month="`${year}-${String(month).padStart(2, '0')}`" :aria-busy="loading || undefined">
    <div class="flex items-center gap-sm">
      <h3 class="min-w-0 flex-1 text-label font-semibold text-ink" aria-live="polite" data-testid="birthdays.monthTitle">
        {{ monthYear(year, month) }}
      </h3>
      <button type="button" :class="navClass" :aria-label="copy.birthdays.prevMonth" data-testid="birthdays.prevMonth" @click="$emit('prev')">
        <ContentIcon name="chevronLeft" size="sm" />
      </button>
      <button type="button" :class="navClass" :aria-label="copy.birthdays.nextMonth" data-testid="birthdays.nextMonth" @click="$emit('next')">
        <ContentIcon name="chevronRight" size="sm" />
      </button>
    </div>

    <div class="grid grid-cols-7 gap-y-xs">
      <span
        v-for="day in copy.birthdays.weekdays"
        :key="day"
        class="text-center text-overline font-semibold tracking-overline text-ink-faint uppercase"
        aria-hidden="true"
      >
        {{ day }}
      </span>
        <div
          v-for="(cell, i) in cells"
          :key="cell?.iso ?? `empty-${i}`"
          class="flex min-h-(--size-row-min) flex-col items-center gap-xs rounded-md py-xs"
          :class="cell?.iso === today ? 'bg-accent-soft' : ''"
          :aria-current="cell?.iso === today ? 'date' : undefined"
          :data-testid="cell ? 'birthdays.day' : undefined"
          :data-date="cell?.iso"
          :data-count="cell ? (byDay.get(cell.iso)?.length ?? 0) : undefined"
        >
          <template v-if="cell">
            <span class="sr-only">{{ copy.birthdays.dayLabel(longDate(cell.iso), (byDay.get(cell.iso) ?? []).map((b) => b.name)) }}</span>
            <span
              class="text-caption tabular-nums"
              :class="cell.iso === today ? 'font-semibold text-accent' : cell.iso < today ? 'text-ink-faint' : 'text-ink-muted'"
              aria-hidden="true"
            >
              {{ cell.day }}
            </span>
            <NuxtLink
              v-if="byDay.get(cell.iso)?.length"
              :to="`/orga/mitglieder/${byDay.get(cell.iso)![0]!.memberId}`"
              class="relative rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              :aria-label="copy.openMember(byDay.get(cell.iso)![0]!.name)"
              :class="cell.iso < today ? 'opacity-60' : ''"
              data-testid="birthdays.dayFace"
              :data-member-id="byDay.get(cell.iso)![0]!.memberId"
            >
              <AppAvatar
                :member-id="byDay.get(cell.iso)![0]!.memberId"
                :name="byDay.get(cell.iso)![0]!.name"
                :photo="byDay.get(cell.iso)![0]!.avatarUrl ?? undefined"
                size="sm"
                :ring="cell.iso === today ? 'accent' : 'none'"
                aria-hidden="true"
              />
              <span
                v-if="byDay.get(cell.iso)!.length > 1"
                class="absolute -right-xs -bottom-xs flex size-md items-center justify-center rounded-pill bg-accent text-overline leading-none font-semibold text-on-accent tabular-nums"
                aria-hidden="true"
              >
                +{{ byDay.get(cell.iso)!.length - 1 }}
              </span>
            </NuxtLink>
          </template>
        </div>
    </div>

    <p v-if="!loading && birthdays.length === 0" class="text-center text-caption text-ink-faint" data-testid="birthdays.monthEmpty">
      {{ copy.birthdays.monthEmpty }}
    </p>
  </AppCard>
</template>
