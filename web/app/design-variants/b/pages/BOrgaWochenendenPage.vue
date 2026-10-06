<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { orga } from '~/copy/orga'
import { orgaContent as copy } from '~/copy/orga-content'
import type { AdminWeekend, WeekendState } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import { dateRange } from '~/components/orga/content/format'
import BHead from '../kit/BHead.vue'
import BLabel from '../kit/BLabel.vue'
import BRow from '../kit/BRow.vue'
import BDateLeaf from '../orga/BDateLeaf.vue'
import BWeekendCard from '../orga/BWeekendCard.vue'

// Wochenenden in language B (layout-sketches/b-3-orga.png, 3rd column): the one that is coming
// as the hero, with the faces of who is going; "Neues Wochenende" as a soft block under it;
// the past and the ended ones as rows with the date as a calendar leaf on the left. The logic
// is pages/orga/wochenenden/index.vue's, unchanged.
useHead({ title: copy.weekends.title })

const store = useOrgaContentStore()
onMounted(() => void store.loadWeekends())

const ORDER: WeekendState[] = ['upcoming', 'past', 'retired']
const groups = computed(() =>
  ORDER.map((state) => ({ state, weekends: store.weekends.filter((w) => w.state === state) })),
)
const upcoming = computed(() => store.weekends.filter((w) => w.state === 'upcoming'))
/** The nearest one is the hero; any further ones stay rows in the same group. */
const hero = computed(() => upcoming.value[0] ?? null)
const sub = (w: AdminWeekend) => `${dateRange(w.startsOn, w.endsOn)} · ${w.location}`

// Who is going, for the hero's faces: the one weekend, through the store that already has it.
watch(hero, (w) => {
  if (w && !store.attendees[w.id]) void store.loadAttendees(w.id)
}, { immediate: true })

const rowsOf = (state: WeekendState, weekends: AdminWeekend[]) =>
  state === 'upcoming' ? weekends.filter((w) => w.id !== hero.value?.id) : weekends
</script>

<template>
  <div data-testid="weekends.screen" :data-status="store.weekendsStatus">
    <BHead
      :title="copy.weekends.title"
      :eyebrow="`${orga.tab} · ${store.weekends.length} ${copy.weekends.title}`"
      back="/orga"
      :back-label="copy.back"
    />

    <div v-if="store.weekendsStatus === 'error'" class="b-wk__state">
      <ErrorBanner data-testid="weekends.error">{{ store.weekendsError ?? copy.loadFailed }}</ErrorBanner>
      <AppButton tone="secondary" data-testid="weekends.retry" @click="store.loadWeekends()">{{ copy.retry }}</AppButton>
    </div>

    <div v-else-if="store.weekendsStatus !== 'ready'" class="b-wk__state" role="status" :aria-label="copy.loading">
      <span class="b-wk__ghost b-wk__ghost--label" />
      <span class="b-wk__ghost" />
      <span class="b-wk__ghost" />
    </div>

    <template v-else>
      <template v-for="group in groups" :key="group.state">
        <template v-if="group.state === 'upcoming' || group.weekends.length">
          <BLabel
            :tight="group.state === 'upcoming'"
            :count="group.weekends.length"
            :data-testid="`weekends.group.${group.state}`"
          >
            {{ copy.weekends.groups[group.state] }}
          </BLabel>

          <BWeekendCard
            v-if="group.state === 'upcoming' && hero"
            :title="hero.title"
            :starts-on="hero.startsOn"
            :ends-on="hero.endsOn"
            :location="hero.location"
            :attendees="hero.attendees"
            :faces="store.attendees[hero.id] ?? null"
            :to="`/orga/wochenenden/${hero.id}`"
            data-testid="weekends.row"
            :data-weekend-id="hero.id"
            data-state="upcoming"
          />
          <p v-else-if="group.state === 'upcoming'" class="b-wk__empty">{{ copy.weekends.empty }}</p>

          <BRow
            v-for="w in rowsOf(group.state, group.weekends)"
            :key="w.id"
            :to="`/orga/wochenenden/${w.id}`"
            :class="{ 'b-wk__row--quiet': w.state !== 'upcoming' }"
            data-testid="weekends.row"
            :data-weekend-id="w.id"
            :data-state="w.state"
          >
            <template #lead><BDateLeaf :iso="w.startsOn" /></template>
            <span class="b-wk__title">{{ w.title }}</span>
            <span class="b-wk__sub">{{ sub(w) }}</span>
            <template #end>
              <span class="b-wk__count" data-testid="weekends.rowCount">{{ w.attendees }}</span>
            </template>
          </BRow>

          <NuxtLink
            v-if="group.state === 'upcoming'"
            to="/orga/wochenenden/neu"
            class="b-wk__add"
            data-testid="weekends.add"
          >
            + {{ copy.weekends.add }}
          </NuxtLink>

          <p v-if="group.state === 'retired' && group.weekends.length" class="b-wk__note">{{ copy.weekends.retiredNote }}</p>
        </template>
      </template>
    </template>
  </div>
</template>

<style scoped>
.b-wk__state {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-sm);
}
.b-wk__ghost {
  height: var(--size-row-min);
  border-radius: var(--radius-lg);
  background: var(--color-surface-high);
}
.b-wk__ghost--label {
  height: var(--spacing-md);
  width: 33%;
  border-radius: var(--radius-sm);
}
.b-wk__title {
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.b-wk__sub {
  overflow: hidden;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-ink-faint);
}
.b-wk__row--quiet .b-wk__title {
  color: var(--color-ink-muted);
}
.b-wk__count {
  flex-shrink: 0;
  font-size: var(--text-body);
  color: var(--color-ink-faint);
  font-variant-numeric: tabular-nums;
}
.b-wk__add {
  display: flex;
  height: var(--size-touch);
  margin-top: var(--spacing-md);
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-pill);
  background: var(--color-surface-low);
  font-size: var(--text-label);
  font-weight: 500;
  color: var(--color-ink);
  text-decoration: none;
}
.b-wk__empty,
.b-wk__note {
  margin: var(--spacing-sm) 0 0;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-faint);
}
</style>
