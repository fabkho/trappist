<script setup lang="ts">
import Liste from './Liste.vue'
import OSheet from '../../kit/OSheet.vue'
import OIcon from '../../kit/OIcon.vue'
import { fmtDate, weekendById } from '../../-data'
import { useVariant } from '../../-variant'

/** "Neuer Code": the sheet over the list, filled in for the June weekend. */
const v = useVariant()

const w = weekendById('w6')
const suggestion = 'WALD26'
const uses = [1, 10, 20, 50]
const chosen = 20
const until = fmtDate('2026-06-30')
</script>

<template>
  <Liste>
    <template #overlay>
      <OSheet title="Neuer Code" sub="Wer den Code hat, kommt in den Kreis." large>
        <div class="flex flex-col" :class="v === 'B' ? 'gap-lg' : 'gap-md'">
          <!-- Bezeichnung und Code: immer echte Felder -->
          <div :class="v === 'A' ? 'flex flex-col gap-md rounded-xl bg-surface-low p-sm' : 'flex flex-col gap-md'">
            <TextField id="c-label" label="Bezeichnung" :model-value="w.title" />
            <div class="flex flex-col gap-xs">
              <TextField id="c-code" label="Code" :model-value="suggestion" class="font-semibold tracking-[0.1em] tabular-nums" />
              <div class="flex justify-end">
                <AppButton tone="tertiary" :block="false">Neu würfeln</AppButton>
              </div>
            </div>
          </div>

          <!-- Wie oft nutzbar -->
          <section v-if="v !== 'C'" class="flex flex-col gap-sm" :class="v === 'A' ? 'rounded-xl bg-surface-low p-sm' : ''">
            <FieldLabel id="c-uses">Wie oft nutzbar</FieldLabel>
            <div class="flex gap-sm" role="group" aria-labelledby="c-uses">
              <AppChip v-for="n in uses" :key="n" :selected="n === chosen" class="flex-1 justify-center tabular-nums">{{ n }}</AppChip>
            </div>
          </section>

          <!-- Gültig bis und Wochenende -->
          <template v-if="v === 'A'">
            <div class="flex flex-col gap-sm rounded-xl bg-surface-low p-sm">
              <FieldLabel>Gültig bis</FieldLabel>
              <div class="flex h-(--size-field) items-center gap-md rounded-md border-(length:--stroke-hairline) border-outline bg-surface-lowest px-input-h">
                <span class="flex-1 text-body text-ink">{{ until }}</span>
                <span class="text-caption text-accent">Kein Ablauf</span>
              </div>
            </div>

            <div class="flex flex-col gap-sm rounded-xl bg-surface-low p-sm">
              <FieldLabel>Zu einem Wochenende</FieldLabel>
              <div class="flex h-(--size-field) items-center gap-md rounded-md border-(length:--stroke-hairline) border-outline bg-surface-lowest px-input-h">
                <span class="min-w-0 flex-1 truncate font-serif text-body font-medium text-ink italic">{{ w.title }}</span>
                <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
              </div>
            </div>
          </template>

          <template v-else-if="v === 'B'">
            <section class="flex flex-col gap-sm">
              <FieldLabel>Gültig bis</FieldLabel>
              <div class="flex min-h-(--size-touch) items-center gap-md border-b-(length:--stroke-hairline) border-outline/60 pb-sm">
                <span class="flex-1 text-body text-ink">{{ until }}</span>
                <span class="text-caption text-accent">Kein Ablauf</span>
              </div>
            </section>
            <section class="flex flex-col gap-sm">
              <FieldLabel>Zu einem Wochenende</FieldLabel>
              <div class="flex min-h-(--size-touch) items-center gap-md border-b-(length:--stroke-hairline) border-outline/60 pb-sm">
                <span class="min-w-0 flex-1 truncate font-serif text-body font-medium text-ink italic">{{ w.title }}</span>
                <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
              </div>
            </section>
          </template>

          <template v-else>
            <section class="flex flex-col gap-sm">
              <AppCard flush class="divide-y divide-surface-low overflow-hidden">
                <div class="flex min-h-(--size-row-min) items-center gap-md px-card py-sm">
                  <span class="flex-1 text-body text-ink">Wie oft nutzbar</span>
                  <span class="flex items-center gap-xs">
                    <span class="flex size-(--size-touch) items-center justify-center rounded-pill bg-surface-low text-ink-muted">
                      <!-- Minus: the 24-grid line set has no minus of its own. -->
                      <svg class="size-(--size-checkbox)" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M7 12h10" /></svg>
                    </span>
                    <span class="w-lg text-center text-body text-ink tabular-nums">{{ chosen }}</span>
                    <span class="flex size-(--size-touch) items-center justify-center rounded-pill bg-surface-low text-accent"><OIcon name="plus" size="sm" /></span>
                  </span>
                </div>
                <div class="flex min-h-(--size-row-min) items-center gap-md px-card py-sm">
                  <span class="flex-1 text-body text-ink">Gültig bis</span>
                  <span class="text-body text-ink-muted">{{ until }}</span>
                  <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
                </div>
                <div class="flex min-h-(--size-row-min) items-center gap-md px-card py-sm">
                  <span class="shrink-0 text-body text-ink">Wochenende</span>
                  <span class="min-w-0 flex-1 truncate text-right font-serif text-label font-medium text-ink-muted italic">{{ w.title }}</span>
                  <span class="text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
                </div>
              </AppCard>
              <p class="px-xs text-caption text-ink-faint">
                Der Code gilt sofort. Du findest ihn danach bei den Einladungen, mit QR-Code zum Zeigen.
              </p>
            </section>
          </template>
        </div>

        <template #footer>
          <AppButton>Code erstellen</AppButton>
        </template>
      </OSheet>
    </template>
  </Liste>
</template>
