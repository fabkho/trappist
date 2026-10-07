<script setup lang="ts">
import { settings } from '~/copy/settings'
import { legalDate, type LegalDocument } from '~/content/legal'
import type { Inline } from '~/content/legal/markdown'

// One legal text (#22) as the page and the sign-up sheet draw it (layout C,
// docs/design-sketches/sicherheit): "Stand: <date>" as a mono line over its own
// `#` title (large on the page, `title` in the sheet), the draft banner while it
// is one, the sections apart by a hairline with their headings in Geist, the text
// `inkMuted`. Built from the parsed blocks with plain elements, never `v-html`.
// Placeholders (`[Anschrift]`) are marked, so a draft shows what is missing.
const props = withDefaults(defineProps<{ document: LegalDocument; inSheet?: boolean }>(), { inSheet: false })

const headingClass = computed(() => ({
  1: props.inSheet ? 'text-title text-ink' : 'text-large-title text-ink',
  2: 'legal-section mt-md pt-ms text-callout font-medium text-ink',
  3: 'pt-xs text-body font-medium text-ink',
}))

const key = (inlines: Inline[], index: number) => `${index}:${inlines.map((i) => i.text).join('').slice(0, 24)}`
</script>

<template>
  <article class="flex flex-col gap-sm" :data-slug="document.slug" data-testid="legal.document">
    <p class="eyebrow" data-testid="legal.updated">{{ settings.legalPage.updated(legalDate(document.updated)) }}</p>

    <div v-if="document.draft" class="flex flex-col gap-xs rounded-md bg-error-soft p-inset" role="note" data-testid="legal.draft">
      <p class="text-body font-medium text-ink">{{ settings.legalPage.draft }}</p>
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
      <ul v-else class="flex list-disc flex-col gap-xs pl-ml text-body text-ink-muted marker:text-ink-ghost">
        <li v-for="(item, i) in block.items" :key="key(item, i)">
          <SettingsLegalInline :inlines="item" />
        </li>
      </ul>
    </template>
  </article>
</template>

<style scoped>
/* A section starts under a hairline (Libellus' groups, apart). */
.legal-section {
  border-top: var(--stroke-hairline) solid var(--color-hairline-strong);
}
</style>
