<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import OHeader from '../../kit/OHeader.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OUsage from '../../kit/OUsage.vue'
import { ACTIVE_CODES, CODES, INACTIVE_CODES, codeState, codeStateLabel } from '../../-data'
import { useVariant } from '../../-variant'
import { expiryLabel, expiryShort, usesLong, usesShort } from './-local'
import type { InviteCode } from '../../-data'

/** Einladungen: the codes that are open, then the ones that are spent, ended or revoked. */
defineProps<{ scroll?: number }>()

const v = useVariant()

const used = ACTIVE_CODES.reduce((n, c) => n + c.uses, 0)
const codeType = 'text-body font-semibold tracking-[0.06em] text-ink tabular-nums'

/** The row's second line: the label, and the end date only when the code has one. */
const subLine = (c: InviteCode) => (c.expires ? `${c.label} · ${expiryShort(c)}` : c.label)
</script>

<template>
  <OScreen :scroll="scroll">
    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <OHeader title="Einladungen" section="einladungen">
        <template #action>
          <span class="-mr-sm flex size-(--size-touch) items-center justify-center text-accent"><OIcon name="plus" /></span>
        </template>
      </OHeader>

      <div class="flex flex-col gap-lg">
        <section class="flex flex-col gap-sm">
          <div class="flex items-center gap-sm">
            <p class="min-w-0 flex-1 text-caption font-semibold text-ink-muted">Aktiv</p>
            <span class="text-caption text-ink-faint tabular-nums">{{ ACTIVE_CODES.length }}</span>
          </div>

          <AppTile v-for="c in ACTIVE_CODES" :key="c.code" class="flex flex-col gap-sm">
            <div class="flex items-center gap-sm">
              <p :class="codeType" class="min-w-0 flex-1 truncate">{{ c.code }}</p>
              <span class="shrink-0 text-caption text-ink-faint">{{ expiryLabel(c) }}</span>
              <span class="shrink-0 text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
            </div>
            <p class="truncate font-serif text-body font-medium text-ink italic">{{ c.label }}</p>
            <div class="flex items-center gap-sm">
              <OUsage :uses="c.uses" :max="c.maxUses" class="min-w-0 flex-1" />
              <span class="shrink-0 text-caption text-ink-muted tabular-nums">{{ usesLong(c) }}</span>
            </div>
          </AppTile>
        </section>

        <section class="flex flex-col gap-sm">
          <p class="text-caption font-semibold text-ink-muted">Nicht mehr nutzbar</p>
          <div class="grid grid-cols-2 gap-sm">
            <AppTile v-for="c in INACTIVE_CODES" :key="c.code" tone="quiet" flush class="flex flex-col gap-xs px-md py-sm">
              <p class="truncate text-label font-semibold text-ink-muted tabular-nums">{{ c.code }}</p>
              <p class="text-caption text-ink-faint tabular-nums">{{ codeStateLabel[codeState(c)] }} · {{ usesShort(c) }}</p>
            </AppTile>
          </div>
        </section>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <OHeader title="Einladungen" section="einladungen">
        <template #action>
          <span class="-mr-sm flex size-(--size-touch) items-center justify-center text-accent"><OIcon name="plus" /></span>
        </template>
      </OHeader>

      <div class="flex flex-col gap-lg">
        <div class="flex items-baseline gap-md border-y-(length:--stroke-hairline) border-outline/60 py-sm">
          <p v-for="stat in [
            { n: ACTIVE_CODES.length, l: 'aktiv' },
            { n: INACTIVE_CODES.length, l: 'beendet' },
            { n: used, l: 'genutzt' },
          ]" :key="stat.l" class="flex items-baseline gap-xs text-caption text-ink-muted">
            <span class="font-serif text-heading leading-none font-medium text-ink tabular-nums">{{ stat.n }}</span>
            {{ stat.l }}
          </p>
        </div>

        <OGroup label="Aktiv">
          <ORow v-for="c in ACTIVE_CODES" :key="c.code">
            <p :class="codeType" class="truncate">{{ c.code }}</p>
            <template #sub>{{ subLine(c) }}</template>
            <template #trail>
              <span class="flex w-[64px] shrink-0 flex-col items-end gap-xs">
                <span class="text-caption text-ink-muted tabular-nums">{{ usesLong(c) }}</span>
                <OUsage :uses="c.uses" :max="c.maxUses" />
              </span>
            </template>
          </ORow>
        </OGroup>

        <OGroup label="Nicht mehr nutzbar" :count="INACTIVE_CODES.length">
          <ORow v-for="c in INACTIVE_CODES" :key="c.code" muted>
            <p class="truncate text-body font-medium tracking-[0.06em] text-ink-muted tabular-nums">{{ c.code }}</p>
            <template #sub>{{ codeStateLabel[codeState(c)] }} · {{ c.label }}</template>
            <template #trail>
              <span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ usesShort(c) }}</span>
            </template>
          </ORow>
        </OGroup>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <OHeader title="Einladungen" section="einladungen" />

      <div class="flex flex-col gap-lg">
        <OGroup label="Aktiv">
          <ORow v-for="c in ACTIVE_CODES" :key="c.code" :sub="c.label">
            <template #lead><span class="text-ink-muted"><OIcon name="ticket" /></span></template>
            <p :class="codeType" class="truncate">{{ c.code }}</p>
            <template #trail>
              <span class="flex w-[52px] shrink-0 flex-col items-end gap-xs">
                <span class="text-caption text-ink-faint tabular-nums">{{ usesShort(c) }}</span>
                <OUsage :uses="c.uses" :max="c.maxUses" />
              </span>
            </template>
          </ORow>
          <ORow title="Neuer Code" accent :chevron="false">
            <template #lead><span class="text-accent"><OIcon name="plus" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Nicht mehr nutzbar" :count="INACTIVE_CODES.length" note="Widerrufene und abgelaufene Codes bleiben stehen, damit du siehst, wer über sie dazugekommen ist.">
          <ORow v-for="c in INACTIVE_CODES" :key="c.code" :sub="`${usesShort(c)} genutzt`">
            <template #lead><span class="text-ink-faint"><OIcon name="ticket" /></span></template>
            <p class="truncate text-body tracking-[0.06em] text-ink-muted tabular-nums">{{ c.code }}</p>
            <template #trail>
              <span class="shrink-0 text-caption text-ink-faint">{{ codeStateLabel[codeState(c)] }}</span>
            </template>
          </ORow>
        </OGroup>
      </div>
    </template>

    <template #overlay><slot name="overlay" /></template>
  </OScreen>
</template>
