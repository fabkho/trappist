<script setup lang="ts">
import { computed, resolveComponent } from 'vue'
import type { Attendee } from '~/data/admin'
import { dateRange } from '~/components/orga/content/format'
import { orgaContent } from '~/copy/orga-content'
import BHero from '../kit/BHero.vue'
import BStack from '../kit/BStack.vue'
import BDateLeaf from './BDateLeaf.vue'

// A weekend as the card of design language B (b-3-orga, columns 2 and 3): the first day as a
// calendar leaf, the title in Lora italic, the dates and the place under it, and who is going
// as faces when they are known — else only how many.
const props = defineProps<{
  title: string
  startsOn: string
  endsOn: string
  location: string
  attendees: number
  faces?: Attendee[] | null
  to?: string
}>()

const NuxtLink = resolveComponent('NuxtLink')
const tag = computed(() => (props.to ? NuxtLink : 'div'))
const stack = computed(() =>
  (props.faces ?? []).map((a) => ({ memberId: a.memberId, name: a.name ?? orgaContent.unnamed, photo: a.avatarUrl })),
)
const when = computed(() => `${dateRange(props.startsOn, props.endsOn)} · ${props.location}`)
</script>

<template>
  <BHero glow="var(--color-avatar3)" class="b-weekend">
    <component :is="tag" :to="to" class="b-weekend__link">
      <span class="b-weekend__head">
        <BDateLeaf :iso="startsOn" block />
        <span class="b-weekend__id">
          <span class="b-weekend__title">{{ title }}</span>
          <span class="b-weekend__when">{{ when }}</span>
        </span>
      </span>
      <span class="b-weekend__foot">
        <BStack v-if="stack.length" :faces="stack" :max="5" />
        <span class="b-weekend__count">{{ orgaContent.weekends.attendeesCount(attendees) }}</span>
        <slot name="end" />
      </span>
    </component>
  </BHero>
</template>

<style scoped>
.b-weekend__link {
  display: block;
  color: var(--color-ink);
  text-decoration: none;
}
.b-weekend__head {
  display: flex;
  gap: var(--spacing-md);
  align-items: flex-start;
}
.b-weekend__id {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  padding-top: 2px;
}
.b-weekend__title {
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-heading);
  line-height: var(--text-heading--line-height);
  overflow-wrap: anywhere;
}
.b-weekend__when {
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
}
.b-weekend__foot {
  display: flex;
  align-items: center;
  gap: var(--spacing-rule);
  margin-top: var(--spacing-md);
}
.b-weekend__count {
  font-size: var(--text-caption);
  color: var(--color-ink-muted);
}
</style>
