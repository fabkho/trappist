import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import * as vue from 'vue'
import UiCheckList from '../../node_modules/@fabkho/ui/app/components/ui/CheckList.vue'
import GroupMemberPicker from '~/components/group/GroupMemberPicker.vue'
import { stubs } from './stubs'

/**
 * `GroupMemberPicker` (components/group, docs/plans/groups.md, g4): a thin wrapper over the base's `UiCheckList` with the
 * members she may add. The base's own tests cover the list; here the wrapper's contract: the real list is mounted (filter, native
 * checkboxes, the count line), the minimum is said while there are fewer, the chosen faces come as a row, the ids chosen are
 * the model.
 */

;(globalThis as Record<string, unknown>).useId = vue.useId
;(globalThis as Record<string, unknown>).useAppConfig = () => ({
  ui: { text: { checkList: { filter: 'Filtern', count: '{count} ausgewählt', countMax: '{count} von {max} ausgewählt', atLeast: 'Wähle mindestens {min} aus.', none: 'Keine Treffer.' } } },
})

const options = [
  { id: 'b', name: 'Berit Brandt', avatarUrl: null },
  { id: 'c', name: 'Clara Keller', avatarUrl: null },
  { id: 'j', name: 'José Álvarez', avatarUrl: null },
]

const render = (picked: string[] = [], props: Record<string, unknown> = {}) =>
  mount(GroupMemberPicker, {
    props: { options, min: 2, max: 29, testid: 'p', modelValue: picked, 'onUpdate:modelValue': (v: string[]) => w.setProps({ modelValue: v }), ...props },
    global: { components: { ...stubs, UiCheckList } },
  })
let w: ReturnType<typeof render>

describe('the member picker', () => {
  it('lists the members she may add as native checkboxes inside one named fieldset', () => {
    w = render()
    expect(w.get('fieldset').find('legend').text()).toBe('Mitglieder')
    expect(w.findAll('input[type="checkbox"]')).toHaveLength(3)
    expect(w.text()).toContain('Berit Brandt')
  })

  it('counts what is chosen and says „Wähle mindestens 2 aus.“ until there are two', async () => {
    w = render()
    const count = w.get('[data-testid="p.count"]')
    expect(count.attributes('role')).toBe('status')
    expect(count.text()).toContain('0 von 29 ausgewählt')
    expect(count.text()).toContain('Wähle mindestens 2 aus.')
    await w.get('[data-testid="p.option.b"]').setValue(true)
    expect(w.get('[data-testid="p.count"]').text()).toContain('1 von 29 ausgewählt')
    expect(w.get('[data-testid="p.count"]').text()).toContain('Wähle mindestens 2 aus.')
    await w.get('[data-testid="p.option.c"]').setValue(true)
    expect(w.get('[data-testid="p.count"]').text()).toBe('2 von 29 ausgewählt')
    expect(w.props('modelValue')).toEqual(['b', 'c'])
  })

  it('filters on the phone without accents and never changes the choice', async () => {
    w = render(['b'])
    await w.get('[data-testid="p.filter"]').setValue('jose')
    expect(w.findAll('input[type="checkbox"]')).toHaveLength(1)
    expect(w.get('[data-testid="p.option.j"]').exists()).toBe(true)
    expect(w.get('[data-testid="p.count"]').text()).toContain('1 von 29 ausgewählt')
    await w.get('[data-testid="p.filter"]').setValue('zzz')
    expect(w.get('[data-testid="p.count"]').text()).toContain('Keine Treffer.')
    expect(w.props('modelValue')).toEqual(['b'])
  })

  it('shows the chosen faces as one named image, in the order they were ticked', async () => {
    w = render()
    expect(w.find('[data-testid="p.chosen"]').exists()).toBe(false)
    await w.get('[data-testid="p.option.c"]').setValue(true)
    await w.get('[data-testid="p.option.b"]').setValue(true)
    const stack = w.get('[data-testid="p.chosen"]')
    expect(stack.attributes('data-count')).toBe('2')
    expect(w.props('modelValue')).toEqual(['c', 'b'])
  })

  it('stops at the most: the rest are disabled, the ticked ones stay free', async () => {
    w = render(['b', 'c'], { max: 2 })
    expect(w.get('[data-testid="p.option.j"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="p.option.b"]').attributes('disabled')).toBeUndefined()
  })
})
