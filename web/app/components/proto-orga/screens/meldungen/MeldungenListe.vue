<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import OHeader from '../../kit/OHeader.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { OPEN_REPORTS, RESOLVED_REPORTS, fmtWhen, memberById } from '../../-data'
import { OPEN_BY_MEMBER, reporterName, reporterShort, resolution, shortWhen } from './-local'
import { useVariant } from '../../-variant'

/** The queue: what is open, what is done. The section's first screen. */
defineProps<{ scroll?: number }>()

const v = useVariant()

/** The one sentence the Orga area repeats: a report never opens a chat. */
const PRIVACY_SHORT = 'Den Chat dahinter kann niemand lesen, auch die Orga nicht.'
const DUPLICATE = 'Zwei der offenen Meldungen betreffen Bianca Lorenz.'
</script>

<template>
  <OScreen :scroll="scroll">
    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <OHeader title="Meldungen" section="meldungen" />

      <div class="flex flex-col gap-lg">
        <section class="flex flex-col gap-sm">
          <div class="flex items-center gap-sm">
            <p class="min-w-0 flex-1 text-caption font-semibold text-ink-muted">Offen</p>
            <span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ OPEN_REPORTS.length }}</span>
          </div>

          <AppTile v-for="group in OPEN_BY_MEMBER" :key="group.member.id" flush class="flex flex-col">
            <div class="flex items-center gap-md px-card pt-card pb-sm">
              <OAvatar :member="group.member" size="lg" />
              <div class="min-w-0 flex-1">
                <p class="truncate font-serif text-heading font-medium text-ink italic">{{ group.member.name }}</p>
                <p class="mt-xs flex items-center gap-xs">
                  <span
                    v-if="group.reports.length > 1"
                    class="shrink-0 rounded-pill bg-accent-soft px-sm py-[2px] text-caption font-medium text-on-accent-soft"
                  >{{ group.reports.length }} Meldungen</span>
                  <span class="truncate text-caption text-ink-muted">{{ group.member.city }}</span>
                </p>
              </div>
              <span class="shrink-0 text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
            </div>

            <div class="flex flex-col divide-y divide-surface-low border-t-(length:--stroke-hairline) border-outline/50">
              <div v-for="report in group.reports" :key="report.id" class="flex flex-col gap-[2px] px-card py-sm">
                <div class="flex items-baseline gap-sm">
                  <p class="min-w-0 flex-1 truncate text-label text-ink">{{ report.reason }}</p>
                  <span class="shrink-0 text-caption text-ink-faint">{{ fmtWhen(report.at) }}</span>
                </div>
                <p class="truncate text-caption text-ink-muted">von {{ reporterName(report) }}</p>
              </div>
            </div>
          </AppTile>

          <p class="px-xs text-caption text-ink-faint">{{ PRIVACY_SHORT }}</p>
        </section>

        <OGroup label="Erledigt" :count="RESOLVED_REPORTS.length">
          <ORow v-for="report in RESOLVED_REPORTS" :key="report.id" :sub="resolution(report)">
            <template #lead><OAvatar :member="memberById(report.reportedId)" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ memberById(report.reportedId).name }}</p>
          </ORow>
        </OGroup>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <OHeader title="Meldungen" section="meldungen" />

      <div class="flex flex-col gap-lg">
        <div class="flex gap-sm">
          <AppChip selected>Alle</AppChip>
          <AppChip>Offen · {{ OPEN_REPORTS.length }}</AppChip>
          <AppChip>Erledigt · {{ RESOLVED_REPORTS.length }}</AppChip>
        </div>

        <OGroup label="Offen" :count="OPEN_REPORTS.length" :note="DUPLICATE">
          <ORow v-for="report in OPEN_REPORTS" :key="report.id">
            <template #lead><OAvatar :member="memberById(report.reportedId)" /></template>
            <div class="flex items-baseline gap-sm">
              <p class="min-w-0 flex-1 truncate font-serif text-body font-semibold text-ink italic">
                {{ memberById(report.reportedId).name }}
              </p>
              <span class="shrink-0 text-caption text-ink-faint">{{ shortWhen(report.at) }}</span>
            </div>
            <template #sub>{{ report.reason }} · {{ reporterShort(report) }}</template>
          </ORow>
        </OGroup>

        <OGroup label="Erledigt" :count="RESOLVED_REPORTS.length" :note="PRIVACY_SHORT">
          <ORow v-for="report in RESOLVED_REPORTS" :key="report.id" muted :sub="resolution(report)">
            <template #lead><OAvatar :member="memberById(report.reportedId)" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ memberById(report.reportedId).name }}</p>
          </ORow>
        </OGroup>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <OHeader title="Meldungen" section="meldungen" />

      <div class="flex flex-col gap-lg">
        <OGroup label="Offen" :count="OPEN_REPORTS.length" :note="DUPLICATE">
          <ORow v-for="report in OPEN_REPORTS" :key="report.id">
            <template #lead><OAvatar :member="memberById(report.reportedId)" /></template>
            <div class="flex items-baseline gap-sm">
              <p class="min-w-0 flex-1 truncate font-serif text-body font-semibold text-ink italic">
                {{ memberById(report.reportedId).name }}
              </p>
              <span class="shrink-0 text-caption text-ink-faint">{{ shortWhen(report.at) }}</span>
            </div>
            <template #sub>{{ report.reason }} · {{ reporterShort(report) }}</template>
          </ORow>
        </OGroup>

        <OGroup label="Erledigt" :count="RESOLVED_REPORTS.length" :note="PRIVACY_SHORT">
          <ORow v-for="report in RESOLVED_REPORTS" :key="report.id" :sub="resolution(report)">
            <template #lead><OAvatar :member="memberById(report.reportedId)" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ memberById(report.reportedId).name }}</p>
          </ORow>
        </OGroup>

        <OGroup>
          <ORow title="Protokoll" sub="Was Nina und Helena getan haben">
            <template #lead><span class="text-ink-muted"><OIcon name="history" /></span></template>
          </ORow>
        </OGroup>
      </div>
    </template>
  </OScreen>
</template>
