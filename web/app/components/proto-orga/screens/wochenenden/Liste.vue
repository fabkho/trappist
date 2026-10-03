<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import OHeader from '../../kit/OHeader.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { PAST, RETIRED, UPCOMING, daysUntil, fmtRange } from '../../-data'
import { useVariant } from '../../-variant'
import { dayOf, faces, headcount, monthOf, shortPlace } from './-local'

/** Wochenenden: the nine weekends grouped into kommende, vergangene and ausgeblendete. */
defineProps<{ scroll?: number }>()

const v = useVariant()

const next = UPCOMING[0]!
const later = UPCOMING.slice(1)
const nextIn = daysUntil(next.starts)
const retiredNote = 'Ausgeblendete Wochenenden kann niemand mehr im Profil wählen.'
</script>

<template>
  <OScreen :scroll="scroll">
    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <OHeader title="Wochenenden" section="wochenenden">
        <template #action>
          <span class="-mr-sm flex size-(--size-touch) items-center justify-center text-accent"><OIcon name="plus" /></span>
        </template>
      </OHeader>

      <div class="flex flex-col gap-lg">
        <AppTile tone="accent" class="flex flex-col gap-sm">
          <div class="flex items-baseline gap-sm">
            <p class="min-w-0 flex-1 text-caption font-semibold">Nächstes Wochenende</p>
            <span class="shrink-0 text-caption tabular-nums">in {{ nextIn }} Tagen</span>
          </div>
          <div>
            <p class="font-serif text-heading font-medium italic">{{ next.title }}</p>
            <p class="text-caption">{{ fmtRange(next) }} · {{ shortPlace(next) }}</p>
          </div>
          <div class="flex items-center gap-sm">
            <span class="flex">
              <OAvatar v-for="(m, i) in faces(next, 5)" :key="m.id" :member="m" size="sm" ring="surface" :class="i ? '-ml-sm' : ''" />
            </span>
            <span class="text-caption">{{ headcount(next) }} dabei</span>
          </div>
        </AppTile>

        <OGroup label="Danach" :count="later.length">
          <ORow v-for="w in later" :key="w.id" name :title="w.title" :sub="fmtRange(w)">
            <template #lead>
              <span class="flex size-(--size-avatar-md) flex-col items-center justify-center rounded-md bg-surface-low leading-none">
                <span class="text-overline font-semibold tracking-overline text-ink-muted uppercase">{{ monthOf(w) }}</span>
                <span class="font-serif text-body font-medium text-ink">{{ dayOf(w) }}</span>
              </span>
            </template>
            <template #trail>
              <span class="flex shrink-0 items-center gap-xs">
                <OAvatar v-for="(m, i) in faces(w, 2)" :key="m.id" :member="m" size="xs" ring="surface" :class="i ? '-ml-sm' : ''" />
                <span class="text-caption text-ink-muted tabular-nums">{{ headcount(w) }}</span>
              </span>
            </template>
          </ORow>
        </OGroup>

        <OGroup label="Vergangene" :count="PAST.length">
          <ORow v-for="w in PAST" :key="w.id" muted name :title="w.title" :sub="fmtRange(w)">
            <template #trail>
              <span class="flex shrink-0 items-center gap-xs text-ink-faint">
                <OIcon name="people" size="xs" />
                <span class="text-caption text-ink-muted tabular-nums">{{ headcount(w) }}</span>
              </span>
            </template>
          </ORow>
        </OGroup>

        <OGroup label="Ausgeblendet" :note="retiredNote">
          <ORow v-for="w in RETIRED" :key="w.id" muted name :title="w.title" :sub="`${fmtRange(w)} · ${shortPlace(w)}`">
            <template #lead>
              <span class="flex size-(--size-avatar-md) items-center justify-center rounded-md bg-surface-low text-ink-faint">
                <OIcon name="eyeOff" size="sm" />
              </span>
            </template>
          </ORow>
        </OGroup>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <OHeader title="Wochenenden" section="wochenenden">
        <template #action>
          <span class="-mr-sm flex size-(--size-touch) items-center justify-center text-accent"><OIcon name="plus" /></span>
        </template>
      </OHeader>

      <div class="flex flex-col gap-lg">
        <div class="flex items-baseline gap-md border-y-(length:--stroke-hairline) border-outline/60 py-sm">
          <p v-for="stat in [
            { n: UPCOMING.length, l: 'kommende' },
            { n: PAST.length, l: 'vergangene' },
            { n: RETIRED.length, l: 'ausgeblendet' },
          ]" :key="stat.l" class="flex items-baseline gap-xs text-caption text-ink-muted">
            <span class="font-serif text-heading leading-none font-medium text-ink tabular-nums">{{ stat.n }}</span>
            {{ stat.l }}
          </p>
        </div>

        <OGroup label="Kommende">
          <ORow v-for="w in UPCOMING" :key="w.id" name :title="w.title" :sub="fmtRange(w)">
            <template #lead>
              <span class="flex size-(--size-avatar-md) flex-col items-center justify-center rounded-md bg-surface-low leading-none">
                <span class="text-overline font-semibold tracking-overline text-ink-muted uppercase">{{ monthOf(w) }}</span>
                <span class="font-serif text-body font-medium text-ink">{{ dayOf(w) }}</span>
              </span>
            </template>
            <template #trail>
              <span class="flex shrink-0 items-center gap-xs">
                <OAvatar v-for="(m, i) in faces(w, 2)" :key="m.id" :member="m" size="xs" ring="surface" :class="i ? '-ml-sm' : ''" />
                <span class="text-caption text-ink-muted tabular-nums">{{ headcount(w) }}</span>
              </span>
            </template>
          </ORow>
        </OGroup>

        <OGroup label="Vergangene" :count="PAST.length">
          <ORow v-for="w in PAST" :key="w.id" name :title="w.title" :sub="`${fmtRange(w)} · ${shortPlace(w)}`">
            <template #trail>
              <span class="flex shrink-0 items-center gap-xs text-ink-faint">
                <OIcon name="people" size="xs" />
                <span class="text-caption text-ink-muted tabular-nums">{{ headcount(w) }}</span>
              </span>
            </template>
          </ORow>
        </OGroup>

        <OGroup label="Ausgeblendet" :note="retiredNote">
          <ORow v-for="w in RETIRED" :key="w.id" muted name :title="w.title" :sub="`${fmtRange(w)} · ${shortPlace(w)}`" />
        </OGroup>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <OHeader title="Wochenenden" section="wochenenden" />

      <div class="flex flex-col gap-lg">
        <OGroup label="Kommende">
          <ORow v-for="w in UPCOMING" :key="w.id" name :title="w.title" :sub="`${fmtRange(w)} · ${shortPlace(w)}`">
            <template #lead><span class="text-ink-muted"><OIcon name="calendar" /></span></template>
            <template #trail><span class="shrink-0 text-body text-ink-faint tabular-nums">{{ headcount(w) }}</span></template>
          </ORow>
          <ORow title="Neues Wochenende" accent :chevron="false">
            <template #lead><span class="text-accent"><OIcon name="plus" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Vergangene" :count="PAST.length">
          <ORow v-for="w in PAST" :key="w.id" name :title="w.title" :sub="fmtRange(w)">
            <template #lead><span class="text-ink-faint"><OIcon name="book" /></span></template>
            <template #trail><span class="shrink-0 text-body text-ink-faint tabular-nums">{{ headcount(w) }}</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Ausgeblendet" :note="retiredNote">
          <ORow v-for="w in RETIRED" :key="w.id" name :title="w.title" :sub="`${fmtRange(w)} · ${shortPlace(w)}`">
            <template #lead><span class="text-ink-faint"><OIcon name="eyeOff" /></span></template>
          </ORow>
        </OGroup>
      </div>
    </template>
  </OScreen>
</template>
