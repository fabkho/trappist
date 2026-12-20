<script setup lang="ts">
import { orga } from '~/copy/orga'
import type { GroupStats } from '~/data/admin'

// The Orga's numbers about groups, communities and buddy reads (owner decision 2026-10-23): figures between hairlines,
// as the Kreis above them, and nothing to tap: the Orga sees no group, no community, no name, no member of one. Props only.
const props = defineProps<{ stats: GroupStats }>()

const cells = computed(() => {
  const list = [
    { key: 'groups', label: orga.overview.groupsCreated, value: props.stats.groups },
    { key: 'last30', label: orga.overview.groupsLast30, value: props.stats.groupsLast30Days },
    { key: 'started', label: orga.overview.buddyReadsStarted, value: props.stats.buddyReadsStarted },
    { key: 'finished', label: orga.overview.buddyReadsFinished, value: props.stats.buddyReadsFinished },
    { key: 'communities', label: orga.overview.communities, value: props.stats.communities },
    { key: 'communitiesLast30', label: orga.overview.communitiesLast30, value: props.stats.communitiesLast30Days },
    { key: 'communityMembers', label: orga.overview.communityMembers, value: props.stats.communityMembers },
  ]
  const lastRowStart = list.length - (list.length % 2 || 2)
  return list.map((cell, i) => {
    const right = i % 2 === 0
    const bottom = i < lastRowStart
    const edge = [
      right && i !== list.length - 1 ? 'border-r-(length:--stroke-hairline) pr-md' : '',
      bottom ? 'border-b-(length:--stroke-hairline)' : '',
      right ? '' : 'pl-md',
    ].filter(Boolean).join(' ')
    return { ...cell, edge }
  })
})
</script>

<template>
  <section data-testid="orga.groupStats">
    <div class="flex h-(--size-touch) items-center">
      <h2 class="eyebrow">{{ orga.overview.groups }}</h2>
    </div>
    <div class="grid grid-cols-2 border-y-(length:--stroke-hairline) border-hairline-strong">
      <div v-for="cell in cells" :key="cell.key" class="cell flex min-w-0 flex-col gap-xs border-hairline py-md" :class="cell.edge" :data-testid="`orga.groupStat.${cell.key}`">
        <span class="eyebrow">{{ cell.label }}</span>
        <span class="value text-figure tabular-nums" :style="{ '--chars': String(cell.value).length }" data-testid="orga.groupStatValue">{{ cell.value }}</span>
      </div>
    </div>
    <p class="pt-sm text-meta text-ink-faint">{{ orga.overview.groupsHint }}</p>
  </section>
</template>

<style scoped>
.cell {
  container-type: inline-size;
}
.value {
  display: flex;
  height: var(--text-figure--line-height);
  align-items: center;
  font-size: min(var(--text-figure), calc(100cqi / (max(var(--chars, 3), 3) * 0.62)));
}
</style>
