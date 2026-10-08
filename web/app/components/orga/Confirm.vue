<script setup lang="ts">
// The question before something that cannot be taken back in one tap
// (Widerrufen, Beenden): Libellus' confirmation (UiConfirm, layout C) — the
// question in the serif over the scrim, what it means, the action in `error`
// and Abbrechen under it. Cancel, the scrim, Escape and the system Back close
// it, never while the action runs. `<testid>.confirm`, `.cancel`, `.error`.
// (`cancel` stays for the callers; the layer says "Abbrechen" itself.)
const props = defineProps<{
  open: boolean
  title: string
  text: string
  confirm: string
  cancel?: string
  busy?: boolean
  error?: string | null
  testid: string
}>()
const emit = defineEmits<{ cancel: []; confirm: [] }>()

const shown = computed({
  get: () => props.open,
  set: (next: boolean) => {
    if (!next) emit('cancel')
  },
})
</script>

<template>
  <UiConfirm
    v-model:open="shown"
    :title="title"
    :text="text"
    :action="confirm"
    :busy="busy"
    :error="error"
    :testid="testid"
    @confirm="emit('confirm')"
  />
</template>
