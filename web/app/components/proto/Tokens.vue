<script setup lang="ts">
import type { HeadingSet, Palette, RadiusSet } from './theme'
import { spacingScale, typeScale } from './theme'

// Was hinter dem steht, was man daneben sieht: Farben mit Hex, die Typoskala in
// den tatsächlichen Schriften, Abstände und Radien der aktiven Kombination.
const props = defineProps<{ palette: Palette; radius: RadiusSet; heading: HeadingSet }>()

const swatches = computed(() =>
  Object.entries(props.palette.colors).map(([role, hex]) => ({ role, hex: hex.toUpperCase() })),
)
</script>

<template>
  <section class="mb-7 rounded-2xl border border-neutral-300/70 bg-white p-6">
    <div class="grid grid-cols-1 gap-7 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <!-- Farben -->
      <div>
        <h2 class="mb-3 text-[10px] font-semibold tracking-[0.14em] text-neutral-400 uppercase">
          Palette · {{ palette.label }}
        </h2>
        <div class="grid grid-cols-2 gap-x-6 gap-y-[6px] sm:grid-cols-3">
          <div v-for="swatch in swatches" :key="swatch.role" class="flex items-center gap-[10px]">
            <span
              class="size-7 shrink-0 rounded-md border border-neutral-300/80"
              :style="{ background: swatch.hex }"
            />
            <span class="min-w-0">
              <span class="block truncate text-[12px] font-medium text-neutral-800">{{ swatch.role }}</span>
              <span class="block text-[11px] tabular-nums text-neutral-400">{{ swatch.hex }}</span>
            </span>
          </div>
        </div>

        <h2 class="mt-7 mb-3 text-[10px] font-semibold tracking-[0.14em] text-neutral-400 uppercase">
          Abstände · 8pt
        </h2>
        <div class="flex flex-wrap items-end gap-4">
          <div v-for="space in spacingScale" :key="space.name" class="flex flex-col items-start gap-[5px]">
            <span class="block h-[10px] rounded-sm bg-neutral-800" :style="{ width: `${space.value}px` }" />
            <span class="text-[11px] text-neutral-500"
              >{{ space.name }} <span class="tabular-nums text-neutral-400">{{ space.value }}</span></span
            >
          </div>
        </div>

        <h2 class="mt-7 mb-3 text-[10px] font-semibold tracking-[0.14em] text-neutral-400 uppercase">
          Radien · {{ radius.label }}
        </h2>
        <div class="flex flex-wrap gap-4">
          <div v-for="(value, name) in radius.radii" :key="name" class="flex flex-col items-center gap-[5px]">
            <span
              class="size-11 border border-neutral-300 bg-neutral-100"
              :style="{ borderRadius: name === 'pill' ? '999px' : value }"
            />
            <span class="text-[11px] text-neutral-500"
              >{{ name }} <span class="tabular-nums text-neutral-400">{{ value.replace('px', '') }}</span></span
            >
          </div>
        </div>
      </div>

      <!-- Typografie -->
      <div>
        <h2 class="mb-3 text-[10px] font-semibold tracking-[0.14em] text-neutral-400 uppercase">
          Typoskala · {{ heading.label }}
        </h2>
        <div class="flex flex-col gap-[10px]">
          <div
            v-for="role in typeScale"
            :key="role.name"
            class="flex items-baseline gap-4 border-b border-neutral-200/80 pb-[10px] last:border-0"
          >
            <span class="w-[86px] shrink-0 text-[11px] text-neutral-400">{{ role.name }}</span>
            <span
              class="min-w-0 flex-1 truncate text-ink"
              :class="role.family === 'serif' ? 'font-serif' : 'font-sans'"
              :style="{
                fontSize: `${role.size}px`,
                lineHeight: `${role.line}px`,
                fontWeight: role.weight,
                textTransform: role.name === 'overline' ? 'uppercase' : undefined,
                letterSpacing: role.name === 'overline' ? '1.2px' : undefined,
              }"
              >{{ role.sample }}</span
            >
            <span class="shrink-0 text-[11px] tabular-nums text-neutral-400"
              >{{ role.size }}/{{ role.line }} · {{ role.weight }} · {{ role.tracking }}</span
            >
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
