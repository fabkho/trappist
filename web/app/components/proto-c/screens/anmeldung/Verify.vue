<script setup lang="ts">
import { computed } from 'vue'
import { de } from '~/copy/de'
import { myEmail } from '../../data'
import { useVariantClasses } from '../../variants'
import Button from '../../kit/Button.vue'
import CodeInput from '../../kit/CodeInput.vue'
import Overline from '../../kit/Overline.vue'
import AuthShell from './AuthShell.vue'

/**
 * `app/pages/verify.vue`. Two states worth drawing:
 * - `teil`: three digits in, the resend button still counting down;
 * - `falsch`: the cells cleared, the sentence GoTrue's `otp_expired` turns into
 *   (it covers both a mistyped and a stale code), resend now available.
 */
const props = withDefaults(defineProps<{ state?: 'teil' | 'falsch' }>(), { state: 'teil' })

const WRONG_CODE = 'Der Code stimmt nicht oder ist nicht mehr gültig. Fordere einen neuen an.'

const wrong = computed(() => props.state === 'falsch')
const { heading, prose } = useVariantClasses()
</script>

<template>
  <AuthShell>
    <header class="flex flex-col gap-sm">
      <h1 class="text-title font-medium text-ink" :class="heading">{{ de.verify.title }}</h1>
      <p class="text-body text-ink-muted" :class="prose">{{ de.verify.sentTo(myEmail) }}</p>
    </header>

    <div class="flex flex-col gap-sm">
      <Overline kind="field">{{ de.verify.codeLabel }}</Overline>
      <CodeInput :value="wrong ? '' : '408'" :state="wrong ? 'error' : 'focus'" />
      <p v-if="wrong" class="text-caption text-error">{{ WRONG_CODE }}</p>
    </div>

    <div class="flex flex-col items-center gap-xs">
      <Button tone="tertiary" :block="false" :disabled="!wrong">
        {{ wrong ? de.verify.resend : de.verify.resendIn(42) }}
      </Button>
      <Button tone="tertiary" :block="false">{{ de.verify.changeEmail }}</Button>
    </div>
  </AuthShell>
</template>
