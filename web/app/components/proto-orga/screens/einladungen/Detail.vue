<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OPill from '../../kit/OPill.vue'
import OQr from '../../kit/OQr.vue'
import OUsage from '../../kit/OUsage.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { codeByKey, fmtDate, fmtRange, joinedWith, relJoined } from '../../-data'
import { useVariant } from '../../-variant'
import { signupLabel, signupUrl, usesLong, weekendOf } from './-local'

/** One code: the QR for the weekend, how often it was used, who came in with it. */
defineProps<{ scroll?: number }>()

const v = useVariant()

const c = codeByKey('STILLE26')
const w = weekendOf(c)!
const joined = joinedWith(c.code)
const url = signupUrl(c.code)
const link = signupLabel(c.code)
const until = fmtDate(c.expires!)
const sentence = 'Zeig den Code am Wochenende; wer ihn scannt, landet direkt bei der Anmeldung.'
const created = `Erstellt von ${c.createdBy} am ${fmtDate(c.createdAt)}`
</script>

<template>
  <OScreen :scroll="scroll">
    <ONav title="Einladung" back />

    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <div class="flex flex-col gap-lg">
        <AppTile class="flex flex-col items-center gap-md">
          <OQr :value="url" :size="188" />
          <div class="flex flex-col items-center gap-xs">
            <p class="text-title font-semibold tracking-[0.16em] text-ink tabular-nums">{{ c.code }}</p>
            <p class="text-caption text-ink-faint">{{ link }}</p>
          </div>
          <div class="grid w-full grid-cols-2 gap-sm">
            <AppButton tone="secondary">Teilen</AppButton>
            <AppButton tone="secondary">Kopieren</AppButton>
          </div>
        </AppTile>

        <p class="-mt-sm px-xs text-caption text-ink-muted">{{ sentence }}</p>

        <div class="grid grid-cols-2 gap-sm">
          <AppTile flush class="flex min-h-[108px] flex-col justify-between px-md py-sm">
            <p class="font-serif text-display leading-none font-medium text-ink tabular-nums">{{ c.uses }}</p>
            <div class="flex flex-col gap-xs">
              <p class="text-caption text-ink">von {{ c.maxUses }} genutzt</p>
              <OUsage :uses="c.uses" :max="c.maxUses" />
            </div>
          </AppTile>
          <AppTile flush class="flex min-h-[108px] flex-col justify-between px-md py-sm">
            <span class="text-ink-muted"><OIcon name="clock" size="sm" /></span>
            <div>
              <p class="text-caption text-ink-muted">Gültig bis</p>
              <p class="font-serif text-heading font-medium text-ink italic">{{ until }}</p>
            </div>
          </AppTile>
        </div>

        <AppTile tone="quiet" flush class="flex items-center gap-md px-md py-sm">
          <span class="text-ink-muted"><OIcon name="calendar" /></span>
          <span class="min-w-0 flex-1">
            <span class="block truncate font-serif text-body font-medium text-ink italic">{{ w.title }}</span>
            <span class="block text-caption text-ink-muted">{{ fmtRange(w) }}</span>
          </span>
          <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
        </AppTile>

        <OGroup label="Damit dazugekommen" :count="joined.length">
          <ORow v-for="m in joined" :key="m.id">
            <template #lead><OAvatar :member="m" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #sub>{{ m.city }} · {{ relJoined(m.joined) }}</template>
          </ORow>
        </OGroup>

        <div class="flex flex-col gap-sm">
          <p class="px-xs text-caption text-ink-faint">{{ created }}</p>
          <AppButton tone="destructive">Code widerrufen</AppButton>
        </div>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <div class="flex flex-col gap-lg">
        <div class="flex flex-col items-center gap-md">
          <div class="rounded-lg border-(length:--stroke-hairline) border-outline/50 bg-surface-lowest p-md shadow-card">
            <OQr :value="url" :size="180" />
          </div>
          <div class="flex flex-col items-center gap-xs">
            <p class="text-title font-semibold tracking-[0.16em] text-ink tabular-nums">{{ c.code }}</p>
            <p class="text-caption text-ink-faint">{{ link }}</p>
          </div>
          <div class="flex items-center gap-sm">
            <OPill icon="share">Teilen</OPill>
            <OPill icon="copy">Kopieren</OPill>
          </div>
        </div>

        <p class="text-caption text-ink-muted">{{ sentence }}</p>

        <div class="flex flex-col">
          <div class="flex items-center gap-md border-t-(length:--stroke-hairline) border-outline/60 py-sm">
            <span class="flex-1 text-label text-ink-muted">Wochenende</span>
            <span class="min-w-0 truncate font-serif text-body font-medium text-ink italic">{{ w.title }}</span>
          </div>
          <div class="flex items-center gap-md border-t-(length:--stroke-hairline) border-outline/60 py-sm">
            <span class="flex-1 text-label text-ink-muted">Genutzt</span>
            <span class="w-[72px] shrink-0"><OUsage :uses="c.uses" :max="c.maxUses" /></span>
            <span class="shrink-0 text-body text-ink tabular-nums">{{ usesLong(c) }}</span>
          </div>
          <div class="flex items-center gap-md border-y-(length:--stroke-hairline) border-outline/60 py-sm">
            <span class="flex-1 text-label text-ink-muted">Gültig bis</span>
            <span class="text-body text-ink tabular-nums">{{ until }}</span>
          </div>
        </div>

        <OGroup label="Damit dazugekommen" :count="joined.length">
          <ORow v-for="m in joined" :key="m.id">
            <template #lead><OAvatar :member="m" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #sub>{{ m.city }} · {{ relJoined(m.joined) }}</template>
          </ORow>
        </OGroup>

        <div class="flex flex-col gap-sm">
          <p class="text-caption text-ink-faint">{{ created }}</p>
          <AppButton tone="destructive">Code widerrufen</AppButton>
        </div>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <div class="flex flex-col gap-lg">
        <AppCard class="flex flex-col items-center gap-sm">
          <OQr :value="url" :size="172" />
          <p class="text-heading font-semibold tracking-[0.16em] text-ink tabular-nums">{{ c.code }}</p>
          <p class="text-caption text-ink-faint">{{ link }}</p>
        </AppCard>

        <p class="-mt-sm px-xs text-caption text-ink-muted">{{ sentence }}</p>

        <OGroup>
          <ORow title="Teilen" accent :chevron="false">
            <template #lead><span class="text-accent"><OIcon name="share" /></span></template>
          </ORow>
          <ORow title="Code kopieren" accent :chevron="false">
            <template #lead><span class="text-accent"><OIcon name="copy" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Einladung">
          <ORow :sub="fmtRange(w)">
            <template #lead><span class="text-ink-muted"><OIcon name="calendar" /></span></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ w.title }}</p>
          </ORow>
          <ORow title="Genutzt" :chevron="false">
            <template #lead><span class="text-ink-muted"><OIcon name="people" /></span></template>
            <template #trail>
              <span class="flex shrink-0 items-center gap-sm">
                <span class="w-[56px]"><OUsage :uses="c.uses" :max="c.maxUses" /></span>
                <span class="text-body text-ink-faint tabular-nums">{{ usesLong(c) }}</span>
              </span>
            </template>
          </ORow>
          <ORow title="Gültig bis" :chevron="false">
            <template #lead><span class="text-ink-muted"><OIcon name="clock" /></span></template>
            <template #trail><span class="shrink-0 text-body text-ink-faint tabular-nums">{{ until }}</span></template>
          </ORow>
          <ORow title="Erstellt von" :chevron="false">
            <template #lead><span class="text-ink-muted"><OIcon name="person" /></span></template>
            <template #trail>
              <span class="shrink-0 text-body text-ink-faint">{{ c.createdBy }}, {{ fmtDate(c.createdAt, { short: true }) }}</span>
            </template>
          </ORow>
        </OGroup>

        <OGroup label="Damit dazugekommen" :count="joined.length">
          <ORow v-for="m in joined" :key="m.id">
            <template #lead><OAvatar :member="m" size="sm" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ m.name }}</p>
            <template #sub>{{ m.city }} · {{ relJoined(m.joined) }}</template>
          </ORow>
        </OGroup>

        <OGroup>
          <ORow title="Code widerrufen" danger :chevron="false">
            <template #lead><span class="text-error"><OIcon name="ban" /></span></template>
          </ORow>
        </OGroup>
      </div>
    </template>

    <template #overlay><slot name="overlay" /></template>
  </OScreen>
</template>
