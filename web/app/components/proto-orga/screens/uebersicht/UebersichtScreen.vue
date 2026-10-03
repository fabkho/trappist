<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import OHeader from '../../kit/OHeader.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OPill from '../../kit/OPill.vue'
import OAvatar from '../../kit/OAvatar.vue'
import OUsage from '../../kit/OUsage.vue'
import {
  ACTIVE, ACTIVE_CODES, BIRTHDAY_MONTH, BIRTHDAY_TODAY, BIRTHDAY_WEEK, CODES, INCOMPLETE, LOG, NEW_THIS_WEEK, NEXT_WEEKEND, OPEN_REPORTS, ORGA,
  WEEKENDS, attendees, daysUntil, firstName, fmtRange, fmtWhen, memberById, weekdayOf,
} from '../../-data'
import { useVariant } from '../../-variant'

/** Übersicht, the root of the Orga tab: the counts, today's birthdays, the next weekend, the ways in. */
const props = withDefaults(defineProps<{ scroll?: number }>(), { scroll: 0 })
const v = useVariant()

const today = BIRTHDAY_TODAY[0]!
const nextAttendees = attendees(NEXT_WEEKEND.id)
const lastReport = OPEN_REPORTS[0]!
const reported = OPEN_REPORTS.map((r) => memberById(r.reportedId))
const nextIn = daysUntil(NEXT_WEEKEND.starts)
const shortDay = (m: (typeof BIRTHDAY_WEEK)[number]) => `${weekdayOf(m)!.slice(0, 2)}, ${m.birthday!.d}.`
const sub = 'Donnerstag, 14. Mai'
</script>

<template>
  <OScreen :scroll="props.scroll">
    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <OHeader title="Übersicht" section="uebersicht" :sub="sub" />

      <div class="flex flex-col gap-sm">
        <div class="grid grid-cols-2 gap-sm">
          <AppTile flush class="relative flex min-h-[120px] flex-col justify-between px-md py-sm">
            <span class="absolute top-sm right-sm text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
            <p class="font-serif text-display leading-none font-medium text-ink tabular-nums">{{ ACTIVE.length }}</p>
            <div>
              <p class="text-caption text-ink">Mitglieder</p>
              <p class="flex items-center gap-xs text-caption text-ink-muted">
                <span class="flex">
                  <OAvatar v-for="(m, i) in NEW_THIS_WEEK.slice(0, 3)" :key="m.id" :member="m" size="xs" ring="surface" :class="i ? '-ml-xs' : ''" />
                </span>
                {{ NEW_THIS_WEEK.length }} neu
              </p>
            </div>
          </AppTile>

          <AppTile tone="accent" flush class="relative flex min-h-[120px] flex-col justify-between px-md py-sm">
            <span class="absolute top-sm right-sm text-accent"><OIcon name="chevronRight" size="sm" /></span>
            <p class="font-serif text-display leading-none font-medium tabular-nums">{{ OPEN_REPORTS.length }}</p>
            <div>
              <p class="text-caption">offene Meldungen</p>
              <p class="truncate text-caption text-on-accent-soft/80">neueste {{ fmtWhen(lastReport.at) }}</p>
            </div>
          </AppTile>
        </div>

        <!-- Geburtstag -->
        <AppTile class="flex flex-col gap-md">
          <div class="flex items-center gap-sm">
            <span class="text-accent"><OIcon name="cake" size="sm" /></span>
            <p class="min-w-0 flex-1 text-caption font-semibold text-ink-muted">Geburtstag heute</p>
            <span class="text-caption text-ink-faint">14. Mai</span>
          </div>
          <div class="flex items-center gap-md">
            <OAvatar :member="today" size="lg" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-serif text-heading font-medium text-ink italic">{{ today.name }}</p>
              <p class="text-caption text-ink-muted">wird {{ today.age + 1 }} · {{ today.city }}</p>
            </div>
          </div>
          <AppButton>Gratulieren</AppButton>
          <div class="-mx-card -mb-card flex items-center gap-sm rounded-b-xl bg-surface-low px-card py-sm">
            <p class="flex-1 text-caption text-ink-muted">Diese Woche</p>
            <span v-for="m in BIRTHDAY_WEEK" :key="m.id" class="flex items-center gap-xs">
              <OAvatar :member="m" size="xs" />
              <span class="text-caption text-ink tabular-nums">{{ shortDay(m) }}</span>
            </span>
          </div>
        </AppTile>

        <!-- Nächstes Wochenende -->
        <AppTile class="flex flex-col gap-sm">
          <div class="flex items-center gap-sm">
            <p class="min-w-0 flex-1 text-caption font-semibold text-ink-muted">Nächstes Wochenende</p>
            <span class="text-caption text-ink-faint tabular-nums">in {{ nextIn }} Tagen</span>
          </div>
          <div>
            <p class="font-serif text-heading font-medium text-ink italic">{{ NEXT_WEEKEND.title }}</p>
            <p class="text-caption text-ink-muted">{{ fmtRange(NEXT_WEEKEND) }} · Schwarzwald</p>
          </div>
          <div class="flex items-center gap-sm">
            <span class="flex">
              <OAvatar v-for="(m, i) in nextAttendees.slice(0, 5)" :key="m.id" :member="m" size="sm" ring="surface" :class="i ? '-ml-sm' : ''" />
            </span>
            <span class="text-caption text-ink-muted">{{ nextAttendees.length }} dabei</span>
          </div>
        </AppTile>

        <div class="grid grid-cols-2 gap-sm">
          <AppTile flush class="flex min-h-[112px] flex-col justify-between px-md py-sm">
            <div class="flex items-start justify-between">
              <p class="font-serif text-title leading-none font-medium text-ink tabular-nums">{{ ACTIVE_CODES.length }}</p>
              <span class="text-ink-muted"><OIcon name="ticket" size="sm" /></span>
            </div>
            <div class="flex flex-col gap-xs">
              <p class="text-caption text-ink">aktive Codes</p>
              <p class="-mt-xs text-caption text-ink-muted">zuletzt gestern genutzt</p>
              <OUsage :uses="CODES[0]!.uses + CODES[1]!.uses" :max="CODES[0]!.maxUses + CODES[1]!.maxUses" />
            </div>
          </AppTile>
          <AppTile flush class="flex min-h-[112px] flex-col justify-between px-md py-sm">
            <div class="flex items-start justify-between">
              <p class="font-serif text-title leading-none font-medium text-ink tabular-nums">{{ INCOMPLETE.length }}</p>
              <span class="text-ink-muted"><OIcon name="pencil" size="sm" /></span>
            </div>
            <div>
              <p class="text-caption text-ink">Profile unvollständig</p>
              <p class="text-caption text-ink-muted">Ida, Julia, Nora</p>
            </div>
          </AppTile>
        </div>

        <div class="grid grid-cols-3 gap-sm">
          <AppTile tone="quiet" flush class="flex flex-col gap-xs px-md py-sm">
            <span class="text-ink-muted"><OIcon name="calendar" size="sm" /></span>
            <p class="text-caption text-ink">Wochenenden</p>
          </AppTile>
          <AppTile tone="quiet" flush class="flex flex-col gap-xs px-md py-sm">
            <span class="text-ink-muted"><OIcon name="star" size="sm" /></span>
            <p class="text-caption text-ink">Orga · {{ ORGA.length }}</p>
          </AppTile>
          <AppTile tone="quiet" flush class="flex flex-col gap-xs px-md py-sm">
            <span class="text-ink-muted"><OIcon name="history" size="sm" /></span>
            <p class="text-caption text-ink">Protokoll</p>
          </AppTile>
        </div>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <OHeader title="Übersicht" section="uebersicht" />

      <div class="flex flex-col gap-lg">
        <!-- Zahlen -->
        <div class="grid grid-cols-4 border-y-(length:--stroke-hairline) border-outline/60 py-md">
          <div v-for="(stat, i) in [
            { n: ACTIVE.length, l: 'Mitglieder' },
            { n: NEW_THIS_WEEK.length, l: 'neu diese Woche' },
            { n: INCOMPLETE.length, l: 'unvoll­ständig' },
            { n: ACTIVE_CODES.length, l: 'aktive Codes' },
          ]" :key="stat.l" class="flex flex-col gap-xs px-sm" :class="i ? 'border-l-(length:--stroke-hairline) border-outline/60' : 'pl-0'">
            <p class="font-serif text-title leading-none font-medium text-ink tabular-nums">{{ stat.n }}</p>
            <p class="text-caption leading-tight text-ink-muted">{{ stat.l }}</p>
          </div>
        </div>

        <OGroup label="Heute">
          <ORow name :chevron="false">
            <template #lead><OAvatar :member="today" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ today.name }}</p>
            <template #sub>wird heute {{ today.age + 1 }}</template>
            <template #trail><OPill tone="secondary" icon="chat">Gratulieren</OPill></template>
          </ORow>
          <ORow :title="`${OPEN_REPORTS.length} Meldungen offen`">
            <template #lead>
              <span class="flex size-(--size-avatar-md) items-center justify-center rounded-pill bg-accent-soft text-accent"><OIcon name="flag" size="sm" /></span>
            </template>
            <template #sub>über {{ reported.map((m) => firstName(m.name)).filter((n, i, a) => a.indexOf(n) === i).join(' und ') }}</template>
          </ORow>
          <ORow :title="`${NEW_THIS_WEEK.length} neue Mitglieder`">
            <template #lead>
              <span class="flex">
                <OAvatar v-for="(m, i) in NEW_THIS_WEEK.slice(0, 2)" :key="m.id" :member="m" size="sm" ring="surface" :class="i ? '-ml-sm' : ''" />
              </span>
            </template>
            <template #sub>{{ NEW_THIS_WEEK.map((m) => firstName(m.name)).join(', ') }}</template>
          </ORow>
        </OGroup>

        <OGroup label="Geburtstage diese Woche" :count="BIRTHDAY_WEEK.length">
          <ORow v-for="m in BIRTHDAY_WEEK" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail><span class="text-caption text-ink-muted tabular-nums">{{ weekdayOf(m) }}, {{ m.birthday!.d }}. Mai</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Nächstes Wochenende">
          <ORow>
            <template #lead>
              <span class="flex size-(--size-avatar-md) flex-col items-center justify-center rounded-md bg-surface-low leading-none">
                <span class="text-overline font-semibold text-accent uppercase">Juni</span>
                <span class="font-serif text-body font-medium text-ink">14</span>
              </span>
            </template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ NEXT_WEEKEND.title }}</p>
            <template #sub>{{ fmtRange(NEXT_WEEKEND) }} · {{ nextAttendees.length }} dabei</template>
          </ORow>
        </OGroup>

        <div class="flex flex-col items-start gap-sm">
          <div class="flex gap-sm">
            <OPill icon="plus">Neuer Code</OPill>
            <OPill icon="qr">QR für Juni</OPill>
          </div>
          <OPill tone="tertiary" icon="history">Protokoll ansehen</OPill>
        </div>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <OHeader title="Übersicht" section="uebersicht" :sub="`${ACTIVE.length} Mitglieder · ${WEEKENDS.length} Wochenenden`" />

      <div class="flex flex-col gap-lg">
        <OGroup label="Heute">
          <ORow :chevron="false">
            <template #lead><OAvatar :member="today" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ today.name }}</p>
            <template #sub>Geburtstag, wird {{ today.age + 1 }}</template>
            <template #trail><OPill tone="tertiary">Gratulieren</OPill></template>
          </ORow>
          <ORow title="Geburtstage" :sub="`${BIRTHDAY_WEEK.length} diese Woche, ${BIRTHDAY_MONTH.length} im Mai`">
            <template #lead><span class="text-ink-muted"><OIcon name="cake" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Kreis">
          <ORow title="Mitglieder">
            <template #lead><span class="text-ink-muted"><OIcon name="people" /></span></template>
            <template #trail><span class="text-body text-ink-faint tabular-nums">{{ ACTIVE.length }}</span></template>
          </ORow>
          <ORow title="Neu diese Woche">
            <template #lead><span class="text-ink-muted"><OIcon name="userPlus" /></span></template>
            <template #trail><span class="text-body text-ink-faint tabular-nums">{{ NEW_THIS_WEEK.length }}</span></template>
          </ORow>
          <ORow title="Profil unvollständig">
            <template #lead><span class="text-ink-muted"><OIcon name="pencil" /></span></template>
            <template #trail><span class="text-body text-ink-faint tabular-nums">{{ INCOMPLETE.length }}</span></template>
          </ORow>
          <ORow title="Orga">
            <template #lead><span class="text-ink-muted"><OIcon name="star" /></span></template>
            <template #trail><span class="text-body text-ink-faint tabular-nums">{{ ORGA.length }}</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Wochenenden">
          <ORow :title="NEXT_WEEKEND.title" :sub="`${fmtRange(NEXT_WEEKEND)} · ${nextAttendees.length} dabei`">
            <template #lead><span class="text-ink-muted"><OIcon name="calendar" /></span></template>
          </ORow>
          <ORow title="Alle Wochenenden">
            <template #lead><span class="text-ink-muted"><OIcon name="book" /></span></template>
            <template #trail><span class="text-body text-ink-faint tabular-nums">{{ WEEKENDS.length }}</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Einladungen">
          <ORow title="Codes">
            <template #lead><span class="text-ink-muted"><OIcon name="ticket" /></span></template>
            <template #trail><span class="text-body text-ink-faint tabular-nums">{{ ACTIVE_CODES.length }} aktiv</span></template>
          </ORow>
          <ORow title="Neuer Code" accent :chevron="false">
            <template #lead><span class="text-accent"><OIcon name="plus" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Sicherheit">
          <ORow title="Meldungen">
            <template #lead><span class="text-ink-muted"><OIcon name="flag" /></span></template>
            <template #trail>
              <span class="flex h-lg min-w-lg items-center justify-center rounded-pill bg-accent px-xs text-overline font-semibold text-on-accent tabular-nums">{{ OPEN_REPORTS.length }}</span>
            </template>
          </ORow>
          <ORow title="Protokoll" :sub="`Zuletzt: ${LOG[0]!.who}, ${fmtWhen(LOG[0]!.at)}`">
            <template #lead><span class="text-ink-muted"><OIcon name="history" /></span></template>
          </ORow>
        </OGroup>
      </div>
    </template>
  </OScreen>
</template>
