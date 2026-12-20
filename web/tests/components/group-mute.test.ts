import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import ChatGroupMute from '~/components/chat/ChatGroupMute.vue'
import { stubs } from './stubs'

/**
 * The mute entry of the group's info sheet (components/chat/ChatGroupMute.vue, docs/plans/groups.md, D12): a row that says where
 * the mute stands, a sheet of four choices as native radio buttons (a choice saves at once and closes the sheet), the sentence
 * when the database says no. The chat store is stood in for; the base's sheet and rows are plain elements.
 */

const muteGroup = vi.fn<(id: string, until: string | null) => Promise<string | null>>()
vi.mock('~/stores/chat', () => ({ useChatStore: () => ({ muteGroup }) }))

const UiRowGroup = defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) })
const UiRow = defineComponent({
  props: { label: { type: String, default: '' }, value: { type: String, default: '' } },
  setup: (props, { attrs, slots }) => () => h('button', { type: 'button', ...attrs }, [slots.lead?.(), props.label, ' ', h('span', { 'data-value': '' }, props.value)]),
})
const UiSheet = defineComponent({
  props: { open: Boolean, title: { type: String, default: '' }, testid: { type: String, default: '' } },
  emits: ['update:open', 'action'],
  setup: (props, { slots }) => () => (props.open ? h('section', { 'data-testid': props.testid, 'aria-label': props.title }, slots.default?.()) : null),
})

const render = (mutedUntil: string | null, community = false) =>
  mount(ChatGroupMute, {
    props: { conversationId: 'g1', mutedUntil, community },
    global: { components: { ...stubs, UiRowGroup, UiRow, UiSheet } },
  })

beforeEach(() => muteGroup.mockReset())

describe('the mute entry', () => {
  it('calls the community\'s row „Stumm“ and says „Community“ in its sheet, keeping it apart from notifications', async () => {
    const wrapper = render(null, true)
    expect(wrapper.get('[data-testid="group.mute"]').text()).toContain('Stumm')
    await wrapper.get('[data-testid="group.mute"]').trigger('click')
    expect(wrapper.get('[data-testid="group.muteSheet"]').attributes('aria-label')).toBe('Community stumm schalten')
    expect(wrapper.get('[data-testid="group.muteNote"]').text()).toContain('Eine stumme Community')
  })

  it('draws the crossed-out bell on the mute row', () => {
    const wrapper = render(null, true)
    const svg = wrapper.get('[data-testid="group.mute"] svg')
    expect(svg.find('path').attributes('d')).toContain('M3 3l18 18')
  })

  it('says where the mute stands on its row', () => {
    expect(render(null).get('[data-testid="group.mute"]').text()).toContain('Ton an')
    expect(render('infinity').get('[data-testid="group.mute"]').text()).toContain('Immer stumm')
    expect(render(new Date(Date.now() + 3 * 86_400_000).toISOString()).get('[data-testid="group.mute"]').text()).toContain('Stumm bis')
  })

  it('opens a sheet of four radio choices, the state checked', async () => {
    const wrapper = render('infinity')
    expect(wrapper.find('[data-testid="group.muteSheet"]').exists()).toBe(false)
    await wrapper.get('[data-testid="group.mute"]').trigger('click')
    const radios = wrapper.findAll('input[type="radio"]')
    expect(radios).toHaveLength(4)
    expect(wrapper.findAll('label').map((l) => l.text())).toEqual(['8 Stunden', '1 Woche', 'Immer', 'Ton an'])
    expect(radios.map((r) => (r.element as HTMLInputElement).checked)).toEqual([false, false, true, false])
    expect(wrapper.get('fieldset legend').text()).toBe('Stumm schalten für')
  })

  it('saves a choice at once: 8 hours is a time to come, always is infinity, sound on is null; then it closes', async () => {
    muteGroup.mockResolvedValue(null)
    const wrapper = render(null)
    await wrapper.get('[data-testid="group.mute"]').trigger('click')

    await wrapper.get('[data-testid="group.mute.hours8"] input').setValue(true)
    await flushPromises()
    const [id, until] = muteGroup.mock.calls[0]!
    expect(id).toBe('g1')
    expect(new Date(until!).getTime()).toBeGreaterThan(Date.now() + 7.9 * 3_600_000)
    expect(wrapper.find('[data-testid="group.muteSheet"]').exists()).toBe(false)

    await wrapper.get('[data-testid="group.mute"]').trigger('click')
    await wrapper.get('[data-testid="group.mute.always"] input').setValue(true)
    await flushPromises()
    expect(muteGroup).toHaveBeenLastCalledWith('g1', 'infinity')

    await wrapper.setProps({ mutedUntil: 'infinity' })
    await wrapper.get('[data-testid="group.mute"]').trigger('click')
    await wrapper.get('[data-testid="group.mute.off"] input').setValue(true)
    await flushPromises()
    expect(muteGroup).toHaveBeenLastCalledWith('g1', null)
  })

  it('stays open and says why when the database says no', async () => {
    muteGroup.mockResolvedValue('Diese Gruppe gibt es nicht mehr.')
    const wrapper = render(null)
    await wrapper.get('[data-testid="group.mute"]').trigger('click')
    await wrapper.get('[data-testid="group.mute.week"] input').setValue(true)
    await flushPromises()
    expect(wrapper.find('[data-testid="group.muteSheet"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="group.muteError"]').text()).toBe('Diese Gruppe gibt es nicht mehr.')
  })
})
