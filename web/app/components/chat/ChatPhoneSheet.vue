<script setup lang="ts">
import { DrawerContent, DrawerDescription, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle } from 'vaul-vue'
import { chat } from '~/copy/chat'
import { useChatStore } from '~/stores/chat'
import { formatPhone } from './timeline'

// "Nummer teilen" (#17): a bottom sheet over the chat. Her number is never on
// her profile; the first time she shares, the sheet asks for it (stored
// privately, normalised by the database: `0151 …` → `+49151…`), then asks
// once more, with the number in front of her: "Deine Nummer wird nur in diesem
// Chat geteilt." Only "Nummer teilen" there posts it, as a card, into this one
// conversation; the card shows at once (the share is queued like a message).
// With a number stored, the sheet opens on the question, and "Andere Nummer"
// goes back to the field.
const open = defineModel<boolean>('open', { required: true })
const store = useChatStore()

type Step = 'loading' | 'enter' | 'confirm' | 'error'
const step = ref<Step>('loading')
const input = ref('')
const fieldError = ref<string | null>(null)
const loadError = ref<string | null>(null)
const busy = ref(false)

watch(open, async (isOpen) => {
  if (!isOpen) return
  fieldError.value = null
  loadError.value = null
  step.value = store.ownPhone === undefined ? 'loading' : store.ownPhone ? 'confirm' : 'enter'
  const result = await store.loadOwnPhone()
  if (!open.value) return
  if (result.error !== null) {
    loadError.value = result.error
    step.value = 'error'
    return
  }
  step.value = result.data ? 'confirm' : 'enter'
  input.value = ''
})

async function save() {
  if (busy.value) return
  if (!input.value.trim()) {
    fieldError.value = chat.phoneSheet.empty
    return
  }
  busy.value = true
  fieldError.value = null
  const result = await store.savePhone(input.value)
  busy.value = false
  if (result.error !== null) {
    fieldError.value = result.error
    return
  }
  step.value = 'confirm'
}

function change() {
  input.value = store.ownPhone ?? ''
  fieldError.value = null
  step.value = 'enter'
}

function share() {
  if (store.sharePhone()) open.value = false
}

const number = computed(() => (store.ownPhone ? formatPhone(store.ownPhone) : ''))
</script>

<template>
  <DrawerRoot v-model:open="open">
    <DrawerPortal>
      <DrawerOverlay class="fixed inset-0 z-40 bg-ink/35" />
      <DrawerContent
        class="chat-phone-sheet fixed inset-x-0 bottom-0 z-50 mx-auto max-w-(--size-max-content) rounded-t-(--radius-sheet-large) bg-surface shadow-chrome outline-none"
        data-testid="chat.phoneSheet"
        :data-step="step"
      >
        <div class="flex justify-center pt-sm pb-xs" aria-hidden="true">
          <span class="h-xs w-xl rounded-pill bg-outline" />
        </div>

        <div class="px-screen pt-sm">
          <!-- Asked for the number she has stored. -->
          <div v-if="step === 'loading'" class="py-xl" role="status">
            <DrawerTitle class="sr-only">{{ chat.phoneSheet.enterTitle }}</DrawerTitle>
            <DrawerDescription class="sr-only">{{ chat.phoneSheet.confirmText }}</DrawerDescription>
            <div class="mx-auto h-(--size-field) rounded-md bg-surface-high" />
          </div>

          <div v-else-if="step === 'error'" class="flex flex-col gap-md py-md">
            <DrawerTitle class="font-serif text-heading font-medium text-ink italic">{{ chat.phoneSheet.enterTitle }}</DrawerTitle>
            <DrawerDescription as="div"><ErrorBanner>{{ loadError }}</ErrorBanner></DrawerDescription>
            <AppButton tone="tertiary" data-testid="chat.phoneCancel" @click="open = false">{{ chat.phoneSheet.cancel }}</AppButton>
          </div>

          <!-- First time: her number, stored privately. -->
          <form v-else-if="step === 'enter'" class="flex flex-col gap-md" novalidate @submit.prevent="save">
            <DrawerTitle class="font-serif text-heading font-medium text-ink italic">{{ chat.phoneSheet.enterTitle }}</DrawerTitle>
            <DrawerDescription class="text-body text-ink-muted">{{ chat.phoneSheet.enterText }}</DrawerDescription>
            <TextField
              id="chat-phone"
              v-model="input"
              :label="chat.phoneSheet.field"
              :hint="chat.phoneSheet.fieldHint"
              :error="fieldError ?? undefined"
              error-testid="chat.phoneError"
              type="tel"
              inputmode="tel"
              autocomplete="tel"
              data-testid="chat.phoneInput"
            />
            <div class="flex flex-col gap-xs">
              <AppButton type="submit" :busy="busy" data-testid="chat.phoneNext">{{ chat.phoneSheet.next }}</AppButton>
              <AppButton tone="tertiary" data-testid="chat.phoneCancel" @click="open = false">{{ chat.phoneSheet.cancel }}</AppButton>
            </div>
          </form>

          <!-- The question, with the number in front of her. -->
          <div v-else class="flex flex-col gap-md">
            <DrawerTitle class="font-serif text-heading font-medium text-ink italic">{{ chat.phoneSheet.confirmTitle }}</DrawerTitle>
            <p class="text-body font-semibold text-ink tabular-nums" data-testid="chat.phoneConfirmNumber">{{ number }}</p>
            <DrawerDescription class="text-body text-ink-muted" data-testid="chat.phoneConfirmText">
              {{ chat.phoneSheet.confirmText }}
            </DrawerDescription>
            <div class="flex flex-col gap-xs">
              <AppButton data-testid="chat.phoneShare" @click="share">{{ chat.phoneSheet.share }}</AppButton>
              <div class="flex items-center justify-center gap-md">
                <AppButton tone="tertiary" :block="false" data-testid="chat.phoneChange" @click="change">{{ chat.phoneSheet.change }}</AppButton>
                <AppButton tone="tertiary" :block="false" data-testid="chat.phoneCancel" @click="open = false">{{ chat.phoneSheet.cancel }}</AppButton>
              </div>
            </div>
          </div>
        </div>
      </DrawerContent>
    </DrawerPortal>
  </DrawerRoot>
</template>

<style>
/* The home indicator below the last button. */
.chat-phone-sheet {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-lg));
}
</style>
