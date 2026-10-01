<script setup lang="ts">
import { byId } from '~/components/proto/data'
import { useVariantClasses } from '../../variants'
import MemberSheet from './MemberSheet.vue'

/**
 * The "⋯" of the profile sheet (SPEC.md §4.4): blocking and reporting are the
 * only two things it holds, both destructive, both one tap from "Abbrechen".
 * The sentence above says what blocking does before anyone taps it.
 */
const member = {
  ...byId('clara'),
  about: 'Immer auf der Suche nach B\u00fcchern, die mich wochenlang nicht loslassen.',
}

const { motifs } = useVariantClasses()
const sheetCard = 'overflow-hidden rounded-xl bg-surface-lowest shadow-chrome'
</script>

<template>
  <MemberSheet :member="member">
    <template #overlay>
      <!-- Der untere Rand sitzt so, dass die Karte das "Verbinden" des Sheets deckt. -->
      <div class="absolute inset-0 z-30 flex flex-col justify-end bg-ink/35 px-[10px] pb-[26px]">
        <div :class="[sheetCard, motifs.dashed ? 'border border-dashed border-outline' : '']">
          <p class="px-md pt-md pb-sm text-center text-caption leading-[18px] text-ink-muted">
            Wenn du {{ member.short }} blockierst, verschwindet sie von deiner Karte, und euer Chat
            endet.
          </p>
          <div class="h-px bg-outline/50" />
          <button type="button" class="flex h-[56px] w-full items-center justify-center text-body font-medium text-error">
            Blockieren
          </button>
          <div class="h-px bg-outline/50" />
          <button type="button" class="flex h-[56px] w-full items-center justify-center text-body font-medium text-error">
            Melden
          </button>
        </div>

        <div
          class="mt-sm"
          :class="[sheetCard, motifs.dashed ? 'border border-dashed border-outline' : '']"
        >
          <button type="button" class="flex h-[56px] w-full items-center justify-center text-body font-semibold text-ink">
            Abbrechen
          </button>
        </div>
      </div>
    </template>
  </MemberSheet>
</template>
