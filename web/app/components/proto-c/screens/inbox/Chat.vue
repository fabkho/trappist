<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { byId, chat } from '~/components/proto/data'
import Avatar from '../../kit/Avatar.vue'
import { useVariantClasses } from '../../variants'

/**
 * 1:1-Chat (SPEC.md §4.4) in der Sprache von Prototyp A: eigene Blasen im
 * Akzent, fremde in surfaceLow, 78 % Maximalbreite, und die Nummernkarte als
 * einziges Karten-Element im Verlauf (docs/DESIGN.md §6).
 *
 * Dieser Rahmen zeigt zugleich den Offline-Zustand — das Band oben trägt den
 * Satz aus docs/DESIGN.md §8, damit auch er einmal gezeichnet ist.
 */
const member = byId('mia')

/**
 * The stretch that fits one screen in all three variants without a bubble
 * being cut in half: yesterday's answer, the shared number, today's two lines.
 * Mia's question and her call plan are left out — the frame shows the end of
 * the thread, and it ends on the message the inbox lists as unread.
 */
const shown = [chat[0]!, chat[2]!, chat[3]!, chat[4]!, chat[6]!, chat[7]!]

const { motifs, card, heading } = useVariantClasses()

const OFFLINE = 'Keine Verbindung. Wir versuchen es gleich noch einmal.'
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <!-- Inline-Navigation mit Gesicht -->
    <header
      class="flex shrink-0 items-center gap-sm bg-surface px-[12px] pt-[58px] pb-[10px]"
      :class="motifs.dashed ? 'border-b border-dashed border-outline' : 'border-b-[0.5px] border-outline/60'"
    >
      <span class="flex size-11 items-center justify-center text-ink"><Icon name="chevronLeft" :size="24" /></span>
      <Avatar :member="member" :size="32" />
      <p class="text-heading font-semibold text-ink" :class="heading">{{ member.short }}</p>
      <span class="ml-auto flex size-11 items-center justify-center text-ink-muted">
        <Icon name="more" :size="22" />
      </span>
    </header>

    <!-- Offline -->
    <p
      class="shrink-0 bg-surface-container px-md py-[9px] text-center text-caption text-ink-muted"
      :class="motifs.dashed ? 'border-b border-dashed border-outline' : ''"
    >
      {{ OFFLINE }}
    </p>

    <!-- Verlauf, an den unteren Rand gesetzt wie in einem gescrollten Chat -->
    <div class="flex min-h-0 flex-1 flex-col justify-end gap-sm overflow-hidden px-md py-[12px]">
      <template v-for="(bubble, i) in shown" :key="i">
        <p v-if="bubble.kind === 'day'" class="py-xs text-center text-caption text-ink-faint">
          {{ bubble.text }}
        </p>

        <div v-else-if="bubble.kind === 'msg'" class="flex" :class="bubble.mine ? 'justify-end' : 'justify-start'">
          <p
            class="max-w-[78%] rounded-bubble px-md py-[10px] text-body"
            :class="
              bubble.mine ? 'rounded-br-[4px] bg-accent text-on-accent' : 'rounded-bl-[4px] bg-surface-low text-ink'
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
              :class="motifs.dashed ? 'border border-accent text-accent' : 'bg-accent-soft text-on-accent-soft'"
            >
              <Icon name="phone" :size="20" />
            </span>
            <p class="mt-sm text-caption text-ink-muted">Nummer teilen</p>
            <p class="mt-[2px] text-body font-semibold tabular-nums text-ink">{{ bubble.number }}</p>
            <div
              class="mt-sm flex items-center justify-center gap-md pt-sm"
              :class="motifs.dashed ? 'border-t border-dashed border-outline' : 'border-t-[0.5px] border-outline/40'"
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

    <!-- Eingabe mit der einen Schnellhandlung des Chats -->
    <footer
      class="shrink-0 bg-surface px-md pt-sm pb-[30px]"
      :class="motifs.dashed ? 'border-t border-dashed border-outline' : 'border-t-[0.5px] border-outline/60'"
    >
      <button
        type="button"
        class="mb-sm flex h-[34px] items-center gap-[6px] rounded-pill px-[12px] text-caption font-medium"
        :class="
          motifs.outlinedChips
            ? 'border border-outline bg-surface-lowest text-ink'
            : 'bg-surface-low text-ink-muted'
        "
      >
        <Icon name="phone" :size="15" />
        Nummer teilen
      </button>

      <div class="flex items-end gap-sm">
        <span
          class="flex h-11 flex-1 items-center rounded-pill bg-surface-lowest px-md text-body text-ink-faint"
          :class="motifs.dashed ? 'border border-dashed border-outline' : 'border-[0.5px] border-outline'"
          >Nachricht</span
        >
        <span class="flex size-11 shrink-0 items-center justify-center rounded-pill bg-accent text-on-accent">
          <Icon name="send" :size="20" />
        </span>
      </div>
    </footer>
  </div>
</template>
