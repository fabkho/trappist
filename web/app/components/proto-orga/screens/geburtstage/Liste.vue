<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OPill from '../../kit/OPill.vue'
import OAvatar from '../../kit/OAvatar.vue'
import BirthdayCalendar from './BirthdayCalendar.vue'
import { PRIVACY_NOTE, monthGrid } from './-local'
import {
  BIRTHDAY_MONTH, BIRTHDAY_MONTH_LATER, BIRTHDAY_MONTH_PAST, BIRTHDAY_TODAY, BIRTHDAY_WEEK, NO_BIRTHDAY,
  birthdayIn, firstName, weekdayOf,
} from '../../-data'
import { useVariant } from '../../-variant'

/**
 * Geburtstage: who has one today, this week, later in May, who had one already,
 * and the month as a grid. A pushed screen in all three variants — in B it is
 * reached from the Übersicht, so it keeps the back chevron there too.
 */
defineProps<{ scroll?: number }>()

const v = useVariant()

const today = BIRTHDAY_TODAY[0]!
const week = BIRTHDAY_WEEK
const later = BIRTHDAY_MONTH_LATER
const past = BIRTHDAY_MONTH_PAST
const cells = monthGrid(2026, 5, BIRTHDAY_MONTH)

const dayOf = (m: typeof today) => `${weekdayOf(m)!.slice(0, 2)}, ${m.birthday!.d}. Mai`
const inDays = (m: typeof today) => (birthdayIn(m) === 1 ? 'morgen' : `in ${birthdayIn(m)} Tagen`)
const agoDays = (m: typeof today) => `vor ${-birthdayIn(m)} Tagen`
const missing = `${NO_BIRTHDAY.length} Mitglieder haben keinen Geburtstag angegeben.`
</script>

<template>
  <OScreen :scroll="scroll">
    <ONav title="Geburtstage" back />

    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <div class="flex flex-col gap-lg">
        <section class="flex flex-col gap-sm">
          <div class="flex items-center gap-sm">
            <p class="min-w-0 flex-1 text-caption font-semibold text-ink-muted">Heute</p>
            <span class="text-caption text-ink-faint">Donnerstag, 14. Mai</span>
          </div>
          <AppTile tone="accent" class="flex flex-col gap-md">
            <div class="flex items-center gap-md">
              <OAvatar :member="today" size="lg" ring="surface" />
              <div class="min-w-0 flex-1">
                <p class="truncate font-serif text-title font-medium italic">{{ today.name }}</p>
                <p class="text-label text-on-accent-soft/80">wird {{ today.age + 1 }} · {{ today.city }}</p>
              </div>
              <span class="shrink-0 self-start text-accent"><OIcon name="cake" /></span>
            </div>
            <AppButton>Gratulieren</AppButton>
          </AppTile>
        </section>

        <OGroup label="Diese Woche" :count="week.length">
          <ORow v-for="m in week" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #sub>{{ inDays(m) }}</template>
            <template #trail><span class="shrink-0 text-caption text-ink-muted tabular-nums">{{ dayOf(m) }}</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Später im Mai" :count="later.length">
          <ORow v-for="m in later" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail><span class="shrink-0 text-caption text-ink-muted tabular-nums">{{ dayOf(m) }}</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Schon gewesen">
          <ORow v-for="m in past" :key="m.id" :chevron="false" muted>
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail><span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ agoDays(m) }}</span></template>
          </ORow>
        </OGroup>

        <section class="flex flex-col gap-sm">
          <AppTile><BirthdayCalendar label="Mai 2026" :cells="cells" /></AppTile>
          <p class="text-caption text-ink-faint">{{ missing }}</p>
          <p class="-mt-xs text-caption text-ink-faint">{{ PRIVACY_NOTE }}</p>
        </section>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <div class="flex flex-col gap-lg">
        <div class="grid grid-cols-3 border-y-(length:--stroke-hairline) border-outline/60 py-md">
          <div
            v-for="(stat, i) in [
              { n: 1, l: 'heute' },
              { n: week.length, l: 'diese Woche' },
              { n: BIRTHDAY_MONTH.length, l: 'im Mai' },
            ]"
            :key="stat.l"
            class="flex flex-col gap-xs px-sm"
            :class="i ? 'border-l-(length:--stroke-hairline) border-outline/60' : 'pl-0'"
          >
            <p class="font-serif text-title leading-none font-medium text-ink tabular-nums">{{ stat.n }}</p>
            <p class="text-caption leading-tight text-ink-muted">{{ stat.l }}</p>
          </div>
        </div>

        <OGroup label="Heute">
          <ORow :chevron="false">
            <template #lead><OAvatar :member="today" size="lg" /></template>
            <p class="truncate font-serif text-heading font-medium text-ink italic">{{ today.name }}</p>
            <template #sub>wird {{ today.age + 1 }} · {{ today.city }}</template>
            <template #trail><OPill tone="primary" icon="chat">Gratulieren</OPill></template>
          </ORow>
        </OGroup>

        <OGroup label="Diese Woche" :count="week.length">
          <ORow v-for="m in week" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail>
              <span class="shrink-0 text-caption text-ink-muted tabular-nums">{{ dayOf(m) }}</span>
            </template>
          </ORow>
        </OGroup>

        <OGroup label="Später im Mai" :count="later.length">
          <ORow v-for="m in later" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail>
              <span class="shrink-0 text-caption text-ink-muted tabular-nums">{{ dayOf(m) }}</span>
            </template>
          </ORow>
        </OGroup>

        <OGroup label="Schon gewesen">
          <ORow v-for="m in past" :key="m.id" :chevron="false" muted>
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail><span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ dayOf(m) }}</span></template>
          </ORow>
        </OGroup>

        <div class="border-t-(length:--stroke-hairline) border-outline/60 pt-md">
          <BirthdayCalendar label="Mai 2026" :cells="cells" :faces="false" />
          <p class="pt-md text-caption text-ink-faint">{{ missing }}</p>
          <p class="text-caption text-ink-faint">{{ PRIVACY_NOTE }}</p>
        </div>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <div class="flex flex-col gap-lg">
        <OGroup label="Heute">
          <ORow :chevron="false">
            <template #lead><OAvatar :member="today" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ today.name }}</p>
            <template #sub>Geburtstag, wird {{ today.age + 1 }}</template>
            <template #trail><OPill tone="tertiary">Gratulieren</OPill></template>
          </ORow>
        </OGroup>

        <OGroup label="Diese Woche" :count="week.length">
          <ORow v-for="m in week" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail><span class="shrink-0 text-body text-ink-faint tabular-nums">{{ dayOf(m) }}</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Später im Mai" :count="later.length">
          <ORow v-for="m in later" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail><span class="shrink-0 text-body text-ink-faint tabular-nums">{{ dayOf(m) }}</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Schon gewesen">
          <ORow v-for="m in past" :key="m.id" :chevron="false" muted>
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #trail><span class="shrink-0 text-body text-ink-faint tabular-nums">{{ dayOf(m) }}</span></template>
          </ORow>
        </OGroup>

        <section class="flex flex-col gap-sm">
          <p class="px-xs text-caption font-semibold text-ink-muted">Monat</p>
          <AppCard><BirthdayCalendar label="Mai 2026" :cells="cells" /></AppCard>
        </section>

        <OGroup label="Angaben" :note="PRIVACY_NOTE">
          <ORow title="Ohne Geburtstag" :sub="NO_BIRTHDAY.map((m) => firstName(m.name)).join(', ')">
            <template #lead><span class="text-ink-muted"><OIcon name="cake" /></span></template>
            <template #trail><span class="text-body text-ink-faint tabular-nums">{{ NO_BIRTHDAY.length }}</span></template>
          </ORow>
        </OGroup>
      </div>
    </template>
  </OScreen>
</template>
