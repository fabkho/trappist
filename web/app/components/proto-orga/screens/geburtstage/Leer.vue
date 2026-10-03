<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OIcon from '../../kit/OIcon.vue'
import BirthdayCalendar from './BirthdayCalendar.vue'
import { PRIVACY_NOTE, monthGrid } from './-local'
import { ACTIVE } from '../../-data'
import { useVariant } from '../../-variant'

/**
 * The empty state: nobody has put a birthday in her profile yet (the day the
 * field ships), so the month is a month like any other. A 48 line icon, one
 * heading, one sentence — nothing more (docs/DESIGN.md §6).
 */
const v = useVariant()

const cells = monthGrid(2026, 5, [])
const title = 'Noch keine Geburtstage'
const text = 'Niemand hat bisher Tag und Monat angegeben. Sobald es jemand tut, siehst du sie hier.'
const note = `${ACTIVE.length} Mitglieder, keine Angabe. ${PRIVACY_NOTE}`
</script>

<template>
  <OScreen>
    <ONav title="Geburtstage" back />

    <div class="flex flex-col gap-lg">
      <!-- A: the empty state and the month in one tile. -->
      <template v-if="v === 'A'">
        <AppTile class="flex flex-col gap-lg">
          <div class="flex flex-col items-center gap-sm px-md pt-lg pb-sm text-center">
            <span class="text-ink-faint"><OIcon name="cake" size="xl" :stroke="1.3" /></span>
            <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ title }}</h2>
            <p class="text-body text-balance text-ink-muted">{{ text }}</p>
          </div>
          <div class="-mx-card -mb-card rounded-b-xl bg-surface-low px-card py-md">
            <BirthdayCalendar label="Mai 2026" :cells="cells" :faces="false" />
          </div>
        </AppTile>
        <p class="text-caption text-ink-faint">{{ note }}</p>
      </template>

      <!-- B: the month strip, then the empty state on the open page. -->
      <template v-else-if="v === 'B'">
        <div class="border-y-(length:--stroke-hairline) border-outline/60 py-md">
          <BirthdayCalendar label="Mai 2026" :cells="cells" :faces="false" />
        </div>
        <div class="flex flex-col items-center gap-sm px-md pb-md text-center">
          <span class="text-ink-faint"><OIcon name="cake" size="xl" :stroke="1.3" /></span>
          <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ title }}</h2>
          <p class="text-body text-balance text-ink-muted">{{ text }}</p>
          <p class="pt-xs text-caption text-ink-faint">{{ note }}</p>
        </div>
      </template>

      <!-- C: the empty state in the grouped card, the note under it. -->
      <template v-else>
        <AppCard flush class="flex flex-col">
          <div class="flex flex-col items-center gap-sm px-card py-xl text-center">
            <span class="text-ink-faint"><OIcon name="cake" size="xl" :stroke="1.3" /></span>
            <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ title }}</h2>
            <p class="text-body text-balance text-ink-muted">{{ text }}</p>
          </div>
          <div class="border-t-(length:--stroke-hairline) border-outline/50 px-card py-md">
            <BirthdayCalendar label="Mai 2026" :cells="cells" :faces="false" />
          </div>
        </AppCard>
        <p class="-mt-sm px-xs text-caption text-ink-faint">{{ note }}</p>
      </template>
    </div>
  </OScreen>
</template>
