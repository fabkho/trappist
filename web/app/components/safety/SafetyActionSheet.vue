<script setup lang="ts">
import { safety as copy } from '~/copy/safety'

// The "⋯" menu (docs/DESIGN.md): a `UiSheet` with the one line that says what
// blocking does and two rows, "Blockieren" and "Melden", in `error`. "Blockieren"
// puts the question over it (`UiConfirm`: "Wenn du … blockierst, …", Cancel and the
// confirming "Blockieren"), so a block is never one tap; the sheet stays under it.
// "Melden" hands over to the report sheet. Cancel, a tap on the scrim, Escape and
// the system Back cancel the whole flow.
const props = defineProps<{
  open: boolean
  step: 'menu' | 'confirm'
  name: string
  /** The sentence of a refused block, under the question. */
  error: string | null
}>()
const emit = defineEmits<{ cancel: []; block: []; report: []; confirm: [] }>()

const sheetOpen = computed({
  get: () => props.open,
  set: (next: boolean) => !next && emit('cancel'),
})
const confirmOpen = computed({
  get: () => props.open && props.step === 'confirm',
  set: (next: boolean) => !next && emit('cancel'),
})
</script>

<template>
  <UiSheet v-model:open="sheetOpen" :title="copy.menuButton(name)" testid="safety.sheet">
    <div class="flex flex-col gap-md">
      <p class="text-subhead text-ink-muted" data-testid="safety.explain">{{ copy.menu.explain }}</p>
      <UiRowGroup>
        <UiRow as="button" tone="danger" icon="ban" :label="copy.menu.block" data-testid="safety.block" @click="emit('block')" />
        <UiRow as="button" tone="danger" icon="flag" :label="copy.menu.report" data-testid="safety.report" @click="emit('report')" />
      </UiRowGroup>
    </div>
  </UiSheet>

  <UiConfirm
    v-model:open="confirmOpen"
    :title="copy.confirm.title(name)"
    :text="copy.confirm.text(name)"
    :action="copy.confirm.confirm"
    :error="error"
    testid="safety.confirm"
    @confirm="emit('confirm')"
  />
</template>
