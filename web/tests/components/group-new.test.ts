import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive } from 'vue'
import GroupNewSheet from '~/components/group/GroupNewSheet.vue'
import { stubs } from './stubs'

/**
 * „Neue Gruppe“ (components/group/GroupNewSheet.vue, docs/plans/groups.md, g4): one `UiSheet`, two steps. Since @fabkho/ui
 * v0.8.0 the way back from step 2 is the sheet's own `back` (a configurable left word: „Zurück“ where Cancel stands),
 * not a quiet button in the body — Cancel stays on step 1 and the sheet's Cancel would drop the choice. The store and the
 * base's sheet stand in for here; `tests/group-manage-store.test.ts` holds the real store to the stack.
 */

const store = reactive({
  open: true,
  step: 'who' as 'who' | 'name',
  picked: ['b', 'c'] as string[],
  title: '',
  canContinue: true,
  canCreate: false,
  error: null as string | null,
  options: [{ id: 'b', name: 'Berit Brandt', avatarUrl: null }],
  next: vi.fn(() => {
    store.step = 'name'
    return true
  }),
  back: vi.fn(() => {
    store.step = 'who'
  }),
  close: vi.fn(),
  create: vi.fn(async () => null),
})
vi.mock('~/stores/groupNew', () => ({ useGroupNewStore: () => store }))

const UiSheet = defineComponent({
  props: {
    open: Boolean,
    title: { type: String, default: '' },
    testid: { type: String, default: '' },
    cancel: { type: Boolean, default: true },
    back: { type: String, default: undefined },
    action: { type: String, default: undefined },
  },
  emits: ['update:open', 'action', 'back'],
  setup: (props, { slots, emit }) => () =>
    props.open
      ? h('section', { 'data-testid': props.testid, 'data-action': props.action ?? '' }, [
          // The left word: `back` takes Cancel's place (UiSheet's own precedence).
          props.back
            ? h('button', { type: 'button', 'data-testid': `${props.testid}.back`, onClick: () => emit('back') }, props.back)
            : props.cancel
              ? h('button', { type: 'button', 'data-testid': `${props.testid}.cancel` }, 'Abbrechen')
              : null,
          slots.default?.(),
        ])
      : null,
})
const GroupMemberPicker = defineComponent({
  props: { options: { type: Array, default: () => [] }, modelValue: { type: Array, default: () => [] } },
  setup: () => () => h('div', { 'data-testid': 'picker' }),
})
const UiField = defineComponent({
  props: { modelValue: { type: String, default: '' }, label: { type: String, default: '' } },
  setup: (props, { attrs }) => () => h('label', attrs, [props.label, h('input', { value: props.modelValue })]),
})

const render = () => mount(GroupNewSheet, { global: { components: { ...stubs, UiSheet, UiField, GroupMemberPicker } } })

beforeEach(() => {
  store.step = 'who'
  store.picked = ['b', 'c']
  store.next.mockClear()
  store.back.mockClear()
})

describe('the new group sheet', () => {
  it('opens on „Wer ist dabei?“ with Cancel at the sheet’s left', () => {
    const wrapper = render()
    expect(wrapper.get('[data-testid="groupNew.heading"]').text()).toBe('Wer ist dabei?')
    expect(wrapper.get('[data-testid="groupNew.cancel"]').text()).toBe('Abbrechen')
    expect(wrapper.find('[data-testid="groupNew.back"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="groupNew"]').attributes('data-action')).toBe('Weiter')
  })

  it('hands the left side to „Zurück“ on step 2 and keeps it out of the body', () => {
    store.step = 'name'
    const wrapper = render()
    expect(wrapper.get('[data-testid="groupNew.back"]').text()).toBe('Zurück')
    expect(wrapper.find('[data-testid="groupNew.cancel"]').exists()).toBe(false)
    // No second way back in the body: the left word is the sheet's, the body holds the heading, the field and the note.
    const body = wrapper.get('[data-testid="groupNew.nameStep"]')
    expect(body.findAll('button')).toHaveLength(0)
    expect(wrapper.get('[data-testid="groupNew"]').attributes('data-action')).toBe('Erstellen')
  })

  it('goes back to step 1 on the sheet’s back, the choice and the name staying', async () => {
    store.step = 'name'
    store.title = 'Krimi-Runde'
    const wrapper = render()
    await wrapper.get('[data-testid="groupNew.back"]').trigger('click')
    expect(store.back).toHaveBeenCalledOnce()
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="groupNew.heading"]').text()).toBe('Wer ist dabei?')
    expect(store.picked).toEqual(['b', 'c'])
    expect(store.title).toBe('Krimi-Runde')
  })

  it('takes the sheet’s action as „Weiter“ on step 1 and as „Erstellen“ on step 2', async () => {
    const wrapper = render()
    wrapper.getComponent(UiSheet).vm.$emit('action')
    await wrapper.vm.$nextTick()
    expect(store.next).toHaveBeenCalledOnce()
    expect(wrapper.get('[data-testid="groupNew"]').attributes('data-action')).toBe('Erstellen')
    wrapper.getComponent(UiSheet).vm.$emit('action')
    await wrapper.vm.$nextTick()
    expect(store.create).toHaveBeenCalledOnce()
  })
})
