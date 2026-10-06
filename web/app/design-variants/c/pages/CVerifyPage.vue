<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { de } from '~/copy/de'
import { useSessionStore } from '~/stores/session'
import CAuthFrame from '../auth/CAuthFrame.vue'
import CButton from '../ui/CButton.vue'
import CCodeInput from '../auth/CCodeInput.vue'

// Dein Code in layout C: the same way in as Anmelden (CAuthFrame) — the wall, the glow, the
// wordmark — with the screen's eyebrow, the address it went to, Libellus' six lit cells, and
// the one quiet pill that sends another code. "Andere E-Mail" is the way out at the foot.
//
// The logic is pages/verify.vue's, unchanged.
useHead({ title: de.verify.title })

const session = useSessionStore()

const code = ref('')
const input = useTemplateRef<{ focus: () => void }>('codeInput')

const RESEND_AFTER_MS = 60_000
const now = ref(Date.now())
let ticker: ReturnType<typeof setInterval> | undefined

const secondsUntilResend = computed(() => {
  const sentAt = session.pending?.sentAt ?? 0
  return Math.max(0, Math.ceil((sentAt + RESEND_AFTER_MS - now.value) / 1000))
})

onMounted(() => {
  ticker = setInterval(() => (now.value = Date.now()), 1_000)
  input.value?.focus()
})

onUnmounted(() => clearInterval(ticker))

// Typing the sixth digit is the submit: nobody wants to reach for a button with the code still
// in their head.
watch(code, async (value) => {
  const digits = value.replace(/\D/g, '').slice(0, 6)
  if (digits !== value) {
    code.value = digits
    return
  }
  if (digits.length === 6) await submit()
})

async function submit() {
  if (session.busy) return
  const signedIn = await session.verify(code.value)
  if (signedIn) {
    await navigateTo('/')
    return
  }
  // A wrong code is retyped from the mail, not corrected digit by digit.
  code.value = ''
  input.value?.focus()
}

async function resend() {
  await session.resend()
  code.value = ''
  input.value?.focus()
}

async function changeEmail() {
  session.changeEmail()
  await navigateTo('/sign-in')
}
</script>

<template>
  <CAuthFrame screen="verify">
    <div class="flex flex-col gap-sm">
      <h1 class="eyebrow" data-testid="verify.title">{{ de.verify.title }}</h1>
      <p class="text-subhead text-ink-muted" data-testid="verify.sentTo">
        {{ de.verify.sentTo(session.pending?.email ?? '') }}
      </p>
    </div>

    <form class="flex flex-col gap-sm" @submit.prevent="submit">
      <label for="verify-code" class="text-footnote text-ink-faint">{{ de.verify.codeLabel }}</label>

      <CCodeInput id="verify-code" ref="codeInput" v-model="code" :invalid="Boolean(session.error)" data-testid="verify.code" />

      <p v-if="session.error" class="text-footnote text-error" data-testid="verify.error">{{ session.error }}</p>
    </form>

    <div class="flex flex-col items-center">
      <CButton
        tone="quiet"
        size="md"
        :disabled="secondsUntilResend > 0 || session.busy"
        data-testid="verify.resend"
        @click="resend"
      >
        <span class="tabular-nums">
          {{ secondsUntilResend > 0 ? de.verify.resendIn(secondsUntilResend) : de.verify.resend }}
        </span>
      </CButton>
    </div>

    <template #footer>
      <button
        type="button"
        class="min-h-(--size-touch) px-md text-ink underline decoration-ink-ghost underline-offset-4"
        data-testid="verify.changeEmail"
        @click="changeEmail"
      >
        {{ de.verify.changeEmail }}
      </button>
    </template>
  </CAuthFrame>
</template>
