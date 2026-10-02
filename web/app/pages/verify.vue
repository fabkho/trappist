<script setup lang="ts">
import { de } from '~/copy/de'
import { useSessionStore } from '~/stores/session'

const session = useSessionStore()

// One input, not six. Six boxes break iOS autofill and paste: the keyboard's
// code suggestion fills a single field with autocomplete="one-time-code", and
// the cells below are only a drawing of it.
const code = ref('')
const input = useTemplateRef<HTMLInputElement>('codeInput')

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

// Typing the sixth digit is the submit: nobody wants to reach for a button with
// the code still in their head.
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
  <main class="screen-inset flex min-h-dvh flex-col justify-center gap-xl bg-surface">
    <header class="flex flex-col gap-sm">
      <h1 class="font-serif text-title text-ink">{{ de.verify.title }}</h1>
      <p class="text-body text-ink-muted">{{ de.verify.sentTo(session.pending?.email ?? '') }}</p>
    </header>

    <form class="flex flex-col gap-md" @submit.prevent="submit">
      <label for="verify-code" class="text-caption text-ink-muted">{{ de.verify.codeLabel }}</label>

      <div class="relative">
        <div class="flex gap-sm" aria-hidden="true">
          <span
            v-for="cell in 6"
            :key="cell"
            class="flex h-(--size-button) flex-1 items-center justify-center rounded-md border bg-surface-lowest text-heading tabular-nums text-ink"
            :class="cell - 1 === code.length ? 'border-accent' : 'border-outline'"
          >
            {{ code[cell - 1] ?? '' }}
          </span>
        </div>
        <!-- Transparent rather than hidden: the field has to stay a real,
             visible input for the keyboard's code suggestion to offer itself. -->
        <input
          id="verify-code"
          ref="codeInput"
          v-model="code"
          type="text"
          inputmode="numeric"
          autocomplete="one-time-code"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
          maxlength="6"
          class="absolute inset-0 h-full w-full bg-transparent text-center text-heading tracking-display text-transparent caret-transparent outline-none"
          data-testid="verify.code"
        />
      </div>

      <p v-if="session.error" class="text-caption text-error" data-testid="verify.error">
        {{ session.error }}
      </p>
    </form>

    <div class="flex flex-col items-center gap-sm">
      <button
        type="button"
        class="min-h-(--size-touch) text-label text-accent disabled:text-ink-faint"
        :disabled="secondsUntilResend > 0 || session.busy"
        data-testid="verify.resend"
        @click="resend"
      >
        {{ secondsUntilResend > 0 ? de.verify.resendIn(secondsUntilResend) : de.verify.resend }}
      </button>

      <button
        type="button"
        class="min-h-(--size-touch) text-label text-accent"
        data-testid="verify.changeEmail"
        @click="changeEmail"
      >
        {{ de.verify.changeEmail }}
      </button>
    </div>
  </main>
</template>
