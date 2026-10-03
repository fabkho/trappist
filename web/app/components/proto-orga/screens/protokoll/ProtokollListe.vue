<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { LOG, MONTHS, fmtWhen, memberById, type LogEntry } from '../../-data'
import { useVariant } from '../../-variant'

/** What the Orga did, newest first, by month. Nothing a member wrote is in here. */
defineProps<{ scroll?: number }>()

const v = useVariant()

/** The log names the organiser by her first name; these are her rows in MEMBERS. */
const faces: Record<string, string> = { Nina: 'm00', Helena: 'm10' }
const who = (entry: LogEntry) => memberById(faces[entry.who] ?? 'm00')

/** The log's kinds in the prototype's icon set. */
const ICONS = { ban: 'ban', ticket: 'ticket', crown: 'star', calendar: 'calendar', flag: 'flag', check: 'checkCircle' } as const
const icon = (entry: LogEntry) => ICONS[entry.icon]

const months = computed(() => {
  const groups: { label: string; entries: LogEntry[] }[] = []
  for (const entry of LOG) {
    const label = MONTHS[new Date(entry.at).getMonth()]!
    const last = groups.at(-1)
    if (last?.label === label) last.entries.push(entry)
    else groups.push({ label, entries: [entry] })
  }
  return groups
})

const CAPTION = 'Hier steht, was Nina und Helena tun. Was Mitglieder einander schreiben, steht nie darin.'
</script>

<template>
  <OScreen :scroll="scroll">
    <ONav title="Protokoll" back />

    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <div class="flex flex-col gap-lg">
        <AppTile tone="quiet" class="flex gap-sm">
          <span class="mt-[1px] shrink-0 text-ink-muted"><OIcon name="history" size="sm" /></span>
          <p class="min-w-0 flex-1 text-caption text-ink-muted">{{ CAPTION }}</p>
        </AppTile>

        <OGroup v-for="month in months" :key="month.label" :label="month.label">
          <ORow v-for="entry in month.entries" :key="entry.at" :chevron="false">
            <template #lead><OAvatar :member="who(entry)" /></template>
            <p class="text-body text-ink">
              <span class="font-serif font-semibold italic">{{ entry.who }}</span> {{ entry.what }}
            </p>
            <template #sub>{{ fmtWhen(entry.at) }}</template>
            <template #trail><span class="shrink-0 text-ink-faint"><OIcon :name="icon(entry)" size="sm" /></span></template>
          </ORow>
        </OGroup>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <div class="flex flex-col gap-lg">
        <p class="text-caption text-ink-muted">{{ CAPTION }}</p>

        <OGroup v-for="month in months" :key="month.label" :label="month.label">
          <ORow v-for="entry in month.entries" :key="entry.at" :chevron="false">
            <template #lead><OAvatar :member="who(entry)" size="sm" /></template>
            <p class="text-label text-ink">
              <span class="font-serif font-semibold italic">{{ entry.who }}</span> {{ entry.what }}
            </p>
            <template #sub>{{ fmtWhen(entry.at) }}</template>
            <template #trail><span class="shrink-0 text-ink-faint"><OIcon :name="icon(entry)" size="sm" /></span></template>
          </ORow>
        </OGroup>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <div class="flex flex-col gap-lg">
        <OGroup v-for="month in months" :key="month.label" :label="month.label">
          <ORow v-for="entry in month.entries" :key="entry.at" :chevron="false">
            <template #lead><span class="text-ink-muted"><OIcon :name="icon(entry)" /></span></template>
            <p class="text-body text-ink">
              <span class="font-serif font-semibold italic">{{ entry.who }}</span> {{ entry.what }}
            </p>
            <template #sub>{{ fmtWhen(entry.at) }}</template>
          </ORow>
        </OGroup>

        <p class="px-xs text-caption text-ink-faint">{{ CAPTION }}</p>
      </div>
    </template>
  </OScreen>
</template>
