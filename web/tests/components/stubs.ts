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

/** The registrations most tests need: `mount(Component, { global: { components: stubs } })`. */
export const stubs = { NuxtLink, UiIcon, UiCover, MemberAvatar, UiAvatarStack }
