<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import OHeader from '../../kit/OHeader.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { ACTIVE, BANNED, INCOMPLETE, MEMBERS, NEW_THIS_WEEK, ORGA, relJoined, type Member } from '../../-data'
import { useVariant } from '../../-variant'

/** Mitglieder: search, the four filters, the list. `filter` and `query` freeze one state of it. */
const props = withDefaults(
  defineProps<{ filter?: 'alle' | 'unvollstaendig' | 'orga' | 'gesperrt'; query?: string }>(),
  { filter: 'alle', query: '' },
)

const v = useVariant()

const filters = [
  { key: 'alle', label: 'Alle', count: ACTIVE.length },
  { key: 'unvollstaendig', label: 'Unvollständig', short: 'Unfertig', count: INCOMPLETE.length },
  { key: 'orga', label: 'Orga', count: ORGA.length },
  { key: 'gesperrt', label: 'Gesperrt', count: BANNED.length },
] as const

const byName = (a: Member, b: Member) => a.name.localeCompare(b.name, 'de')

const list = computed(() => {
  let all = props.filter === 'alle' ? ACTIVE
    : props.filter === 'unvollstaendig' ? INCOMPLETE
    : props.filter === 'orga' ? ORGA
    : BANNED
  if (props.query) {
    const q = props.query.toLowerCase()
    all = MEMBERS.filter((m) => m.name.toLowerCase().includes(q) || m.city.toLowerCase().includes(q))
  }
  return [...all].sort(byName)
})

/** B: grouped by initial, like Contacts. */
const letters = computed(() => {
  const out: { letter: string; members: Member[] }[] = []
  for (const m of list.value) {
    const letter = m.name[0]!.toUpperCase()
    const last = out[out.length - 1]
    if (last?.letter === letter) last.members.push(m)
    else out.push({ letter, members: [m] })
  }
  return out
})

const isNew = (m: Member) => NEW_THIS_WEEK.includes(m)
const sub = (m: Member) => {
  if (m.status === 'banned') return `Gesperrt seit ${new Date(m.banned!.at).getDate()}. April`
  if (m.status === 'incomplete') return `Fehlt: ${m.missing}`
  return `${m.age} · ${m.city}`
}
const placeholder = 'Name oder Stadt'
</script>

<template>
  <OScreen>
    <OHeader title="Mitglieder" section="mitglieder" />

    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <div v-if="v === 'A'" class="flex flex-col gap-md">
      <div class="flex h-(--size-field) items-center gap-sm rounded-xl border-(length:--stroke-hairline) border-outline/50 bg-surface-lowest px-md shadow-card">
        <span class="text-ink-faint"><OIcon name="search" size="sm" /></span>
        <span class="flex-1 text-body" :class="query ? 'text-ink' : 'text-ink-faint'">{{ query || placeholder }}</span>
        <span v-if="query" class="text-ink-faint"><OIcon name="close" size="xs" /></span>
      </div>

      <div class="o-scroll -mx-screen flex gap-sm overflow-x-auto px-screen">
        <AppChip v-for="f in filters" :key="f.key" :selected="f.key === filter">
          {{ f.label }}<span class="ml-xs tabular-nums opacity-70">{{ f.count }}</span>
        </AppChip>
      </div>

      <div v-if="filter === 'alle' && !query" class="grid grid-cols-2 gap-sm">
        <AppTile tone="accent" flush class="flex flex-col gap-sm px-md py-sm">
          <span class="flex">
            <OAvatar v-for="(m, i) in NEW_THIS_WEEK" :key="m.id" :member="m" size="sm" ring="surface" :class="i ? '-ml-sm' : ''" />
          </span>
          <p class="text-caption">{{ NEW_THIS_WEEK.length }} neu diese Woche</p>
        </AppTile>
        <AppTile tone="quiet" flush class="flex flex-col justify-between gap-sm px-md py-sm">
          <p class="font-serif text-title leading-none font-medium tabular-nums">{{ INCOMPLETE.length }}</p>
          <p class="text-caption text-ink-muted">Profile noch nicht fertig</p>
        </AppTile>
      </div>

      <OGroup :label="query ? `${list.length} Treffer` : filter === 'alle' ? 'Alle Mitglieder' : filters.find((f) => f.key === filter)!.label" :count="query ? undefined : list.length">
        <ORow v-for="m in list" :key="m.id" :muted="m.status === 'banned'">
          <template #lead><OAvatar :member="m" /></template>
          <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
          <template #sub>{{ sub(m) }}</template>
          <template #trail>
            <span v-if="m.role === 'admin'" class="rounded-pill bg-surface-low px-sm py-xs text-overline font-semibold tracking-overline text-ink-muted uppercase">Orga</span>
            <span v-else-if="isNew(m)" class="rounded-pill bg-accent-soft px-sm py-xs text-overline font-semibold tracking-overline text-on-accent-soft uppercase">Neu</span>
            <span v-else-if="m.status === 'banned'" class="text-ink-faint"><OIcon name="lock" size="xs" /></span>
          </template>
        </ORow>
      </OGroup>
    </div>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <div v-else-if="v === 'B'" class="flex flex-col gap-md">
      <div class="flex h-(--size-touch) items-center gap-sm rounded-pill bg-surface-low px-md">
        <span class="text-ink-faint"><OIcon name="search" size="sm" /></span>
        <span class="flex-1 text-label" :class="query ? 'text-ink' : 'text-ink-faint'">{{ query || `${ACTIVE.length} Mitglieder durchsuchen` }}</span>
      </div>

      <div class="o-scroll -mx-screen flex gap-sm overflow-x-auto px-screen">
        <AppChip v-for="f in filters" :key="f.key" :selected="f.key === filter">
          {{ f.label }}<span class="ml-xs tabular-nums opacity-70">{{ f.count }}</span>
        </AppChip>
      </div>

      <div class="flex flex-col gap-sm">
        <OGroup v-for="g in letters" :key="g.letter" :label="g.letter">
          <ORow v-for="m in g.members" :key="m.id" :muted="m.status === 'banned'" :chevron="false">
            <template #lead><OAvatar :member="m" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #sub>{{ sub(m) }}</template>
            <template #trail>
              <span v-if="m.role === 'admin'" class="text-caption font-semibold text-accent">Orga</span>
              <span v-else-if="isNew(m)" class="text-caption text-ink-muted">neu, {{ relJoined(m.joined) }}</span>
              <span v-else-if="m.status === 'incomplete'" class="text-caption text-ink-faint">unvollständig</span>
              <span v-else-if="m.status === 'banned'" class="flex items-center gap-xs text-caption text-ink-faint"><OIcon name="lock" size="xs" />gesperrt</span>
            </template>
          </ORow>
        </OGroup>
      </div>
    </div>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <div v-else class="flex flex-col gap-lg">
      <div class="flex flex-col gap-sm">
        <div class="flex h-(--size-touch) items-center gap-sm rounded-md bg-surface-container px-sm">
          <span class="text-ink-faint"><OIcon name="search" size="sm" /></span>
          <span class="flex-1 text-body" :class="query ? 'text-ink' : 'text-ink-faint'">{{ query || 'Suchen' }}</span>
        </div>
        <div class="grid grid-cols-4 rounded-md bg-surface-container p-[2px]">
          <span
            v-for="f in filters"
            :key="f.key"
            class="flex h-(--spacing-xl) items-center justify-center rounded-sm text-caption font-medium"
            :class="f.key === filter && !query ? 'bg-surface-lowest text-ink shadow-card' : 'text-ink-muted'"
          >
            {{ 'short' in f ? f.short : f.label }}
          </span>
        </div>
      </div>

      <OGroup :label="query ? 'Treffer' : undefined" :note="filter === 'alle' && !query ? `${ACTIVE.length} Mitglieder · ${BANNED.length} gesperrt, nicht mitgezählt` : undefined">
        <ORow v-for="m in list" :key="m.id" :muted="m.status === 'banned'">
          <template #lead><OAvatar :member="m" size="sm" /></template>
          <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
          <template #sub>{{ sub(m) }}</template>
          <template #trail>
            <span v-if="m.role === 'admin'" class="text-body text-ink-faint">Orga</span>
            <span v-else-if="m.status === 'incomplete'" class="size-sm rounded-pill bg-accent" aria-label="unvollständig" />
          </template>
        </ORow>
      </OGroup>
    </div>
  </OScreen>
</template>
