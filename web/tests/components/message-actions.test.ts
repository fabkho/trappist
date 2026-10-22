import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import UiReactionBar from '#layers/ui/app/components/ui/ReactionBar.vue'
import { messageActions } from '~/utils/messageActions'

/**
 * „Melden“ in a message's reaction bar (docs/plans/groups.md, G8, D7): only on a stored message of somebody else in a group.
 * The base's own `UiReactionBar` draws what `messageActions` hands the bubble, so this is what a member can tap.
 */

// What the base's bar asks of a Nuxt app: its words from the app config.
;(globalThis as Record<string, unknown>).useAppConfig = () => ({
  ui: {
    text: {
      chat: {
        reactions: { bar: 'Reaktionen', pick: '{name} wählen', takeBack: '{name} zurücknehmen', copy: 'Kopieren', names: {} },
        reply: { bar: 'Antworten' },
      },
    },
  },
})

const LABEL = 'Melden'
const other = { id: 'm1', mine: false, kind: 'text', senderId: 'berit', hidden: false, delivery: 'sent' }

/** The bar over a message, as the thread draws it. */
function bar(item: Partial<typeof other>, group: boolean) {
  const actions = messageActions({ ...other, ...item }, { group, reportLabel: LABEL })
  return mount(UiReactionBar, { props: { emojis: ['❤️'], current: null, actions } })
}
const report = (wrapper: ReturnType<typeof bar>) => wrapper.find('[data-testid="chat.reactionAction.report"]')

describe('„Melden“ in the reaction bar', () => {
  it('is there on a message of somebody else in a group, named for a screen reader', () => {
    const button = report(bar({}, true))
    expect(button.exists()).toBe(true)
    expect(button.attributes('aria-label')).toBe('Melden')
  })

  it('draws the base\'s flag and emits the action with its id when tapped', async () => {
    const wrapper = bar({}, true)
    await report(wrapper).trigger('click')
    expect(wrapper.emitted('action')).toEqual([['report']])
  })

  it('is not there on her own message', () => {
    expect(report(bar({ mine: true }, true)).exists()).toBe(false)
  })

  it('is not there in a 1:1 chat, which stays unreportable', () => {
    expect(report(bar({}, false)).exists()).toBe(false)
    expect(bar({}, false).find('[role="toolbar"]').exists()).toBe(true)
  })

  it('is not there on a system line, a message on its way, a member who has gone or one the Orga hid', () => {
    expect(messageActions({ ...other, kind: 'system', senderId: null }, { group: true, reportLabel: LABEL })).toEqual([])
    expect(messageActions({ ...other, id: null, delivery: 'sending' }, { group: true, reportLabel: LABEL })).toEqual([])
    expect(messageActions({ ...other, senderId: null }, { group: true, reportLabel: LABEL })).toEqual([])
    expect(messageActions({ ...other, hidden: true }, { group: true, reportLabel: LABEL })).toEqual([])
  })
})
