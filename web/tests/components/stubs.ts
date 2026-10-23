import { defineComponent, h } from 'vue'

/**
 * What the component tests (`*.dom.test.ts`) stand in for the components Nuxt registers by itself (the base's `Ui*`, the
 * app's `MemberAvatar`, `NuxtLink`): small render functions that keep what the test reads (text, names, the slot's content,
 * a few data attributes). The component under test and the app's own children are the real files.
 */

export const NuxtLink = defineComponent({
  props: { to: { type: String, default: '' } },
  setup: (props, { slots, attrs }) => () => h('a', { href: props.to, ...attrs }, slots.default?.()),
})

export const UiIcon = defineComponent({
  props: { name: { type: String, default: '' } },
  setup: (props) => () => h('i', { 'data-icon': props.name }),
})

export const UiCover = defineComponent({
  props: { title: { type: String, default: '' }, src: { type: String, default: null }, size: { type: String, default: 'sm' } },
  setup: (props, { attrs }) => () => h('span', { 'data-cover': props.src, 'data-size': props.size, ...attrs }),
})

export const MemberAvatar = defineComponent({
  props: { memberId: { type: String, default: null }, name: { type: String, default: null }, photo: { type: String, default: null }, size: { type: String, default: 'sm' } },
  setup: (props) => () => h('span', { 'data-avatar': props.memberId ?? 'gone', 'data-name': props.name ?? '', 'data-size': props.size }),
})

export const UiAvatarStack = defineComponent({
  props: { faces: { type: Array, default: () => [] }, layout: { type: String, default: 'row' }, size: { type: String, default: 'sm' } },
  setup: (props, { slots, attrs }) => () =>
    h(
      'span',
      { role: 'img', 'data-layout': props.layout, 'data-count': props.faces.length, ...attrs },
      props.faces.map((face, index) => slots.face?.({ face, index, size: props.size })),
    ),
})

export const UiButton = defineComponent({
  inheritAttrs: false,
  props: { tone: { type: String, default: 'primary' }, disabled: Boolean },
  setup: (props, { slots, attrs }) => () => h('button', { type: 'button', 'data-tone': props.tone, disabled: props.disabled, ...attrs }, slots.default?.()),
})

/** A sheet: its title and body only while open; `update:open` is how a test closes it (Escape, Back, a swipe). */
export const UiSheet = defineComponent({
  props: { open: Boolean, title: { type: String, default: '' }, testid: { type: String, default: '' } },
  emits: ['update:open', 'action'],
  setup: (props, { slots }) => () =>
    props.open ? h('div', { role: 'dialog', 'aria-label': props.title, 'data-testid': props.testid }, [h('h2', props.title), slots.default?.()]) : null,
})

/** A confirm: the question, its text and a confirm button (`<testid>.confirm`) while open. */
export const UiConfirm = defineComponent({
  props: { open: Boolean, title: { type: String, default: '' }, text: { type: String, default: '' }, action: { type: String, default: '' }, testid: { type: String, default: '' } },
  emits: ['update:open', 'confirm'],
  setup: (props, { emit }) => () =>
    props.open
      ? h('div', { role: 'alertdialog', 'data-testid': props.testid }, [
          h('h2', props.title),
          h('p', props.text),
          h('button', { type: 'button', 'data-testid': `${props.testid}.confirm`, onClick: () => emit('confirm') }, props.action),
          h('button', { type: 'button', 'data-testid': `${props.testid}.cancel`, onClick: () => emit('update:open', false) }, 'Abbrechen'),
        ])
      : null,
})

export const UiRowGroup = defineComponent({
  setup: (_props, { slots, attrs }) => () => h('div', attrs, slots.default?.()),
})

export const UiRow = defineComponent({
  inheritAttrs: false,
  props: { label: { type: String, default: '' }, value: { type: String, default: undefined }, icon: { type: String, default: '' } },
  setup: (props, { slots, attrs }) => () =>
    h('button', { type: 'button', ...attrs }, [slots.lead?.(), h('span', props.label), props.value ? h('span', { 'data-value': '' }, props.value) : null]),
})

/** The registrations most tests need: `mount(Component, { global: { components: stubs } })`. */
export const stubs = { NuxtLink, UiIcon, UiCover, MemberAvatar, UiAvatarStack }
/** The buttons, sheets, confirms and rows, for a component that draws them. */
export const uiStubs = { ...stubs, UiButton, UiSheet, UiConfirm, UiRow, UiRowGroup }
