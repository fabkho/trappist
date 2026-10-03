<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { attendees, codeByKey, fmtRange, weekendById } from '../../-data'
import { useVariant } from '../../-variant'
import { shortPlace } from './-local'

/** Who is coming: the members who picked this weekend in their profile. */
const v = useVariant()

const w = weekendById('w6')
const people = attendees(w.id)
const code = codeByKey('STILLE26')
const incomplete = people.filter((m) => m.status === 'incomplete')
const codeLine = `${code.uses} von ${code.maxUses} genutzt`
</script>

<template>
  <OScreen>
    <ONav title="Teilnehmerinnen" back />

    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <div class="flex flex-col gap-lg">
        <AppTile class="flex flex-col gap-sm">
          <p class="font-serif text-title font-medium text-ink italic">{{ w.title }}</p>
          <p class="text-caption text-ink-muted">{{ fmtRange(w) }} · {{ w.location }}</p>
          <div class="flex items-center gap-sm pt-xs">
            <span class="flex">
              <OAvatar v-for="(m, i) in people.slice(0, 5)" :key="m.id" :member="m" size="sm" ring="surface" :class="i ? '-ml-sm' : ''" />
            </span>
            <span class="text-caption text-ink-muted">{{ people.length }} dabei</span>
          </div>
        </AppTile>

        <AppTile tone="quiet" flush class="-mt-sm flex items-center gap-md px-md py-sm">
          <span class="text-ink-muted"><OIcon name="ticket" /></span>
          <span class="min-w-0 flex-1">
            <span class="block text-body text-ink">Einladungscode {{ code.code }}</span>
            <span class="block text-caption text-ink-muted tabular-nums">{{ codeLine }}</span>
          </span>
          <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
        </AppTile>

        <OGroup label="Dabei" :count="people.length">
          <ORow v-for="m in people" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #sub>{{ m.city }}</template>
            <template v-if="m.status === 'incomplete'" #trail>
              <span class="flex shrink-0 items-center gap-xs text-ink-faint">
                <OIcon name="pencil" size="xs" />
                <span class="text-caption">unvollständig</span>
              </span>
            </template>
          </ORow>
        </OGroup>

      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <div class="flex flex-col gap-lg">
        <div>
          <h2 class="font-serif text-title font-medium text-ink italic">{{ w.title }}</h2>
          <p class="mt-xs text-label text-ink-muted">{{ fmtRange(w) }} · {{ w.location }}</p>
        </div>

        <div class="flex items-baseline gap-md border-y-(length:--stroke-hairline) border-outline/60 py-sm">
          <p v-for="stat in [
            { n: people.length, l: 'dabei' },
            { n: incomplete.length, l: 'unvollständig' },
            { n: code.uses, l: 'über den Code' },
          ]" :key="stat.l" class="flex items-baseline gap-xs text-caption text-ink-muted">
            <span class="font-serif text-heading leading-none font-medium text-ink tabular-nums">{{ stat.n }}</span>
            {{ stat.l }}
          </p>
        </div>

        <OGroup>
          <ORow v-for="m in people" :key="m.id" :chevron="false">
            <template #lead><OAvatar :member="m" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #sub>{{ m.city }}{{ m.status === 'incomplete' ? ' · Profil unvollständig' : '' }}</template>
            <template #trail>
              <span v-if="m.status === 'incomplete'" class="shrink-0 text-ink-faint"><OIcon name="pencil" size="sm" /></span>
            </template>
          </ORow>
        </OGroup>

        <div class="flex items-center gap-md border-t-(length:--stroke-hairline) border-outline/60 pt-md">
          <span class="text-ink-muted"><OIcon name="ticket" /></span>
          <span class="min-w-0 flex-1">
            <span class="block text-body text-ink">Einladungscode {{ code.code }}</span>
            <span class="block text-caption text-ink-muted tabular-nums">{{ codeLine }}</span>
          </span>
          <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
        </div>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <div class="flex flex-col gap-lg">
        <OGroup>
          <ORow :chevron="false">
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ w.title }}</p>
            <template #sub>{{ fmtRange(w) }}</template>
            <template #lead><span class="text-ink-muted"><OIcon name="calendar" /></span></template>
          </ORow>
          <ORow title="Ort" :chevron="false">
            <template #lead><span class="text-ink-muted"><OIcon name="pin" /></span></template>
            <template #trail><span class="shrink-0 text-caption text-ink-faint">{{ shortPlace(w) }}</span></template>
          </ORow>
          <ORow :title="`Code ${code.code}`" :sub="codeLine">
            <template #lead><span class="text-ink-muted"><OIcon name="ticket" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Teilnehmerinnen" :count="people.length">
          <ORow v-for="m in people" :key="m.id">
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #sub>{{ m.city }}</template>
            <template #trail>
              <span v-if="m.status === 'incomplete'" class="shrink-0 text-caption text-ink-faint">unvollständig</span>
            </template>
          </ORow>
        </OGroup>
      </div>
    </template>
  </OScreen>
</template>
