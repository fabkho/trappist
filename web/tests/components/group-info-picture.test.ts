import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import ChatGroupInfo from '~/components/chat/ChatGroupInfo.vue'
import InboxGroupFace from '~/components/inbox/InboxGroupFace.vue'
import type { GroupInfo } from '~/data/groups'
import { stubs } from './stubs'

/**
 * The picture at the top of Gruppeninfo (components/chat/ChatGroupInfo.vue): for an admin a button „Gruppenbild ändern“ that
 * opens the same chooser as the „Gruppenbild“ row; for a member it is no button. Stores and the base's pieces stood in for.
 */

let current: GroupInfo
vi.mock('~/stores/chat', () => ({ useChatStore: () => ({ me: 'me', groupOf: () => current, loadGroup: async () => null }) }))
vi.mock('~/stores/buddyRead', () => ({ useBuddyReadStore: () => ({ lists: {}, loadList: async () => undefined }) }))
vi.mock('~/stores/inbox', () => ({ useInboxStore: () => ({ conversations: [], load: async () => undefined }) }))
vi.stubGlobal('useRoute', () => ({ query: {} }))
vi.stubGlobal('useRouter', () => ({ replace: vi.fn() }))

const choose = vi.fn()
const PhotoChoose = defineComponent({ setup: (_, { expose }) => { expose({ choose }); return () => h('i') } })
const Pass = (tag = 'div') => defineComponent({ setup: (_, { slots }) => () => h(tag, slots.default?.()) })
const UiSheet = defineComponent({ props: { open: Boolean }, setup: (_, { slots }) => () => h('section', slots.default?.()) })
const UiRow = defineComponent({ props: { label: { type: String, default: '' } }, setup: (p, { attrs }) => () => h('button', { type: 'button', ...attrs }, p.label) })
const UiAvatar = defineComponent({ setup: () => () => h('span') })

const info = (canManage: boolean): GroupInfo => ({
  kind: 'group', conversationId: 'g1', name: 'Krimi-Runde', photoUrl: null, book: null, sourcePostId: null, history: 'since_join', entryClosed: false,
  createdAt: '2027-05-03T10:00:00Z', role: canManage ? 'admin' : 'member', mutedUntil: null, canManage, memberCount: 2,
  members: [{ id: 'me', name: 'Ida Beispiel' }, { id: 'mira', name: 'Mira Schmidt' }].map((m) => ({ ...m, avatarUrl: null, role: 'member' as const, joinedAt: '2027-05-03T10:00:00Z' })),
})

const render = (canManage: boolean) => {
  current = info(canManage)
  return mount(ChatGroupInfo, {
    props: { conversationId: 'g1', open: true },
    global: {
      components: { ...stubs, InboxGroupFace, UiAvatar, UiSheet, UiRow, PhotoChoose, UiRowGroup: Pass(), UiSkeleton: Pass(), ErrorBanner: Pass(), UiField: Pass(), GroupMemberPicker: Pass(), BuddyChaptersSheet: Pass(), ChatGroupMute: Pass(), UiConfirm: Pass() },
    },
  })
}

describe('the picture in Gruppeninfo', () => {
  it('is a 44 px button „Gruppenbild ändern“ for an admin and opens the chooser', async () => {
    choose.mockClear()
    const button = render(true).get('[data-testid="group.picture"]')
    expect(button.element.tagName).toBe('BUTTON')
    expect(button.attributes('aria-label')).toBe('Gruppenbild ändern')
    expect(button.classes()).toEqual(expect.arrayContaining(['min-h-11', 'min-w-11']))
    await button.trigger('click')
    expect(choose).toHaveBeenCalledTimes(1)
  })

  it('is no button for a member', () => {
    const wrapper = render(false)
    expect(wrapper.find('[data-testid="group.picture"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="group.face"]').exists()).toBe(true)
  })
})
