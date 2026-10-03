<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import OHeader from '../../kit/OHeader.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { RESOLVED_REPORTS, memberById } from '../../-data'
import { resolution } from './-local'
import { useVariant } from '../../-variant'

/** The queue when nothing is open: the empty state, the closed ones still below. */
defineProps<{ scroll?: number }>()

const v = useVariant()

/** The one sentence the Orga area repeats: a report never opens a chat. */
const PRIVACY_SHORT = 'Den Chat dahinter kann niemand lesen, auch die Orga nicht.'
const TITLE = 'Keine offenen Meldungen'
const TEXT = 'Meldet ein Mitglied jemanden, liegt die Meldung hier, bis du dich darum gekümmert hast.'
</script>

<template>
  <OScreen :scroll="scroll" no-reports>
    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <OHeader title="Meldungen" section="meldungen" no-reports />

      <div class="flex flex-col gap-lg">
        <AppTile class="flex flex-col items-center gap-sm px-md py-lg text-center">
          <span class="text-ink-faint"><OIcon name="checkCircle" size="xl" :stroke="1.3" /></span>
          <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ TITLE }}</h2>
          <p class="text-body text-balance text-ink-muted">{{ TEXT }}</p>
        </AppTile>

        <OGroup label="Erledigt" :count="RESOLVED_REPORTS.length" :note="PRIVACY_SHORT">
          <ORow v-for="report in RESOLVED_REPORTS" :key="report.id" :sub="resolution(report)">
            <template #lead><OAvatar :member="memberById(report.reportedId)" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ memberById(report.reportedId).name }}</p>
          </ORow>
        </OGroup>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <OHeader title="Meldungen" section="meldungen" no-reports />

      <div class="flex flex-col gap-lg">
        <div class="flex flex-col items-center gap-sm px-md py-lg text-center">
          <span class="text-ink-faint"><OIcon name="checkCircle" size="xl" :stroke="1.3" /></span>
          <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ TITLE }}</h2>
          <p class="text-body text-balance text-ink-muted">{{ TEXT }}</p>
        </div>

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
      <OHeader title="Meldungen" section="meldungen" no-reports />

      <div class="flex flex-col gap-lg">
        <div class="flex flex-col items-center gap-sm px-md py-lg text-center">
          <span class="text-ink-faint"><OIcon name="checkCircle" size="xl" :stroke="1.3" /></span>
          <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ TITLE }}</h2>
          <p class="text-body text-balance text-ink-muted">{{ TEXT }}</p>
        </div>

        <OGroup label="Erledigt" :count="RESOLVED_REPORTS.length" :note="PRIVACY_SHORT">
          <ORow v-for="report in RESOLVED_REPORTS" :key="report.id" :sub="resolution(report)">
            <template #lead><OAvatar :member="memberById(report.reportedId)" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ memberById(report.reportedId).name }}</p>
          </ORow>
        </OGroup>
      </div>
    </template>
  </OScreen>
</template>
