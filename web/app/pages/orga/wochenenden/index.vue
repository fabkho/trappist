<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import type { AdminWeekend, WeekendState } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import { dateRange } from '~/components/orga/dates'
import { weekendLabel } from '~/copy/volumes'

// Wochenenden (SPEC.md §4.6, #24; layout C, docs/design-sketches/orga): kommend
// (soonest first), vergangen (newest first) and beendet, as the database sorts
// them, one row group each: a calendar, the title, dates · place in mono under
// it and, at the right, how many members have it in their profile in mono. A row
// opens the weekend (edit, attendees, beenden); "Neues Wochenende" sits at the
// foot of the coming ones, in ink. A weekend is its Volume („Volume 3“) or has a title of its own
// („Weekend London“, owner's round r10).
definePageMeta({ layout: 'tabs' })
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
    <OrgaScreen :title="copy.weekends.title" back-to="/orga" :back-label="copy.back">
      <OrgaState
        v-if="store.weekendsStatus !== 'ready'"
        :status="store.weekendsStatus"
        :error="store.weekendsError ?? copy.loadFailed"
        testid="weekends"
        @retry="store.loadWeekends()"
      />

      <template v-else>
        <template v-for="group in groups" :key="group.state">
          <OrgaGroup
            v-if="group.state === 'upcoming' || group.weekends.length"
            :label="copy.weekends.groups[group.state]"
            :count="group.weekends.length"
            :note="group.state === 'retired' ? copy.weekends.retiredNote : undefined"
            :data-testid="`weekends.group.${group.state}`"
          >
            <OrgaRow
              v-for="w in group.weekends"
              :key="w.id"
              :to="`/orga/wochenenden/${w.id}`"
              :label="`${weekendLabel(w)}, ${sub(w)}, ${copy.weekends.attendeesCount(w.attendees)}`"
              :tone="w.state === 'upcoming' ? 'ink' : 'muted'"
              data-testid="weekends.row"
              :data-weekend-id="w.id"
              :data-state="w.state"
            >
              <template #lead>
                <UiIcon v-if="w.state === 'retired'" name="calendarOff" :size="18" />
                <UiIcon v-else name="calendar" :size="18" />
              </template>
              <span class="block truncate text-body" :class="w.state === 'upcoming' ? 'text-ink' : 'text-ink-muted'">{{ weekendLabel(w) }}</span>
              <template #sub>{{ sub(w) }}</template>
              <template #trail>
                <span class="shrink-0 figures text-meta text-ink-faint" data-testid="weekends.rowCount" aria-hidden="true">{{ w.attendees }}</span>
              </template>
            </OrgaRow>
            <OrgaRow v-if="group.state === 'upcoming'" to="/orga/wochenenden/neu" :chevron="false" data-testid="weekends.add">
              <template #lead><span class="text-ink"><UiIcon name="plus" :size="18" /></span></template>
              <span class="block truncate text-body text-ink">{{ copy.weekends.add }}</span>
            </OrgaRow>
          </OrgaGroup>
        </template>
      </template>
    </OrgaScreen>
  </div>
</template>
