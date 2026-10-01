<script setup lang="ts">
import Avatar from './Avatar.vue'
import Icon from './Icon.vue'
import { byId, chat } from './data'
import { useStilClasses } from './stil'

// Chat: Blasen nach DESIGN.md §6 (eigene in accent, fremde in surfaceLow, 78 %
// Maximalbreite) und die Nummernkarte als einziges Card-Element im Verlauf.
const member = byId('mia')

const { brief, card, heading } = useStilClasses()
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <!-- Inline-Navigation -->
    <header
      class="flex items-center gap-sm border-b-[0.5px] border-outline/60 bg-surface px-[12px] pt-[58px] pb-[10px]"
    >
      <span class="flex size-11 items-center justify-center text-ink"><Icon name="chevronLeft" :size="24" /></span>
      <Avatar :member="member" :size="32" />
      <p class="text-heading font-semibold text-ink" :class="heading">{{ member.short }}</p>
      <span class="ml-auto flex size-11 items-center justify-center text-ink-muted"
        ><Icon name="more" :size="22"
      /></span>
    </header>

    <!-- Verlauf -->
    <div class="flex flex-1 flex-col gap-sm overflow-y-auto px-md py-md">
      <template v-for="(bubble, i) in chat" :key="i">
        <p v-if="bubble.kind === 'day'" class="py-sm text-center text-caption text-ink-faint">
          {{ bubble.text }}
        </p>

        <div
          v-else-if="bubble.kind === 'msg'"
          class="flex"
          :class="bubble.mine ? 'justify-end' : 'justify-start'"
        >
          <p
            class="max-w-[78%] px-md py-[10px] text-body"
            :class="
              bubble.mine
                ? 'rounded-bubble rounded-br-[4px] bg-accent text-on-accent'
                : 'rounded-bubble rounded-bl-[4px] bg-surface-low text-ink'
            "
          >
            {{ bubble.text }}
          </p>
        </div>

        <!-- Nummer teilen -->
        <div v-else class="flex" :class="bubble.mine ? 'justify-end' : 'justify-start'">
          <div class="w-[78%] p-card text-center" :class="card">
            <span
              class="mx-auto flex size-11 items-center justify-center rounded-pill"
              :class="brief ? 'border border-accent text-accent' : 'bg-accent-soft text-on-accent-soft'"
            >
              <Icon name="phone" :size="20" />
            </span>
            <p class="mt-sm text-caption text-ink-muted">Nummer teilen</p>
            <p
              class="mt-[2px] text-body font-semibold tabular-nums"
              :class="brief ? 'text-accent' : 'text-ink'"
            >
              {{ bubble.number }}
            </p>
            <div
              class="mt-sm flex items-center justify-center gap-md pt-sm"
              :class="brief ? 'border-t border-dashed border-outline' : 'border-t-[0.5px] border-outline/40'"
            >
              <button type="button" class="flex h-11 items-center gap-[6px] px-sm text-label font-medium text-accent">
                <Icon name="copy" :size="18" />
                Kopieren
              </button>
              <button type="button" class="flex h-11 items-center gap-[6px] px-sm text-label font-medium text-accent">
                <Icon name="phone" :size="18" />
                Anrufen
              </button>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- Eingabe -->
    <footer class="flex items-end gap-sm border-t-[0.5px] border-outline/60 bg-surface px-md pt-sm pb-[30px]">
      <span class="flex size-11 shrink-0 items-center justify-center rounded-pill text-ink-muted">
        <Icon name="plus" :size="22" />
      </span>
      <span
        class="flex h-11 flex-1 items-center rounded-pill border-[0.5px] border-outline bg-surface-lowest px-md text-body text-ink-faint"
        >Nachricht</span
      >
      <span class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-accent text-on-accent">
        <Icon name="send" :size="20" />
      </span>
    </footer>
  </div>
</template>
