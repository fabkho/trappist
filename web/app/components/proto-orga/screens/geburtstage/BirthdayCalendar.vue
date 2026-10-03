<script setup lang="ts">
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { WEEKDAYS_SHORT, type Cell } from './-local'

/**
 * The month as a 7-column grid, Monday first: a face (or a dot, where the
 * screen is dense) on every day someone has a birthday, today on the accent
 * fill. The frame around it is the variant's — a tile, a card, or nothing.
 */
withDefaults(defineProps<{ cells: Cell[]; label: string; faces?: boolean }>(), { faces: true })
</script>

<template>
  <div class="flex flex-col gap-sm">
    <div class="flex items-center gap-sm">
      <p class="min-w-0 flex-1 text-caption font-semibold text-ink-muted">{{ label }}</p>
      <span class="-my-xs flex items-center gap-xs text-ink-muted">
        <span class="flex size-xl items-center justify-center rounded-pill bg-surface-low"><OIcon name="chevronLeft" size="sm" /></span>
        <span class="flex size-xl items-center justify-center rounded-pill bg-surface-low"><OIcon name="chevronRight" size="sm" /></span>
      </span>
    </div>

    <div class="grid grid-cols-7">
      <span
        v-for="d in WEEKDAYS_SHORT"
        :key="d"
        class="pb-xs text-center text-overline font-semibold tracking-overline text-ink-faint uppercase"
      >
        {{ d }}
      </span>

      <div
        v-for="(cell, i) in cells"
        :key="i"
        class="flex flex-col items-center justify-start gap-xs rounded-md py-xs"
        :class="cell.today ? 'bg-accent-soft' : ''"
      >
        <template v-if="cell.day">
          <span
            class="text-overline leading-none tabular-nums"
            :class="cell.today ? 'font-semibold text-accent' : cell.past ? 'text-ink-faint' : 'text-ink-muted'"
          >
            {{ cell.day }}
          </span>
          <template v-if="faces">
            <OAvatar v-if="cell.member" :member="cell.member" size="xs" :ring="cell.today ? 'accent' : 'none'" />
            <span v-else class="size-(--size-avatar-xs)" />
          </template>
          <template v-else>
            <span v-if="cell.member" class="size-sm rounded-pill" :class="cell.past ? 'bg-outline' : 'bg-accent'" />
            <span v-else class="size-sm" />
          </template>
        </template>
      </div>
    </div>
  </div>
</template>
