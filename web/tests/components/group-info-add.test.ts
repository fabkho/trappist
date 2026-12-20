import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import ChatGroupInfo from '~/components/chat/ChatGroupInfo.vue'
import type { GroupInfo } from '~/data/groups'
import { uiStubs } from './stubs'

/**
 * „Mitglieder hinzufügen“ in Gruppeninfo (components/chat/ChatGroupInfo.vue): the sheet reads `addable_members()` when it opens,
 * shows loading and a retryable error, leaves out the members already in the group and passes the room left as the picker's max.
 */

const current: GroupInfo = {
  kind: 'group',
  conversationId: 'g1',
  name: 'Krimi-Runde',
  photoUrl: null,
  book: null,
  sourcePostId: null,
  history: 'since_join',
  entryClosed: false,
  createdAt: '2027-05-03T10:00:00Z',
  role: 'admin',
  mutedUntil: null,
  canManage: true,
  memberCount: 3,
  members: ['me', 'mira', 'lena'].map((id, i) => ({ id, name: id, avatarUrl: null, role: i === 0 ? ('admin' as const) : ('member' as const), joinedAt: '2027-05-03T10:00:00Z' })),
  formerMembers: [],
}

vi.mock('~/stores/chat', () => ({ useChatStore: () => ({ me: 'me', groupOf: () => current, loadGroup: async () => null, addGroupMembers: async () => null }) }))
vi.mock('~/stores/buddyRead', () => ({ useBuddyReadStore: () => ({ lists: {}, loadList: async () => undefined }) }))
vi.mock('~/stores/inbox', () => ({ useInboxStore: () => ({ conversations: [], load: async () => undefined }) }))
vi.stubGlobal('useRoute', () => ({ query: {} }))
vi.stubGlobal('useRouter', () => ({ replace: vi.fn() }))

const Pass = () => defineComponent({ setup: (_, { slots, attrs }) => () => h('div', attrs, slots.default?.()) })
const UiSheet = defineComponent({ props: { open: Boolean }, setup: (_, { slots }) => () => h('section', slots.default?.()) })
const UiRow = defineComponent({
  inheritAttrs: false,
  props: { label: { type: String, default: '' } },
  setup: (p, { attrs }) => () => h('button', { type: 'button', ...attrs }, p.label),
})
const ErrorBanner = defineComponent({
  inheritAttrs: false,
  setup: (_, { slots, attrs }) => () => h('p', { role: 'alert', ...attrs }, slots.default?.()),
})
const GroupMemberPicker = defineComponent({
  inheritAttrs: false,
  props: { testid: { type: String, default: 'groupPicker' }, options: { type: Array, default: () => [] }, modelValue: { type: Array, default: () => [] }, min: Number, max: Number },
  setup: (props, { attrs }) => () =>
    h('div', {
      ...attrs,
      'data-testid': props.testid,
      'data-options': (props.options as Array<{ id: string; avatarUrl: string | null }>).map((o) => `${o.id}:${o.avatarUrl}`).join(','),
      'data-max': props.max,
    }),
})

const rows = [
  { id: 'b', name: 'Berit Brandt', avatar_path: null, updated_at: '2027-05-03T10:00:00Z' },
  { id: 'c', name: 'Clara Keller', avatar_path: null, updated_at: '2027-05-03T10:00:00Z' },
  { id: 'stranger', name: 'Stefan Fremd', avatar_path: null, updated_at: '2027-05-03T10:00:00Z' },
  { id: 'me', name: 'Ida Beispiel', avatar_path: null, updated_at: '2027-05-03T10:00:00Z' },
  { id: 'mira', name: 'Mira Schmidt', avatar_path: null, updated_at: '2027-05-03T10:00:00Z' },
]

const render = () =>
  mount(ChatGroupInfo, {
    props: { conversationId: 'g1', open: true },
    global: {
      components: {
        ...uiStubs,
        UiSheet,
        UiRow,
        InboxGroupFace: Pass(),
        UiAvatar: Pass(),
        PhotoChoose: Pass(),
        UiSkeleton: Pass(),
        ErrorBanner,
        UiField: Pass(),
        GroupMemberPicker,
        BuddyChaptersSheet: Pass(),
        ChatGroupMute: Pass(),
      },
    },
  })

describe('the add-members sheet in Gruppeninfo', () => {
  it('shows loading, then everyone she may add who is not in the group, with the room left as max', async () => {
    let resolveRows: (value: unknown) => void = () => undefined
    const rpc = vi.fn(
      (name: string) =>
        new Promise((resolve) => {
          if (name !== 'addable_members') throw new Error(name)
          resolveRows = resolve
        }),
    )
    vi.stubGlobal('useBackend', () => ({ rpc }))
    const wrapper = render()
    await wrapper.get('[data-testid="group.add"]').trigger('click')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="group.addLoading"]').text()).toContain('geladen')
    expect(wrapper.find('[data-testid="group.addPicker"]').exists()).toBe(false)

    resolveRows({ data: rows, error: null })
    await flushPromises()
    const picker = wrapper.get('[data-testid="group.addPicker"]')
    expect(picker.attributes('data-options')).toBe('b:null,c:null,stranger:null')
    expect(picker.attributes('data-max')).toBe('27')
  })

  it('shows a refusal with a retry that reads the list again', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: { message: 'boom', code: 'XX000' } })
      .mockResolvedValueOnce({ data: rows, error: null })
    vi.stubGlobal('useBackend', () => ({ rpc }))
    const wrapper = render()
    await wrapper.get('[data-testid="group.add"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="group.addLoadFailed"]').text()).toContain('Erneut laden')
    expect(wrapper.find('[data-testid="group.addPicker"]').exists()).toBe(false)

    await wrapper.get('[data-testid="group.addRetry"]').trigger('click')
    await flushPromises()
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(wrapper.get('[data-testid="group.addPicker"]').attributes('data-options')).toBe('b:null,c:null,stranger:null')
  })
})
