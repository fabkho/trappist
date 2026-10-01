<script setup lang="ts">
import { headingSets, palettes, radiusSets, styleSets, tabBarSets } from './theme'

// Die Leiste gehört zum Werkzeug, nicht zum Entwurf: bewusst neutral gehalten,
// damit sie die Flächen daneben nicht einfärbt.
const props = defineProps<{
  selection: Record<string, string>
  tokensOpen: boolean
}>()

const emit = defineEmits<{
  (e: 'select', axis: string, value: string): void
  (e: 'toggleTokens'): void
}>()

const axes = [
  { key: 'palette', label: 'Palette', options: palettes },
  { key: 'stil', label: 'Stil', options: styleSets },
  { key: 'heading', label: 'Überschriften', options: headingSets },
  { key: 'radius', label: 'Ecken', options: radiusSets },
  { key: 'tabBar', label: 'Tab-Leiste', options: tabBarSets },
]

/** Die Notizen der vier aktiven Optionen, damit die Wahl erklärt wird. */
const note = computed(() =>
  axes
    .map((axis) => axis.options.find((option) => option.key === props.selection[axis.key])?.note)
    .filter(Boolean)
    .join('  ·  '),
)
</script>

<template>
  <header
    class="sticky top-0 z-40 flex flex-wrap items-end gap-x-7 gap-y-3 border-b border-neutral-300/70 bg-white/95 px-6 py-3 backdrop-blur-md"
  >
    <div class="mr-2 flex flex-col">
      <span class="text-[11px] font-semibold tracking-[0.16em] text-neutral-400 uppercase">Trappist</span>
      <span class="text-[15px] font-semibold text-neutral-900">Designprobe</span>
    </div>

    <div v-for="axis in axes" :key="axis.key" class="flex flex-col gap-[5px]">
      <span class="text-[10px] font-semibold tracking-[0.14em] text-neutral-400 uppercase">{{ axis.label }}</span>
      <div class="flex rounded-full bg-neutral-100 p-[3px]">
        <button
          v-for="option in axis.options"
          :key="option.key"
          type="button"
          :title="option.note"
          class="h-8 rounded-full px-3 text-[13px] font-medium transition-colors duration-150"
          :class="
            selection[axis.key] === option.key
              ? 'bg-white text-neutral-900 shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
              : 'text-neutral-500 hover:text-neutral-800'
          "
          :data-testid="`proto.${axis.key}.${option.key}`"
          @click="emit('select', axis.key, option.key)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>

    <button
      type="button"
      class="ml-auto h-9 self-end rounded-full border border-neutral-300 px-4 text-[13px] font-medium text-neutral-700 hover:bg-neutral-50"
      data-testid="proto.tokens.toggle"
      @click="emit('toggleTokens')"
    >
      {{ tokensOpen ? 'Tokens ausblenden' : 'Tokens anzeigen' }}
    </button>

    <p class="w-full text-[12px] text-neutral-500">{{ note }}</p>
  </header>
</template>
