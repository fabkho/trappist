<script setup lang="ts">
import { chat } from '~/copy/chat'
import { formatPhone } from './timeline'

// A shared number in the thread (#17, docs/DESIGN.md §6, the prototype's
// "Nummer teilen" card): the one card in the chat, a raised paper card like her
// messages (`surface-raised`, hairline edge, `elevation-raised`, radius `lg`). The number in `body` semibold with tabular figures,
// and two quiet actions: "Kopieren" (the E.164 form to the clipboard) and
// "Anrufen" (a `tel:` link). Hers and mine look the same; only the label says
// whose it is. A number a member who deleted her account had shared is
// cleared (`''`, #21): the card stays, saying so, without the two actions. The
// default slot takes the quote of the message it answers (r10), on top.
const props = defineProps<{ number: string; mine: boolean }>()

const shown = computed(() => formatPhone(props.number))
const copied = ref(false)
const copyFailed = ref(false)
let reset: ReturnType<typeof setTimeout> | undefined

async function copy() {
  clearTimeout(reset)
  try {
    await navigator.clipboard.writeText(props.number)
    copied.value = true
    copyFailed.value = false
  } catch {
    copyFailed.value = true
  }
  reset = setTimeout(() => {
    copied.value = false
    copyFailed.value = false
  }, 2_000)
}

onBeforeUnmount(() => clearTimeout(reset))
</script>

<template>
  <div
    class="w-full edge rounded-lg bg-surface-raised p-md text-center shadow-raised"
    data-testid="chat.phoneCard"
  >
    <slot />
    <span class="mx-auto flex size-(--size-touch) items-center justify-center rounded-pill bg-fill text-ink">
      <ChatIcon name="phone" size="sm" />
    </span>
    <p class="mt-sm text-caption text-ink-muted">{{ mine ? chat.phoneCard.mine : chat.phoneCard.label }}</p>
    <p v-if="!number" class="mt-xs text-body text-ink-faint" data-testid="chat.phoneGone">{{ chat.departed.phoneGone }}</p>
    <p v-else class="mt-xs text-body font-semibold text-ink tabular-nums select-all" data-testid="chat.phoneNumber">{{ shown }}</p>
    <div v-if="number" class="mt-sm flex items-center justify-center gap-md border-t-(length:--stroke-hairline) border-hairline pt-sm">
      <button
        type="button"
        class="flex h-(--size-touch) items-center gap-xs px-sm text-body font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent"
        data-testid="chat.phoneCopy"
        @click="copy"
      >
        <ChatIcon :name="copied ? 'check' : 'copy'" size="xs" />
        {{ copied ? chat.phoneCard.copied : chat.phoneCard.copy }}
      </button>
      <a
        :href="`tel:${number}`"
        class="flex h-(--size-touch) items-center gap-xs px-sm text-body font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent"
        data-testid="chat.phoneCall"
      >
        <ChatIcon name="phone" size="xs" />
        {{ chat.phoneCard.call }}
      </a>
    </div>
    <p v-if="copyFailed" class="mt-xs text-caption text-error" role="status" data-testid="chat.phoneCopyFailed">
      {{ chat.phoneCard.copyFailed }}
    </p>
  </div>
</template>
