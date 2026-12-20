import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import ChatGroupInfo from '~/components/chat/ChatGroupInfo.vue'
import type { GroupInfo } from '~/data/groups'
import { uiStubs } from './stubs'

/**
 * Community info in `ChatGroupInfo` (docs/plans/chat-list-and-communities.md, C2; mock C3): a community shows its
 * description, the public mark, the notifications switch (`notify` from `group_info`, saved through
 * `communities.setNotify`), „Community verlassen“ and no buddy-read section or list read. A private group stays as it was.
 */

const current = { info: null as GroupInfo | null }
const setNotify = vi.fn<(id: string, notify: boolean) => Promise<string | null>>()
const loadList = vi.fn(async () => undefined)
const loadGroup = vi.fn(async () => null)

vi.mock('~/stores/chat', () => ({ useChatStore: () => ({ me: 'me', groupOf: () => current.info, loadGroup, leaveGroup: async () => null }) }))
vi.mock('~/stores/buddyRead', () => ({ useBuddyReadStore: () => ({ lists: {}, loadList }) }))
vi.mock('~/stores/communities', () => ({ useCommunitiesStore: () => ({ setNotify }) }))
vi.mock('~/stores/inbox', () => ({ useInboxStore: () => ({ conversations: [], load: async () => undefined }) }))
vi.stubGlobal('useRoute', () => ({ query: {} }))
vi.stubGlobal('useRouter', () => ({ replace: vi.fn() }))

const PromiseStub = () => defineComponent({ setup: () => () => h('div') })
const UiRow = defineComponent({
  inheritAttrs: false,
  props: { label: { type: String, default: '' }, value: { type: String, default: undefined }, disabled: Boolean },
  setup: (props, { slots, attrs }) => () =>
    h('button', { type: 'button', disabled: props.disabled, ...attrs }, [slots.lead?.(), h('span', props.label), props.value ? h('span', { 'data-value': '' }, props.value) : null]),
})
const UiSwitch = defineComponent({ props: { on: Boolean }, setup: (p) => () => h('span', { 'data-switch': String(p.on) }) })
const UiSheet = defineComponent({
  props: { open: Boolean, title: { type: String, default: '' } },
  setup: (props, { slots }) => () => (props.open ? h('section', { role: 'dialog', 'aria-label': props.title }, slots.default?.()) : null),
})
const UiConfirm = defineComponent({
  props: { open: Boolean, title: String, text: String, action: String },
  setup: (props, { slots }) => () => (props.open ? h('div', { 'data-testid': 'confirm', 'aria-label': props.title }, [h('p', props.text), h('button', props.action), slots.default?.()]) : null),
})
const ErrorBanner = defineComponent({
  inheritAttrs: false,
  setup: (_, { slots, attrs }) => () => h('p', { role: 'alert', ...attrs }, slots.default?.()),
})
const BuddyChaptersSheet = defineComponent({ props: { open: Boolean }, setup: () => () => h('div', { 'data-testid': 'buddyChaptersSheet' }) })

const info = (over: Partial<GroupInfo> = {}): GroupInfo => ({
  kind: 'group',
  conversationId: 'g1',
  name: 'Abendspaziergänge',
  photoUrl: null,
  photoPath: null,
  book: null,
  sourcePostId: null,
  history: 'all',
  entryClosed: false,
  createdAt: '2027-05-03T10:00:00Z',
  role: 'admin',
  mutedUntil: null,
  canManage: true,
  memberCount: 18,
  members: [
    { id: 'me', name: 'Lena Brandt', avatarUrl: null, role: 'member', joinedAt: '2027-05-03T10:00:00Z' },
    { id: 'mira', name: 'Mira Schmidt', avatarUrl: null, role: 'admin', joinedAt: '2027-05-03T10:00:00Z' },
  ],
  formerMembers: [],
  visibility: 'public',
  description: 'Kleine Runden nach Feierabend.',
  notify: false,
  ...over,
})

const render = (value: GroupInfo) => {
  current.info = value
  return mount(ChatGroupInfo, {
    props: { conversationId: 'g1', open: true },
    global: {
      components: {
        ...uiStubs,
        UiRow,
        UiSwitch,
        UiSheet,
        UiConfirm,
        InboxGroupFace: PromiseStub(),
        UiAvatar: PromiseStub(),
        PhotoChoose: PromiseStub(),
        UiSkeleton: PromiseStub(),
        ErrorBanner,
        UiField: PromiseStub(),
        GroupMemberPicker: PromiseStub(),
        BuddyChaptersSheet,
        ChatGroupMute: defineComponent({ props: { community: Boolean, inline: Boolean }, setup: (p) => () => h('div', { 'data-testid': 'chatGroupMute', 'data-community': String(p.community), 'data-inline': String(p.inline) }) }),
      },
    },
  })
}

beforeEach(() => {
  setNotify.mockReset()
  loadList.mockClear()
  loadGroup.mockClear()
})

describe('the member\'s community info', () => {
  it('shows the community\'s own title, description, public mark and count', async () => {
    const wrapper = render(info({ canManage: false }))
    await flushPromises()
    expect(wrapper.get('section[role="dialog"]').attributes('aria-label')).toBe('Community-Info')
    expect(wrapper.get('[data-testid="group.title"]').text()).toBe('Abendspaziergänge')
    expect(wrapper.get('[data-testid="group.description"]').text()).toBe('Kleine Runden nach Feierabend.')
    const meta = wrapper.get('[data-testid="group.meta"]')
    expect(meta.text()).toContain('Community · 18 Mitglieder')
    expect(meta.find('[data-testid="group.publicMark"]').attributes('aria-label')).toBe('Öffentlich')
    expect(wrapper.get('[data-testid="group.leave"]').text()).toContain('Community verlassen')
    expect(wrapper.find('[data-testid="group.footnote"]').exists()).toBe(false)
  })

  it('hides every buddy-read section, does not read the buddy list and does not open the chapter sheet', async () => {
    const wrapper = render(info({ canManage: true }))
    await flushPromises()
    expect(loadList).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="group.buddy"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="group.buddyNew"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="buddyChaptersSheet"]').exists()).toBe(false)
  })

  it('binds the notifications switch to notify, saves the next value through communities.setNotify and keeps it on success', async () => {
    setNotify.mockResolvedValue(null)
    const wrapper = render(info({ notify: false }))
    await flushPromises()
    const row = wrapper.get('[data-testid="group.notify"]')
    expect(row.attributes('role')).toBe('switch')
    expect(row.attributes('aria-checked')).toBe('false')
    expect(wrapper.get('[data-testid="group.notifyNote"]').text()).toContain('Schalte Benachrichtigungen ein')
    await row.trigger('click')
    await flushPromises()
    expect(setNotify).toHaveBeenCalledWith('g1', true)
    expect(wrapper.get('[data-testid="group.notify"]').attributes('aria-checked')).toBe('true')
    expect(wrapper.find('[data-testid="group.actionError"]').exists()).toBe(false)
  })

  it('puts the switch back and shows the refusal when setNotify fails', async () => {
    setNotify.mockResolvedValue('Diese Community gibt es nicht mehr.')
    const wrapper = render(info({ notify: false }))
    await flushPromises()
    await wrapper.get('[data-testid="group.notify"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="group.notify"]').attributes('aria-checked')).toBe('false')
    expect(wrapper.get('[data-testid="group.actionError"]').text()).toBe('Diese Community gibt es nicht mehr.')
  })

  it('asks „Community verlassen?“ before leaving', async () => {
    const wrapper = render(info())
    await flushPromises()
    await wrapper.get('[data-testid="group.leave"]').trigger('click')
    const confirm = wrapper.get('[data-testid="confirm"]')
    expect(confirm.attributes('aria-label')).toBe('Community verlassen?')
    expect(confirm.text()).toContain('Du siehst die Community danach nicht mehr.')
  })

  it('groups the notifications switch and the mute row in one settings card, with the help sentence below both', async () => {
    const wrapper = render(info())
    await flushPromises()
    const settings = wrapper.get('[data-testid="group.communitySettings"]')
    expect(settings.find('[data-testid="group.notify"]').exists()).toBe(true)
    expect(settings.find('[data-testid="chatGroupMute"]').exists()).toBe(true)
    const mute = settings.get('[data-testid="chatGroupMute"]')
    expect(mute.attributes('data-community')).toBe('true')
    expect(mute.attributes('data-inline')).toBe('true')
    const html = settings.html()
    expect(html.indexOf('group.notify')).toBeLessThan(html.indexOf('chatGroupMute'))
    expect(html.indexOf('chatGroupMute')).toBeLessThan(html.indexOf('group.notifyNote'))
  })

  it('shows a short roster preview with „Alle N Mitglieder“ unfolding the rest without pushing settings down', async () => {
    const many = ['me', 'a', 'b', 'c', 'd'].map((id, i) => ({
      id,
      name: `Mitglied ${i}`,
      avatarUrl: null,
      role: id === 'me' ? ('member' as const) : ('member' as const),
      joinedAt: '2027-05-03T10:00:00Z',
    }))
    const wrapper = render(info({ memberCount: 18, members: many }))
    await flushPromises()
    expect(wrapper.findAll('[data-testid="group.member"]')).toHaveLength(3)
    const all = wrapper.get('[data-testid="group.allMembers"]')
    expect(all.text()).toContain('Alle 18 Mitglieder')
    expect(all.attributes('aria-expanded')).toBe('false')
    await all.trigger('click')
    expect(wrapper.findAll('[data-testid="group.member"]')).toHaveLength(5)
    expect(wrapper.get('[data-testid="group.allMembers"]').text()).toContain('Weniger anzeigen')
    expect(wrapper.get('[data-testid="group.allMembers"]').attributes('aria-expanded')).toBe('true')
    await wrapper.get('[data-testid="group.allMembers"]').trigger('click')
    expect(wrapper.findAll('[data-testid="group.member"]')).toHaveLength(3)
  })

  it('offers „Mitglieder hinzufügen“ up to the 200-member community cap, not the private 30', async () => {
    const wrapper = render(info({ memberCount: 30, canManage: true }))
    await flushPromises()
    expect(wrapper.find('[data-testid="group.add"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="group.full"]').exists()).toBe(false)
  })
})

describe('a private group\'s info stays as it was', () => {
  it('says Gruppe, has no description or notify switch, loads buddy reads and keeps its leave wording', async () => {
    const wrapper = render(info({ visibility: 'private', description: null, notify: true, name: 'Krimi-Runde', memberCount: 4 }))
    await flushPromises()
    expect(wrapper.get('section[role="dialog"]').attributes('aria-label')).toBe('Gruppe')
    expect(wrapper.find('[data-testid="group.description"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="group.notify"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="group.publicMark"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="group.meta"]').text()).toBe('Gruppe · 4 Mitglieder')
    expect(wrapper.get('[data-testid="group.leave"]').text()).toContain('Gruppe verlassen')
    expect(wrapper.find('[data-testid="group.buddy"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="buddyChaptersSheet"]').exists()).toBe(true)
    expect(loadList).toHaveBeenCalledWith('g1')
    expect(wrapper.get('[data-testid="chatGroupMute"]').attributes('data-community')).toBe('false')
    expect(wrapper.get('[data-testid="chatGroupMute"]').attributes('data-inline')).toBe('false')
  })
})
