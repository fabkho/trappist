<script setup lang="ts">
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
//
// The field has the keyboard as soon as it shows (test round 2). iOS raises the
// keyboard only for a field focused in the tap itself, so the field must be
// there in that tap: the chat asks for her stored number when it opens
// (`loadOwnPhone`, once a session), the sheet opens straight on the right step,
// and UiSheet focuses the field marked `data-autofocus` while the opening tap is
// still being handled. "Andere Nummer" focuses it within its tap the same way.
// Only when her number was not known yet at the tap (the sheet opened on its
// placeholder) does the field get the focus later, when it comes: the desktop
// and Android show the keyboard then, iOS shows the caret and waits for a tap.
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

/** The number field, focused whenever the sheet turns to it. */
watch(step, async (now) => {
  if (now !== 'enter' || !open.value) return
  await nextTick()
  document.getElementById('chat-phone')?.focus({ preventScroll: true })
})

function change() {
  input.value = store.ownPhone ?? ''
  fieldError.value = null
  step.value = 'enter'
}

function share() {
  if (store.sharePhone()) open.value = false
}

const number = computed(() => (store.ownPhone ? formatPhone(store.ownPhone) : ''))

// The sheet's own title row says which question this is; the loading and error
// steps keep the first one, as the field is what she comes for.
const title = computed(() => (step.value === 'confirm' ? chat.phoneSheet.confirmTitle : chat.phoneSheet.enterTitle))
</script>

<template>
  <!-- Cancel is the sheet's own (`chat.phoneSheet.cancel`), so no step draws a second one.
       UiSheet puts no attributes on its panel, so the step is read from the content. -->
  <UiSheet v-model:open="open" :title="title" testid="chat.phoneSheet">
    <div class="flex flex-col gap-md" :data-step="step">
      <!-- Asked for the number she has stored. -->
      <div v-if="step === 'loading'" class="flex flex-col gap-md" role="status">
        <UiSkeleton as="div" class="h-(--size-touch) w-full rounded-md" />
        <UiSkeleton as="div" class="h-(--size-touch) w-full rounded-md" :wave="0.2" />
      </div>

      <ErrorBanner v-else-if="step === 'error'">{{ loadError }}</ErrorBanner>

      <!-- First time: her number, stored privately. -->
      <form v-else-if="step === 'enter'" class="flex flex-col gap-md" novalidate @submit.prevent="save">
        <p class="text-body text-ink-muted">{{ chat.phoneSheet.enterText }}</p>
        <UiField
          id="chat-phone"
          v-model="input"
          data-autofocus
          :label="chat.phoneSheet.field"
          :hint="chat.phoneSheet.fieldHint"
          :error="fieldError"
          error-testid="chat.phoneError"
          type="tel"
          inputmode="tel"
          autocomplete="tel"
          data-testid="chat.phoneInput"
        />
        <UiButton type="submit" block :disabled="busy" data-testid="chat.phoneNext">{{ chat.phoneSheet.next }}</UiButton>
      </form>

      <!-- The question, with the number in front of her. -->
      <template v-else>
        <p class="figures text-title text-ink" data-testid="chat.phoneConfirmNumber">{{ number }}</p>
        <p class="text-body text-ink-muted" data-testid="chat.phoneConfirmText">{{ chat.phoneSheet.confirmText }}</p>
        <div class="flex flex-col items-center gap-xs">
          <UiButton block data-testid="chat.phoneShare" @click="share">{{ chat.phoneSheet.share }}</UiButton>
          <UiButton tone="plain" size="md" data-testid="chat.phoneChange" @click="change">{{ chat.phoneSheet.change }}</UiButton>
        </div>
      </template>
    </div>
  </UiSheet>
</template>
