import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive } from 'vue'
import type { CommunityRow as Row } from '~/data/communities'
import { uiStubs } from './stubs'
import { communityGlobeDotKey } from '~/composables/useCommunityGlobeDot'

/**
 * The community screens (docs/plans/chat-list-and-communities.md, C2; mocks C1/C2): `/communities` discovery (joined
 * first, folded search, row targets, loading/error/retry, create button, Back to `/friends`, shell gate, focus and
 * `group.changed` reload) and `/communities/<id>` preview (public fields, Beitreten, refusal wording, joined redirect).
 * The pages, `CommunityRow` and `CommunityPreview` are the real files; the stores and the base's parts stand in.
 */

const mocks = vi.hoisted(() => ({
  discovery: null as unknown as Record<string, unknown>,
  preview: null as unknown as Record<string, unknown>,
  communityNew: null as unknown as {
    open: boolean
    title: string
    description: string
    picked: string[]
    busy: boolean
    error: string | null
    photo: Blob | null
    photoUrl: string | null
    options: Array<{ id: string; name: string; avatarUrl: string | null }>
    optionsLoading: boolean
    optionsError: string | null
    maxPicked: number
    canCreate: boolean
    reload: ReturnType<typeof vi.fn>
    setPhoto: ReturnType<typeof vi.fn>
    create: ReturnType<typeof vi.fn>
    hide: ReturnType<typeof vi.fn>
    show: ReturnType<typeof vi.fn>
  },
  profile: { profile: { id: 'me' }, isComplete: true },
  session: { user: { id: 'me' } },
  realtime: null as unknown as Record<string, unknown>,
}))
vi.mock('~/stores/communities', () => ({ useCommunitiesStore: () => mocks.discovery ?? mocks.preview }))
vi.mock('~/stores/communityNew', () => ({ useCommunityNewStore: () => mocks.communityNew }))
vi.mock('~/stores/profile', () => ({ useProfileStore: () => mocks.profile }))
vi.mock('~/stores/session', () => ({ useSessionStore: () => mocks.session }))
vi.mock('~/stores/realtime', () => ({ useRealtimeStore: () => mocks.realtime }))

const navigateTo = vi.fn()
const push = vi.fn()
let pageMeta: Record<string, unknown> | null = null
const replace = vi.fn()

const row = (over: Partial<Row> = {}): Row => ({
  conversationId: 'c1',
  title: 'Abendspaziergänge',
  description: 'Kleine Runden nach Feierabend',
  photoPath: null,
  photoUrl: null,
  memberCount: 18,
  createdAt: '2027-06-01T10:00:00Z',
  lastMessageAt: '2027-06-02T11:30:00Z',
  joined: true,
  ...over,
})

function makeDiscovery(over: Record<string, unknown> = {}) {
  const store = reactive({
    items: [] as Row[],
    status: 'ready',
    error: null as string | null,
    actionError: null as string | null,
    load: vi.fn(async () => undefined),
    reload: vi.fn(async () => undefined),
    join: vi.fn(async () => null),
    preview: vi.fn(async () => ({ data: null, error: null })),
    ...over,
  })
  mocks.discovery = store as unknown as Record<string, unknown>
  return store
}

function makeRealtime() {
  const handlers: Record<string, (event: unknown) => void> = {}
  const realtime = {
    on: vi.fn((type: string, handler: (event: unknown) => void) => {
      handlers[type] = handler
      return () => undefined
    }),
    handlers,
  }
  mocks.realtime = realtime as unknown as Record<string, unknown>
  return realtime
}

const passthrough = (tag = 'div') =>
  defineComponent({ inheritAttrs: false, setup: (_, { slots, attrs }) => () => h(tag, attrs, slots.default?.()) })
const UiTopBar = defineComponent({
  props: { title: String, backLabel: String, backTestid: { type: String, default: '' } },
  emits: ['back'],
  setup: (p, { emit }) => () =>
    h('header', [
      h('h1', p.title),
      h('button', { type: 'button', 'data-testid': p.backTestid, 'aria-label': p.backLabel, onClick: () => emit('back') }, p.backLabel),
    ]),
})
const UiRoundButton = defineComponent({
  inheritAttrs: false,
  props: { icon: String, label: { type: String, default: '' } },
  emits: ['click'],
  setup: (p, { emit, attrs }) => () =>
    h('button', { type: 'button', 'aria-label': p.label, ...attrs, onClick: () => emit('click') }, p.label),
})
const SheetStub = defineComponent({
  props: { open: Boolean, title: { type: String, default: '' }, testid: { type: String, default: '' }, action: String, cancel: { type: Boolean, default: true } },
  emits: ['update:open', 'action'],
  setup: (p, { emit, slots }) => () =>
    p.open
      ? h('div', { role: 'dialog', 'aria-label': p.title, 'data-testid': p.testid }, [
          h('h2', p.title),
          p.action ? h('button', { type: 'button', 'data-testid': `${p.testid}.action`, onClick: () => emit('action') }, p.action) : null,
          h('button', { type: 'button', 'data-testid': `${p.testid}.scrim`, onClick: () => emit('update:open', false) }, 'scrim'),
          slots.default?.(),
        ])
      : null,
})
const ShellGate = defineComponent({
  props: { kind: String },
  setup: (p, { slots }) => () => h('div', { 'data-testid': 'shellGate', 'data-kind': p.kind }, slots.default?.()),
})
const UiSkeleton = defineComponent({ props: { wave: Number }, setup: () => () => h('div') })
const ErrorBanner = passthrough('p')
const InboxGroupFace = defineComponent({ props: { title: String, photoUrl: String }, setup: (p) => () => h('span', { 'data-face': p.title }) })
const UiField = passthrough('div')
const UiTextArea = passthrough('div')
const GroupMemberPicker = passthrough('div')
const PhotoChoose = passthrough('i')

const ui = () => ({
  ...uiStubs,
  UiSheet: SheetStub,
  UiRoundButton,
  UiTopBar,
  ShellGate,
  UiSkeleton,
  ErrorBanner,
  InboxGroupFace,
  UiField,
  UiTextArea,
  GroupMemberPicker,
  PhotoChoose,
})

async function screenDiscovery(over: Record<string, unknown> = {}) {
  const store = makeDiscovery(over)
  makeRealtime()
  pageMeta = null
  vi.stubGlobal('definePageMeta', (meta: Record<string, unknown>) => (pageMeta = meta))
  vi.stubGlobal('useHead', () => undefined)
  vi.stubGlobal('navigateTo', navigateTo)
  vi.stubGlobal('useRoute', () => ({}))
  vi.stubGlobal('useRouter', () => ({ push, replace }))
  const Page = (await import('~/pages/communities/index.vue')).default
  const wrapper = mount(Page, {
    global: {
      components: {
        ...ui(),
        UiEmptyState: passthrough('div'),
      },
    },
  })
  await wrapper.vm.$nextTick()
  return { wrapper, store }
}

beforeEach(() => {
  navigateTo.mockReset()
  push.mockReset()
  replace.mockReset()
  const communityNew = reactive({
    open: false,
    title: '',
    description: '',
    picked: [] as string[],
    busy: false,
    error: null as string | null,
    photo: null as Blob | null,
    photoUrl: null as string | null,
    options: [] as Array<{ id: string; name: string; avatarUrl: string | null }>,
    optionsLoading: false,
    optionsError: null as string | null,
    maxPicked: 199,
    get canCreate() {
      return false
    },
    reload: vi.fn(),
    setPhoto: vi.fn(),
    create: vi.fn(async (): Promise<string | null> => null),
    hide: vi.fn(),
    show: vi.fn(),
  })
  communityNew.show.mockImplementation(() => {
    communityNew.open = true
  })
  mocks.communityNew = communityNew
  mocks.profile = { profile: { id: 'me' }, isComplete: true }
  mocks.session = { user: { id: 'me' } }
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the communities discovery page', () => {
  it('marks Communities as visited for the member on this device', async () => {
    localStorage.removeItem(communityGlobeDotKey('me'))
    await screenDiscovery()
    expect(localStorage.getItem(communityGlobeDotKey('me'))).toBe('1')
  })

  it('renders joined communities first and the others under Entdecken, in the store\'s order, with their marks', async () => {
    const { wrapper } = await screenDiscovery({
      items: [
        row({ conversationId: 'c1', title: 'Abendspaziergänge', joined: true }),
        row({ conversationId: 'c2', title: 'Offenes Atelier', joined: true, description: 'Was gerade auf dem Tisch liegt', memberCount: 31 }),
        row({ conversationId: 'c3', title: 'Stadtfenster', joined: false, description: 'Kleine Entdeckungen ums Eck', memberCount: 42 }),
        row({ conversationId: 'c4', title: 'Grün am Fenster', joined: false, description: 'Ableger und Tipps für die Fensterbank', memberCount: 24 }),
      ],
    })
    expect(wrapper.get('[data-testid="communities.joined"]').text()).toContain('Deine Communities')
    const joined = wrapper.findAll('[data-testid="communities.joined"] [data-testid="communities.row"]')
    expect(joined.map((r) => r.get('[data-testid="communities.rowTitle"]').text())).toEqual(['Abendspaziergänge', 'Offenes Atelier'])
    expect(joined[0]!.get('[data-testid="communities.rowState"]').text()).toBe('Dabei')
    expect(joined[0]!.get('[data-testid="communities.rowCount"]').text()).toBe('18 Mitglieder')
    expect(joined[0]!.get('[data-testid="communities.rowPublicMark"]').attributes('aria-label')).toBe('Öffentlich')
    const others = wrapper.findAll('[data-testid="communities.discover"] [data-testid="communities.row"]')
    expect(others.map((r) => r.get('[data-testid="communities.rowTitle"]').text())).toEqual(['Stadtfenster', 'Grün am Fenster'])
    expect(others[0]!.find('[data-testid="communities.rowState"]').exists()).toBe(false)
    expect(others[0]!.get('[data-testid="communities.rowJoin"]').text()).toBe('Beitreten')
    expect(others[0]!.get('[data-testid="communities.rowDescription"]').text()).toBe('Kleine Entdeckungen ums Eck')
    expect(wrapper.get('[data-testid="communities.discover"]').text()).toContain('Entdecken')
  })

  it('filters locally by folded title or description, says when nothing matches and clears again', async () => {
    const { wrapper } = await screenDiscovery({
      items: [
        row({ conversationId: 'c1', title: 'Abendspaziergänge', description: 'Kleine Runden nach Feierabend', joined: true }),
        row({ conversationId: 'c4', title: 'Grün am Fenster', description: 'Ableger und Tipps für die Fensterbank', joined: false }),
      ],
    })
    const search = wrapper.get('[data-testid="communities.search"]')
    expect(search.attributes('placeholder')).toBe('Community suchen')
    await search.setValue('FEIERABEND')
    expect(wrapper.findAll('[data-testid="communities.row"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="communities.rowTitle"]').text()).toBe('Abendspaziergänge')

    await search.setValue('fensterbank')
    expect(wrapper.findAll('[data-testid="communities.row"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="communities.rowTitle"]').text()).toBe('Grün am Fenster')

    await search.setValue('zzz')
    expect(wrapper.find('[data-testid="communities.row"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communities.searchNone"]').text()).toBe('Keine Community gefunden')

    await wrapper.get('[data-testid="communities.searchClear"]').trigger('click')
    expect(wrapper.findAll('[data-testid="communities.row"]')).toHaveLength(2)
  })

  it('opens the chat for a joined community and the preview for a non-joined one', async () => {
    const { wrapper } = await screenDiscovery({
      items: [row({ conversationId: 'c1', joined: true }), row({ conversationId: 'c3', title: 'Stadtfenster', joined: false })],
    })
    await wrapper.get('[data-testid="communities.row"][data-conversation-id="c1"] button').trigger('click')
    expect(push).toHaveBeenCalledWith('/friends/c1')
    await wrapper.get('[data-testid="communities.row"][data-conversation-id="c3"] button').trigger('click')
    expect(push).toHaveBeenLastCalledWith('/communities/c3')
  })

  it('quick-joins from the outlined Beitreten row pill without opening the preview', async () => {
    const { wrapper, store } = await screenDiscovery({
      items: [row({ conversationId: 'c3', title: 'Stadtfenster', joined: false })],
    })
    await wrapper.get('[data-testid="communities.row"][data-conversation-id="c3"] [data-testid="communities.rowJoin"]').trigger('click')
    expect(store.join).toHaveBeenCalledWith('c3')
    expect(push).not.toHaveBeenCalled()
  })

  it('has no tab bar chrome, offers the larger title and uses the plain pushed-screen layout', async () => {
    const { wrapper } = await screenDiscovery({ items: [row()] })
    expect(pageMeta?.layout).toBe('plain')
    expect(wrapper.get('[data-testid="communities.title"]').text()).toBe('Communities')
    expect(wrapper.find('[data-testid="tabs.bar"]').exists()).toBe(false)
  })

  it('shows loading, then an error with retry', async () => {
    const loading = await screenDiscovery({ status: 'loading', items: [], load: vi.fn(async () => undefined) })
    expect(loading.wrapper.get('[data-testid="communities.loading"]').attributes('aria-label')).toBe('Communities werden geladen')
    loading.wrapper.unmount()

    const failed = await screenDiscovery({ status: 'error', error: 'Da ist etwas schiefgegangen.', items: [] })
    expect(failed.wrapper.get('[data-testid="communities.error"]').text()).toBe('Da ist etwas schiefgegangen.')
    await failed.wrapper.get('[data-testid="communities.retry"]').trigger('click')
    expect(failed.store.reload).toHaveBeenCalledOnce()
  })

  it('reads on open, opens the create sheet and wires focus and group.changed to read again', async () => {
    const { wrapper, store } = await screenDiscovery({ items: [row()] })
    expect(store.load).toHaveBeenCalledOnce()
    const realtime = mocks.realtime as unknown as { handlers: Record<string, (event: unknown) => void> }
    expect(typeof realtime.handlers['group.changed']).toBe('function')
    realtime.handlers['group.changed']!({ type: 'group.changed', conversationId: 'c1' })
    expect(store.reload).toHaveBeenCalled()
    store.load.mockClear()
    document.dispatchEvent(new Event('visibilitychange'))
    expect(store.load).toHaveBeenCalled()

    await wrapper.get('[data-testid="communities.create"]').trigger('click')
    expect(mocks.communityNew.show).toHaveBeenCalledOnce()
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="communityNew"]').text()).toContain('Neue Community')
  })

  it('goes back to Friends from the top bar and sits behind the profile gate', async () => {
    const { wrapper } = await screenDiscovery({ items: [row()] })
    expect(wrapper.get('[data-testid="shellGate"]').attributes('data-kind')).toBe('inbox')
    expect(wrapper.get('[data-testid="communities.back"]').attributes('aria-label')).toBe('Zurück zu Friends')
    await wrapper.get('[data-testid="communities.back"]').trigger('click')
    expect(navigateTo).toHaveBeenCalledWith('/friends')
  })
})

async function screenPreview(preview = vi.fn(async () => ({ data: row({ joined: false }), error: null })), id = 'c1') {
  const store = makeDiscovery({
    items: [row({ conversationId: 'c1', joined: true }), row({ conversationId: 'c3', title: 'Stadtfenster', joined: false })],
    preview,
    join: vi.fn(async () => null),
  })
  mocks.preview = store as unknown as Record<string, unknown>
  makeRealtime()
  pageMeta = null
  vi.stubGlobal('definePageMeta', (meta: Record<string, unknown>) => (pageMeta = meta))
  vi.stubGlobal('useHead', () => undefined)
  vi.stubGlobal('navigateTo', navigateTo)
  vi.stubGlobal('useRoute', () => ({ params: { id } }))
  vi.stubGlobal('useRouter', () => ({ push, replace }))
  const Page = (await import('~/pages/communities/[id].vue')).default
  const wrapper = mount(Page, {
    global: { components: { ...ui() } },
  })
  await flushPromises()
  return { wrapper, store }
}

describe('the public community preview', () => {
  it('renders the public face in a bottom sheet over dimmed discovery, closed by Fertig or the backdrop', async () => {
    const { wrapper, store } = await screenPreview()
    expect(store.preview).toHaveBeenCalledWith('c1')
    expect(pageMeta?.layout).toBe('plain')
    expect(wrapper.get('[data-testid="shellGate"]').attributes('data-kind')).toBe('inbox')
    expect(wrapper.get('[data-testid="communities"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="tabs.bar"]').exists()).toBe(false)
    const sheet = wrapper.get('[data-testid="communityPreviewSheet"]')
    expect(sheet.attributes('role')).toBe('dialog')
    expect(sheet.attributes('aria-label')).toBe('Community')
    expect(wrapper.get('[data-testid="communityPreview.title"]').text()).toBe('Abendspaziergänge')
    expect(wrapper.get('[data-testid="communityPreview.title"]').classes()).not.toContain('book-title')
    expect(wrapper.get('[data-testid="communityPreview.description"]').text()).toBe('Kleine Runden nach Feierabend')
    expect(wrapper.get('[data-testid="communityPreview.memberCount"]').text()).toBe('18 Mitglieder')
    expect(wrapper.get('[data-testid="communityPreview.publicMark"]').text()).toContain('Öffentlich')
    expect(wrapper.get('[data-testid="communityPreview.join"]').text()).toBe('Beitreten')
    expect(wrapper.get('[data-testid="communityPreviewSheet.action"]').text()).toBe('Fertig')
    await wrapper.get('[data-testid="communityPreviewSheet.action"]').trigger('click')
    expect(navigateTo).toHaveBeenCalledWith('/communities', { replace: true })

    navigateTo.mockClear()
    const backdrop = await screenPreview()
    await backdrop.wrapper.get('[data-testid="communityPreviewSheet.scrim"]').trigger('click')
    expect(navigateTo).toHaveBeenCalledWith('/communities', { replace: true })
  })

  it('joins through the store and opens the chat on success', async () => {
    const { wrapper, store } = await screenPreview()
    await wrapper.get('[data-testid="communityPreview.join"]').trigger('click')
    await flushPromises()
    expect(store.join).toHaveBeenCalledWith('c1')
    expect(navigateTo).toHaveBeenCalledWith('/friends/c1')
  })

  it('shows the community refusal sentence (the 200-member cap) and stays on the preview', async () => {
    const { wrapper, store } = await screenPreview()
    store.join.mockResolvedValueOnce('Eine Community hat höchstens 200 Mitglieder.')
    await wrapper.get('[data-testid="communityPreview.join"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="communityPreview.joinError"]').text()).toBe('Eine Community hat höchstens 200 Mitglieder.')
    expect(navigateTo).not.toHaveBeenCalled()
  })

  it('sends a joined member on to the chat', async () => {
    await screenPreview(vi.fn(async () => ({ data: row({ joined: true }), error: null })))
    expect(navigateTo).toHaveBeenCalledWith('/friends/c1', { replace: true })
  })

  it('shows loading, a retryable read error and the missing state', async () => {
    const failing = vi.fn(async () => ({ data: null, error: 'Da ist etwas schiefgegangen.' }))
    const failed = await screenPreview(failing)
    expect(failed.wrapper.get('[data-testid="communityPreview.error"]').text()).toBe('Da ist etwas schiefgegangen.')
    await failed.wrapper.get('[data-testid="communityPreview.retry"]').trigger('click')
    await flushPromises()
    expect(failing).toHaveBeenCalledTimes(2)
    failed.wrapper.unmount()

    const missing = await screenPreview(vi.fn(async () => ({ data: null, error: null })))
    expect(missing.wrapper.get('[data-testid="communityPreview.missing"]').text()).toContain('Diese Community gibt es nicht mehr.')
    await missing.wrapper.get('[data-testid="communityPreview.toCommunities"]').trigger('click')
    expect(navigateTo).toHaveBeenCalledWith('/communities', { replace: true })
  })
})
