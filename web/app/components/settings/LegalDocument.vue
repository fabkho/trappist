<script setup lang="ts">
import { settings } from '~/copy/settings'
import { legalDate, type LegalDocument } from '~/content/legal'
import type { Inline } from '~/content/legal/markdown'

// One legal text (#22) as the page and the sign-up sheet draw it: the draft
// banner while it is one, the text (its own `#` title first), and "Stand:".
// Built from the parsed blocks with plain elements, never `v-html`.
// Placeholders (`[Anschrift]`) are marked, so a draft shows what is missing.
defineProps<{ document: LegalDocument }>()

const headingClass = {
  1: 'font-serif text-title font-medium text-ink italic',
  2: 'pt-md text-body font-semibold text-ink',
  3: 'pt-sm text-label font-semibold text-ink',
} as const

const key = (inlines: Inline[], index: number) => `${index}:${inlines.map((i) => i.text).join('').slice(0, 24)}`
</script>

<template>
  <article class="flex flex-col gap-sm" :data-slug="document.slug" data-testid="legal.document">
    <div
      v-if="document.draft"
      class="flex flex-col gap-xs rounded-md bg-error-soft p-card"
      role="note"
      data-testid="legal.draft"
    >
      <p class="text-label font-semibold text-ink">{{ settings.legalPage.draft }}</p>
      <p class="text-caption text-ink">{{ settings.legalPage.draftText }}</p>
    </div>

    <template v-for="(block, index) in document.blocks" :key="index">
      <component
        :is="`h${block.level + 1}`"
        v-if="block.type === 'heading'"
        :class="headingClass[block.level]"
        :data-testid="block.level === 1 ? 'legal.heading' : undefined"
      >
        <SettingsLegalInline :inlines="block.text" />
      </component>
      <p v-else-if="block.type === 'paragraph'" class="text-body text-ink-muted">
        <template v-for="(line, i) in block.lines" :key="key(line, i)">
          <br v-if="i > 0" />
          <SettingsLegalInline :inlines="line" />
        </template>
      </p>
      <ul v-else class="flex list-disc flex-col gap-xs pl-lg text-body text-ink-muted marker:text-ink-faint">
        <li v-for="(item, i) in block.items" :key="key(item, i)">
          <SettingsLegalInline :inlines="item" />
        </li>
      </ul>
    </template>

    <p class="pt-md text-caption text-ink-faint" data-testid="legal.updated">
      {{ settings.legalPage.updated(legalDate(document.updated)) }}
    </p>
  </article>
</template>
