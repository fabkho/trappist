import { config } from '@vue/test-utils'
import { defineComponent, h } from 'vue'
import * as vue from 'vue'
import BookQuotePanel from '../../app/components/book/BookQuotePanel.vue'
import BookReadingCard from '../../app/components/book/BookReadingCard.vue'

/**
 * What a component of the app finds in a Nuxt app and a component test has to stand in for: the auto-imported Vue
 * functions, the app's own components by name (Nuxt registers them), and the base's `Ui*` parts as plain elements that
 * keep what they were given where a test can read it (the base has its own tests: `tests/ui-base.test.ts`).
 */
for (const name of ['ref', 'computed', 'watch', 'reactive', 'onMounted', 'onBeforeUnmount', 'nextTick', 'useTemplateRef', 'shallowRef'] as const) {
  ;(globalThis as Record<string, unknown>)[name] = vue[name]
}

const Cover = defineComponent({
  props: { title: String, authors: Array, src: String, size: String, decorative: Boolean },
  setup: (props) => () => h('span', { 'data-ui': 'cover', 'data-size': props.size, 'data-src': props.src ?? '' }, props.title),
})
const Icon = defineComponent({
  props: { name: String, size: Number },
  setup: (props) => () => h('i', { 'data-ui': 'icon', 'data-name': props.name }),
})
const Progress = defineComponent({
  props: { fraction: Number, label: String, valueText: String },
  setup: (props) => () =>
    h('div', { role: 'progressbar', 'aria-label': props.label, 'aria-valuenow': Math.round((props.fraction ?? 0) * 100), 'aria-valuetext': props.valueText }),
})

config.global.components = { UiCover: Cover, UiIcon: Icon, UiProgress: Progress, BookQuotePanel, BookReadingCard }
