<script setup lang="ts">
import Chip from './Chip.vue'
import Icon from './Icon.vue'
import { genres } from './data'

// Profil-Assistent, Schritt 5 von 8: die Top 3. Ein Feld steht im Fokus, eines
// zeigt den Fehlerzustand, damit beide Input-States sichtbar sind (DESIGN.md §6).
const books = [
  { n: 1, title: 'Das achte Leben', author: 'Nino Haratischwili', state: 'rest' as const },
  { n: 2, title: 'Ein wenig Leben', author: '', state: 'focus' as const },
  { n: 3, title: 'Die Mittagsfrau', author: '', state: 'error' as const },
]

const field = (state: 'rest' | 'focus' | 'error') => [
  'flex h-[46px] w-full items-center rounded-md bg-surface-lowest px-input-h text-body',
  state === 'focus'
    ? 'border-[1.5px] border-accent'
    : state === 'error'
      ? 'border-[1.5px] border-error'
      : 'border-[0.5px] border-outline',
]

const steps = [1, 2, 3, 4, 5, 6, 7, 8]
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <!-- Kopf: Fortschritt, Titel, ein Satz Erklärung. -->
    <header class="px-[20px] pt-[62px]">
      <div class="flex items-center justify-between">
        <span class="flex h-11 w-11 items-center justify-center -ml-[10px] text-ink"
          ><Icon name="chevronLeft" :size="24"
        /></span>
        <span class="text-caption tabular-nums text-ink-faint">Schritt 5 von 8</span>
      </div>

      <div class="mt-sm flex gap-[4px]" aria-label="Schritt 5 von 8">
        <span
          v-for="s in steps"
          :key="s"
          class="h-[3px] flex-1 rounded-full"
          :class="s <= 5 ? 'bg-accent' : 'bg-surface-high'"
        />
      </div>

      <h1 class="mt-lg font-serif text-title font-medium text-ink">Deine Top 3</h1>
      <p class="mt-sm text-body text-ink-muted">
        Drei Bücher, die du immer wieder empfiehlst. Sie stehen ganz oben auf deinem Profil.
      </p>
    </header>

    <!-- Inhalt scrollt unter der fixierten Aktion. -->
    <div class="flex-1 overflow-y-auto px-[20px] pt-lg pb-[40px]">
      <div v-for="book in books" :key="book.n" class="mb-lg">
        <p class="mb-[6px] text-overline font-semibold tracking-overline text-ink-faint uppercase">
          Buch {{ book.n }}
        </p>
        <div :class="field(book.state === 'focus' ? 'focus' : 'rest')">
          <span class="truncate" :class="book.title ? 'text-ink' : 'text-ink-faint'">{{
            book.title || 'Titel'
          }}</span>
          <span v-if="book.state === 'focus'" class="ml-[1px] h-[22px] w-[2px] bg-accent" />
        </div>
        <div class="mt-sm" :class="field(book.state === 'error' ? 'error' : 'rest')">
          <span class="truncate" :class="book.author ? 'text-ink' : 'text-ink-faint'">{{
            book.author || 'Autorin'
          }}</span>
        </div>
        <p v-if="book.state === 'error'" class="mt-[6px] text-caption text-error">
          Trag noch ein, wer das Buch geschrieben hat.
        </p>
      </div>

      <div class="mb-lg">
        <p class="mb-[6px] text-overline font-semibold tracking-overline text-ink-faint uppercase">Nicht meins</p>
        <div class="flex h-[76px] w-full items-start rounded-md border-[0.5px] border-outline bg-surface-lowest px-input-h py-input-v text-body">
          <span class="text-ink">Thriller mit Serienmördern, Ratgeber über Produktivität</span>
        </div>
        <p class="mt-[6px] text-caption text-ink-faint">
          Was du nie wieder lesen möchtest. Das macht die Vorschläge besser.
        </p>
      </div>

      <div>
        <p class="mb-[10px] text-overline font-semibold tracking-overline text-ink-faint uppercase">
          Lieblingsgenre
        </p>
        <div class="flex flex-wrap gap-sm">
          <Chip v-for="genre in genres" :key="genre" :selected="genre === 'Literarische Fiktion'">{{
            genre
          }}</Chip>
        </div>
      </div>
    </div>

    <!-- Primäraktion unten fixiert. -->
    <footer class="border-t-[0.5px] border-outline/60 bg-surface px-[20px] pt-md pb-[34px]">
      <button
        type="button"
        class="flex h-[50px] w-full items-center justify-center rounded-pill bg-accent text-label font-medium text-on-accent"
      >
        Weiter
      </button>
      <button type="button" class="mt-[6px] h-11 w-full text-label font-medium text-accent">Zurück</button>
    </footer>
  </div>
</template>
