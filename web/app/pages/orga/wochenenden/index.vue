<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import type { AdminWeekend, WeekendState } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import ContentGroup from '~/components/orga/content/ContentGroup.vue'
import ContentRow from '~/components/orga/content/ContentRow.vue'
import ContentIcon from '~/components/orga/content/ContentIcon.vue'
import { dateRange } from '~/components/orga/content/format'

// Wochenenden (SPEC.md §4.6, #24; Orga prototype C "Liste"): kommend (soonest
// first), vergangen (newest first) and beendet, as the database sorts them,
// each row with its dates, place and how many members have it in their
// profile. A row opens the weekend (edit, attendees, beenden); "Neues
// Wochenende" sits at the foot of the coming ones.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: copy.weekends.title })

const store = useOrgaContentStore()
onMounted(() => void store.loadWeekends())

const ORDER: WeekendState[] = ['upcoming', 'past', 'retired']
const groups = computed(() =>
  ORDER.map((state) => ({ state, weekends: store.weekends.filter((w) => w.state === state) })),
)
const sub = (w: AdminWeekend) => `${dateRange(w.startsOn, w.endsOn)} · ${w.location}`
</script>

<template>
  <div data-testid="weekends.screen" :data-status="store.weekendsStatus">
    <ShellNavBar :title="copy.weekends.title" back-to="/orga" :back-label="copy.back" />

    <div v-if="store.weekendsStatus === 'error'" class="flex flex-col gap-sm">
      <ErrorBanner data-testid="weekends.error">{{ store.weekendsError ?? copy.loadFailed }}</ErrorBanner>
      <AppButton tone="secondary" data-testid="weekends.retry" @click="store.loadWeekends()">{{ copy.retry }}</AppButton>
    </div>

    <div v-else-if="store.weekendsStatus !== 'ready'" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading">
      <span class="h-md w-1/3 rounded-sm bg-surface-high" />
      <span class="h-(--size-row-min) rounded-lg bg-surface-high" />
      <span class="h-(--size-row-min) rounded-lg bg-surface-high" />
    </div>

    <div v-else class="flex flex-col gap-lg">
      <template v-for="group in groups" :key="group.state">
        <ContentGroup
          v-if="group.state === 'upcoming' || group.weekends.length"
          :label="copy.weekends.groups[group.state]"
          :count="group.weekends.length"
          :note="group.state === 'retired' ? copy.weekends.retiredNote : undefined"
          :data-testid="`weekends.group.${group.state}`"
        >
          <ContentRow
            v-for="w in group.weekends"
            :key="w.id"
            :to="`/orga/wochenenden/${w.id}`"
            :label="`${w.title}, ${sub(w)}, ${copy.weekends.attendeesCount(w.attendees)}`"
            name
            :tone="w.state === 'upcoming' ? 'ink' : 'muted'"
            data-testid="weekends.row"
            :data-weekend-id="w.id"
            :data-state="w.state"
          >
            <template #lead>
              <span :class="w.state === 'upcoming' ? 'text-ink-muted' : 'text-ink-faint'">
                <ContentIcon :name="w.state === 'retired' ? 'calendarOff' : 'calendar'" />
              </span>
            </template>
            {{ w.title }}
            <template #sub>{{ sub(w) }}</template>
            <template #trail>
              <span class="text-body text-ink-faint tabular-nums" data-testid="weekends.rowCount" aria-hidden="true">{{ w.attendees }}</span>
            </template>
          </ContentRow>
          <ContentRow
            v-if="group.state === 'upcoming'"
            to="/orga/wochenenden/neu"
            tone="accent"
            :chevron="false"
            data-testid="weekends.add"
          >
            <template #lead><span class="text-accent"><ContentIcon name="plus" /></span></template>
            {{ copy.weekends.add }}
          </ContentRow>
        </ContentGroup>
      </template>
    </div>
  </div>
</template>
