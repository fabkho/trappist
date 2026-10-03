<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OIcon from '../../kit/OIcon.vue'
import { fmtDate, weekendById } from '../../-data'
import { useVariant } from '../../-variant'
import { headcount } from './-local'

/** The edit form of one weekend: title, the two dates, the place, and the active switch. */
const v = useVariant()

const w = weekendById('w6')
const starts = fmtDate(w.starts)
const ends = fmtDate(w.ends)
const activeHint = 'Inaktiv heißt: Niemand kann es im Profil noch auswählen. Wer es schon gewählt hat, behält es.'
</script>

<template>
  <OScreen bare>
    <ONav title="Wochenende" back />

    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <div class="flex flex-col gap-md">
        <AppTile tone="quiet" flush class="flex flex-col gap-md p-sm">
          <TextField id="w-titel" label="Titel" :model-value="w.title" />
          <TextField id="w-ort" label="Ort" :model-value="w.location" />
        </AppTile>

        <AppTile tone="quiet" flush class="grid grid-cols-2 gap-sm p-sm">
          <TextField id="w-start" label="Beginn" :model-value="starts" inputmode="numeric" />
          <TextField id="w-ende" label="Ende" :model-value="ends" inputmode="numeric" />
        </AppTile>

        <AppTile class="flex flex-col gap-sm">
          <label for="w-aktiv" class="flex min-h-(--size-touch) items-center gap-md">
            <span class="flex-1 text-body text-ink">Aktiv</span>
            <SettingsSwitch id="w-aktiv" :model-value="true" />
          </label>
          <p class="text-caption text-ink-faint">{{ activeHint }}</p>
        </AppTile>

        <AppTile tone="quiet" flush class="flex items-center gap-md px-md py-sm">
          <span class="text-ink-muted"><OIcon name="people" /></span>
          <span class="flex-1 text-body text-ink">Teilnehmerinnen</span>
          <span class="text-body text-ink-faint tabular-nums">{{ headcount(w) }}</span>
          <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
        </AppTile>

        <div class="pt-sm">
          <AppButton tone="destructive">Wochenende ausblenden</AppButton>
        </div>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <div class="flex flex-col gap-lg">
        <TextField id="w-titel" label="Titel" :model-value="w.title" />
        <div class="grid grid-cols-2 gap-md">
          <TextField id="w-start" label="Beginn" :model-value="starts" inputmode="numeric" />
          <TextField id="w-ende" label="Ende" :model-value="ends" inputmode="numeric" />
        </div>
        <TextField id="w-ort" label="Ort" :model-value="w.location" />

        <div class="flex flex-col gap-xs border-t-(length:--stroke-hairline) border-outline/60 pt-md">
          <label for="w-aktiv" class="flex min-h-(--size-touch) items-center gap-md">
            <span class="flex-1 text-body text-ink">Aktiv</span>
            <SettingsSwitch id="w-aktiv" :model-value="true" />
          </label>
          <p class="text-caption text-ink-faint">{{ activeHint }}</p>
        </div>

        <div class="flex items-center gap-md border-t-(length:--stroke-hairline) border-outline/60 pt-md">
          <span class="flex-1 text-body text-ink">Teilnehmerinnen</span>
          <span class="text-caption text-ink-muted tabular-nums">{{ headcount(w) }}</span>
          <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
        </div>

        <AppButton tone="destructive">Wochenende ausblenden</AppButton>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <div class="flex flex-col gap-lg">
        <AppCard flush class="divide-y divide-surface-low overflow-hidden">
          <div v-for="field in [
            { label: 'Titel', value: w.title, serif: true },
            { label: 'Beginn', value: starts, serif: false },
            { label: 'Ende', value: ends, serif: false },
            { label: 'Ort', value: w.location, serif: false },
          ]" :key="field.label" class="flex min-h-(--size-row-min) items-center gap-md px-card py-sm">
            <span class="w-[72px] shrink-0 text-body text-ink">{{ field.label }}</span>
            <span
              class="min-w-0 flex-1 truncate text-right text-body text-ink-muted"
              :class="field.serif ? 'font-serif italic' : ''"
            >{{ field.value }}</span>
            <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
          </div>
        </AppCard>

        <section class="flex flex-col gap-sm">
          <AppCard flush class="overflow-hidden">
            <label for="w-aktiv" class="flex min-h-(--size-row-min) items-center gap-md px-card py-sm">
              <span class="flex-1 text-body text-ink">Aktiv</span>
              <SettingsSwitch id="w-aktiv" :model-value="true" />
            </label>
          </AppCard>
          <p class="px-xs text-caption text-ink-faint">{{ activeHint }}</p>
        </section>

        <AppCard flush class="overflow-hidden">
          <div class="flex min-h-(--size-row-min) items-center gap-md px-card py-sm">
            <span class="text-ink-muted"><OIcon name="people" /></span>
            <span class="flex-1 text-body text-ink">Teilnehmerinnen</span>
            <span class="text-body text-ink-faint tabular-nums">{{ headcount(w) }}</span>
            <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
          </div>
        </AppCard>

        <AppButton tone="destructive">Wochenende ausblenden</AppButton>
      </div>
    </template>

    <template #footer>
      <div
        class="absolute inset-x-0 bottom-0 mx-auto max-w-(--size-max-content) border-t-(length:--stroke-hairline) border-outline/50 bg-surface px-screen pt-md"
        style="padding-bottom: calc(var(--o-safe-bottom) + var(--spacing-sm))"
      >
        <AppButton>Speichern</AppButton>
      </div>
    </template>
  </OScreen>
</template>
