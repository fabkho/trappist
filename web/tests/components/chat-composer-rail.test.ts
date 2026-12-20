import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive, ref, watch } from 'vue'
import UiComposerChip from '#layers/ui/app/components/ui/ComposerChip.vue'
import UiComposerRail from '#layers/ui/app/components/ui/ComposerRail.vue'
import { buddyRead as buddyCopy } from '~/copy/buddyRead'
import { chat as chatCopy } from '~/copy/chat'

/**
 * ChatPage's composer rail and GIF palette across the four chat kinds (1:1, private group, community,
 * buddy-read chapter): the shared `UiComposerRail` is above the capsule in every kind, the app's chips
 * lead it („Lesestand“ + „Nummer teilen“ in a 1:1, „Lesestand“ in a group/community, „Stelle“ + `Spoiler`
 * in a chapter), Photo and GIF tools are always there, and the GIF palette (UiGifPalette) opens, asks the
 * store's server-side search, and a pick goes to `sendGif`. The base's UiGifPalette is stood in for by a
 * small harness with its contract (props, pick); its own internals are the base's tests.
 */

const mocks = vi.hoisted(() => ({
  chat: null as unknown as Record<string, unknown>,
  buddy: null as unknown as Record<string, unknown>,
  profile: { profile: { id: 'me', topBooks: [], hateBooks: [], more: { subBooks: [] } } },
  safety: { start: vi.fn(), startReport: vi.fn() },
  route: null as unknown as { params: Record<string, string>; query: Record<string, string> },
}))
vi.mock('~/stores/chat', () => ({ useChatStore: () => mocks.chat }))
vi.mock('~/stores/buddyRead', () => ({ useBuddyReadStore: () => mocks.buddy }))
vi.mock('~/stores/profile', () => ({ useProfileStore: () => mocks.profile }))
vi.mock('~/stores/safety', () => ({ useSafetyStore: () => mocks.safety }))
vi.mock('#layers/chat/app/composables/useThread', () => ({ useThread: () => ({ sameRun: () => false }) }))
vi.mock('#layers/chat/app/composables/useBuddyRead', () => ({
  useBuddyRead: () => ({ marker: { value: 0 }, offersMarker: () => false, markerFor: () => 1 }),
}))

const GIF = { id: 'freude-1', width: 200, height: 150, preview: 'https://static.klipy.com/preview.webp', url: 'https://static.klipy.com/sent.webp', sentWidth: 480, sentHeight: 360 }

const Pass = (tag = 'div') =>
  defineComponent({
    inheritAttrs: false,
    setup: (_props, { slots, attrs }) => () => h(tag, attrs, slots.default?.()),
  })

const UiChatThreadStub = defineComponent({
  inheritAttrs: false,
  setup: (_props, { slots, expose }) => {
    expose({ scroller: null, stick: vi.fn(), toNewest: vi.fn(), jumpTo: vi.fn() })
    return () => h('div', { 'data-testid': 'chat.screen' }, [slots.composer?.(), slots.default?.()])
  },
})

const UiComposerStub = defineComponent({
  inheritAttrs: false,
  props: { modelValue: { type: String, default: '' }, placeholder: String, max: Number, voiceMaxMs: Number, quote: { type: Object, default: null } },
  emits: ['update:modelValue', 'send', 'photo', 'gif', 'voice', 'voiceError', 'cancelQuote'],
  setup: (_props, { expose }) => {
    expose({ focus: vi.fn(), blur: vi.fn() })
    return () => h('div', { 'data-testid': 'chat.composer' })
  },
})

const UiButtonStub = defineComponent({
  inheritAttrs: false,
  setup: (_props, { slots, attrs }) => () => h('button', { type: 'button', ...attrs }, slots.default?.()),
})

const ChatPhoneSheetStub = defineComponent({
  props: { open: Boolean },
  emits: ['update:open'],
  setup: (props) => () => h('div', { 'data-testid': 'chat.phoneSheet', 'data-open': String(props.open) }),
})

const ChatBookSheetStub = defineComponent({
  props: { open: Boolean, quoteOnly: Boolean, initialBook: { type: Object, default: null }, coverPath: { type: String, default: null } },
  emits: ['update:open'],
  setup: (props) => () => h('div', { 'data-testid': 'chat.bookSheet', 'data-open': String(props.open), 'data-quote-only': String(props.quoteOnly) }),
})

const ChatGroupInfoStub = defineComponent({
  props: { open: Boolean, conversationId: String },
  emits: ['update:open', 'left'],
  setup: (props) => () => h('div', { 'data-testid': 'group.infoSheet', 'data-open': String(props.open) }),
})

/** The GIF palette's contract: loads the first feed on open through `search`, shows the error and Retry, emits `pick`. */
const UiGifPaletteStub = defineComponent({
  inheritAttrs: false,
  props: {
    open: Boolean,
    dock: { type: Object, default: null },
    search: { type: Function, required: true },
    feeds: { type: Array, default: () => [] },
    placeholder: String,
    hint: String,
    closeLabel: String,
    testid: { type: String, default: 'chat' },
  },
  emits: ['update:open', 'pick'],
  setup(props, { emit, slots }) {
    const calls: Array<{ q: string; page: number; feed: string }> = []
    const items = ref<Array<typeof GIF>>([])
    const error = ref<string | null>(null)
    async function load() {
      const feed = (props.feeds[0] as { key: string } | undefined)?.key ?? ''
      calls.push({ q: '', page: 1, feed })
      const result = await props.search('', 1, feed)
      error.value = result.error
      items.value = result.data ? result.data.items : []
    }
    watch(() => props.open, (active) => {
      if (active) void load()
      else {
        items.value = []
        error.value = null
      }
    }, { immediate: true })
    return () => {
      if (!props.open) return null
      return h('div', {
        'data-testid': `${props.testid}.gifPicker`,
        'data-dock': props.dock ? 'measured' : 'missing',
        'data-placeholder': props.placeholder ?? '',
        'data-hint': props.hint ?? '',
        'data-close-label': props.closeLabel ?? '',
        'data-feeds': (props.feeds as Array<{ key: string; label: string; icon?: string }>).map((f) => `${f.key}:${f.label}:${f.icon ?? ''}`).join(','),
      }, [
        slots.attribution?.(),
        error.value ? h('p', { 'data-testid': `${props.testid}.gifError` }, error.value) : null,
        error.value ? h('button', { type: 'button', 'data-testid': `${props.testid}.gifRetry`, onClick: () => void load() }, 'Erneut laden') : null,
        ...items.value.map((gif) => h('button', {
          key: gif.id,
          type: 'button',
          'data-testid': `${props.testid}.gif`,
          'data-gif-id': gif.id,
          onClick: () => emit('pick', gif, ''),
        }, gif.id)),
      ])
    }
  },
})

const chatComponents = {
  NuxtLink: Pass('a'),
  UiChatThread: UiChatThreadStub,
  UiComposer: UiComposerStub,
  UiComposerRail,
  UiComposerChip,
  UiButton: UiButtonStub,
  ChatPhoneSheet: ChatPhoneSheetStub,
  ChatBookSheet: ChatBookSheetStub,
  ProfileBookSheet: Pass(),
  ChatGroupInfo: ChatGroupInfoStub,
  UiGifPalette: UiGifPaletteStub,
  UiMediaViewer: Pass(),
  MemberSheetHost: Pass(),
  MemberHostBadge: Pass(),
  MemberAvatar: Pass('span'),
  UiSkeleton: Pass('span'),
  UiRoundButton: Pass('button'),
  UiBubble: Pass(),
  UiQuote: Pass(),
  ChatPhoneCard: Pass(),
}

function makeStore(over: Record<string, unknown> = {}) {
  const store = reactive({
    items: [],
    me: 'me',
    status: 'ready',
    info: null as unknown,
    direct: null as unknown,
    group: null as unknown,
    thread: null as unknown,
    olderStatus: null,
    error: null,
    key: null,
    offline: false,
    drafts: {} as Record<string, string>,
    replyQuote: null,
    spoilerNext: false,
    sentAt: 0,
    companions: {} as Record<string, { profile: unknown; shared: unknown[] }>,
    chapterId: null as string | null,
    authorById: new Map(),
    readKey: null,
    fresh: new Set<string>(),
    open: vi.fn(async () => undefined),
    close: vi.fn(),
    loadOlder: vi.fn(),
    loadCompanion: vi.fn(),
    loadOwnPhone: vi.fn(),
    send: vi.fn(() => true),
    sendPhoto: vi.fn(async () => null),
    sendVoice: vi.fn(() => null),
    sendGif: vi.fn(() => true),
    startReply: vi.fn(() => true),
    cancelReply: vi.fn(),
    react: vi.fn(async () => true),
    mediaFailed: vi.fn(),
    retry: vi.fn(),
    setVisible: vi.fn(),
    reveal: vi.fn(),
    gifs: vi.fn(async () => ({ data: { items: [GIF], next: null }, error: null })),
    ...over,
  })
  return store
}

function makeBuddy() {
  return reactive({
    reads: {} as Record<string, unknown>,
    failures: {} as Record<string, unknown>,
    lists: {},
    peeked: () => false,
    peekTick: 0,
    load: vi.fn(async () => undefined),
    loadList: vi.fn(),
    loadReadsOf: vi.fn(),
    chapterOpen: vi.fn(() => true),
    chapterOf: vi.fn(() => null),
    activeOf: vi.fn(() => []),
    veiled: vi.fn(),
    veiledOpen: vi.fn(),
    veiledBack: vi.fn(),
    peek: vi.fn(),
    setMarker: vi.fn(async () => null),
  })
}

const RAIL_WORDS = {
  label: chatCopy.composer.actions,
  photo: chatCopy.composer.photo,
  photoLabel: chatCopy.composer.photoLabel,
  gif: chatCopy.composer.gif,
  gifLabel: chatCopy.composer.gifLabel,
  spoiler: buddyCopy.thread.spoiler,
  spoilerLabel: buddyCopy.thread.spoilerLabel,
}

async function mountChat(params: Record<string, string>, options: { store?: ReturnType<typeof makeStore>; buddy?: ReturnType<typeof makeBuddy> } = {}) {
  mocks.route = reactive({ params, query: {} })
  mocks.chat = options.store ?? makeStore()
  mocks.buddy = options.buddy ?? makeBuddy()
  vi.stubGlobal('useRoute', () => mocks.route)
  vi.stubGlobal('useRouter', () => ({ replace: vi.fn(), push: vi.fn() }))
  vi.stubGlobal('useHead', () => undefined)
  vi.stubGlobal('navigateTo', vi.fn())
  vi.stubGlobal('chapterAt', () => null)
  vi.stubGlobal('useVoicePlayer', () => ({ stop: vi.fn() }))
  vi.stubGlobal('useAppConfig', () => ({ ui: { text: { composerRail: RAIL_WORDS }, icons: {} } }))
  const ChatPage = (await import('~/components/chat/ChatPage.vue')).default
  const wrapper = mount(ChatPage, { attachTo: document.body, global: { components: chatComponents, stubs: { Teleport: true } } })
  await flushPromises()
  return { wrapper, store: mocks.chat as ReturnType<typeof makeStore>, buddy: mocks.buddy as ReturnType<typeof makeBuddy> }
}

function directStore() {
  const direct = { kind: 'direct', conversationId: 'c1', memberId: 'm1', name: 'Mara Müller', isHost: false, avatarUrl: null, departed: false }
  return makeStore({ direct, info: direct, companions: { m1: { profile: null, shared: [] } } })
}

function groupStore(visibility: 'private' | 'public') {
  const group = { kind: 'group', conversationId: 'c1', name: visibility === 'public' ? 'Offenes Atelier' : 'Krimi-Runde', visibility, left: false, members: [], formerMembers: [] }
  return makeStore({ group, info: group })
}

function chapterStore() {
  const chapter = { id: 'k1', position: 1, kind: 'chapter', title: 'Kapitel 1', pages: null, count: 0, unread: 0 }
  const read = {
    id: 'r1',
    status: 'reading',
    book: { title: 'Emma', author: 'Jane Austen', coverPath: null, isbn: null },
    chapters: [chapter],
    readThrough: 1,
    marks: [],
  }
  const buddy = makeBuddy()
  buddy.reads.r1 = read
  return { store: makeStore({ chapterId: 'k1' }), buddy }
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('ChatPage composer rail and GIF palette', () => {
  it('a 1:1: book share + phone lead the rail, Photo and GIF are always there, the palette searches and sends', async () => {
    const { wrapper, store } = await mountChat({ id: 'c1' }, { store: directStore() })
    expect(wrapper.find('[data-testid="chat.rail"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="chat.rail.photo"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-testid="chat.rail.gif"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="chat.rail.spoiler"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="chat.shareBook"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-testid="chat.sharePhone"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="buddy.quoteChip"]').exists()).toBe(false)

    // Lead chips carry the rail's `.tool` styling, as do the built-in tool chips.
    for (const id of ['chat.shareBook', 'chat.sharePhone', 'chat.rail.photo', 'chat.rail.gif']) {
      expect(wrapper.get(`[data-testid="${id}"]`).classes()).toContain('tool')
    }

    // The rail is a labelled group; every chip is a reachable button (the photo chip icon-only, its name stays).
    const rail = wrapper.get('[data-testid="chat.rail"]')
    expect(rail.attributes('role')).toBe('group')
    expect(rail.attributes('aria-label')).toBe(RAIL_WORDS.label)
    const photo = wrapper.get('[data-testid="chat.rail.photo"]')
    expect(photo.element.tagName).toBe('BUTTON')
    expect(photo.attributes('aria-label')).toBe(RAIL_WORDS.photoLabel)
    expect(photo.text()).toBe('')
    expect(photo.get('svg').attributes('aria-hidden')).toBe('true')
    expect(wrapper.get('[data-testid="chat.rail.gif"]').attributes('aria-label')).toBe(RAIL_WORDS.gifLabel)
    for (const chip of wrapper.findAll('[data-testid="chat.rail"] button')) {
      expect(chip.attributes('disabled')).toBeUndefined()
    }

    // The existing chips work: the book sheet and the phone sheet open.
    await wrapper.get('[data-testid="chat.shareBook"]').trigger('click')
    expect(wrapper.get('[data-testid="chat.bookSheet"]').attributes('data-open')).toBe('true')
    await wrapper.get('[data-testid="chat.sharePhone"]').trigger('click')
    expect(wrapper.get('[data-testid="chat.phoneSheet"]').attributes('data-open')).toBe('true')

    // GIF: always available, no configuration gate; opens on BookTok and searches through the store.
    await wrapper.get('[data-testid="chat.rail.gif"]').trigger('click')
    await flushPromises()
    const picker = wrapper.get('[data-testid="chat.gifPicker"]')
    expect(picker.attributes('data-feeds')).toBe('booktok:BookTok:book,lesen:Lesen:book,buecher:Bücher:book,trending:Trending:trendingUp')
    expect(picker.attributes('data-placeholder')).toBe('Search KLIPY')
    expect(picker.attributes('data-hint')).toBe('Tippe auf ein GIF, um es zu senden')
    expect(picker.attributes('data-close-label')).toBe('Schließen')
    expect(picker.attributes('data-dock')).toBe('measured')
    expect(wrapper.get('[data-testid="chat.klipyMark"]').text()).toBe('Powered by KLIPY')
    expect(store.gifs).toHaveBeenCalledWith('', 1, 'booktok')
    expect(wrapper.get('[data-testid="chat.rail.gif"]').attributes('aria-expanded')).toBe('true')

    await wrapper.get('[data-testid="chat.gif"]').trigger('click')
    await flushPromises()
    expect(store.sendGif).toHaveBeenCalledWith(GIF)
    expect(wrapper.find('[data-testid="chat.gifPicker"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="chat.rail.gif"]').attributes('aria-expanded')).toBe('false')
  })

  it('a 1:1 shows a GIF provider failure as the palette error, Retry asks again', async () => {
    const store = directStore()
    store.gifs = vi.fn(async () => ({ data: null, error: 'GIFs sind gerade nicht verfügbar. Bitte versuch es später noch einmal.' }))
    const { wrapper } = await mountChat({ id: 'c1' }, { store })
    await wrapper.get('[data-testid="chat.rail.gif"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="chat.gifError"]').text()).toBe('GIFs sind gerade nicht verfügbar. Bitte versuch es später noch einmal.')
    store.gifs = vi.fn(async () => ({ data: { items: [GIF], next: null }, error: null }))
    await wrapper.get('[data-testid="chat.gifRetry"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="chat.gif"]').attributes('data-gif-id')).toBe(GIF.id)
  })

  it('the rail Photo chip opens the hidden gallery input, and a picked file goes through sendPhoto', async () => {
    const store = directStore()
    const { wrapper } = await mountChat({ id: 'c1' }, { store })
    const input = wrapper.get('[data-testid="chat.photoInput"]')
    expect(input.attributes('tabindex')).toBe('-1')
    expect(input.attributes('aria-hidden')).toBe('true')
    const click = vi.spyOn(input.element as HTMLInputElement, 'click').mockImplementation(() => undefined)
    await wrapper.get('[data-testid="chat.rail.photo"]').trigger('click')
    expect(click).toHaveBeenCalledOnce()
    const file = new File(['x'], 'foto.jpg', { type: 'image/jpeg' })
    Object.defineProperty(input.element, 'files', { value: [file], configurable: true })
    await input.trigger('change')
    expect(store.sendPhoto).toHaveBeenCalledWith(file)
  })

  it('a private group: book share + Photo + GIF, no phone and no spoiler; the palette works', async () => {
    const { wrapper, store } = await mountChat({ id: 'c1' }, { store: groupStore('private') })
    expect(wrapper.find('[data-testid="chat.rail"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="chat.shareBook"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="chat.sharePhone"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="chat.rail.photo"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-testid="chat.rail.gif"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="chat.rail.spoiler"]').exists()).toBe(false)
    for (const id of ['chat.shareBook', 'chat.rail.photo', 'chat.rail.gif']) {
      expect(wrapper.get(`[data-testid="${id}"]`).classes()).toContain('tool')
    }
    await wrapper.get('[data-testid="chat.rail.gif"]').trigger('click')
    await flushPromises()
    expect(store.gifs).toHaveBeenCalledWith('', 1, 'booktok')
    await wrapper.get('[data-testid="chat.gif"]').trigger('click')
    await flushPromises()
    expect(store.sendGif).toHaveBeenCalledWith(GIF)
  })

  it('a community (public group): the same rail as a group, the GIF chip always there', async () => {
    const { wrapper, store } = await mountChat({ id: 'c1' }, { store: groupStore('public') })
    expect(wrapper.find('[data-testid="chat.rail"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="chat.shareBook"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="chat.sharePhone"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="chat.rail.photo"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-testid="chat.rail.gif"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="chat.rail.spoiler"]').exists()).toBe(false)
    for (const id of ['chat.shareBook', 'chat.rail.photo', 'chat.rail.gif']) {
      expect(wrapper.get(`[data-testid="${id}"]`).classes()).toContain('tool')
    }
    await wrapper.get('[data-testid="chat.rail.gif"]').trigger('click')
    await flushPromises()
    expect(store.gifs).toHaveBeenCalledWith('', 1, 'booktok')
    await wrapper.get('[data-testid="chat.gif"]').trigger('click')
    await flushPromises()
    expect(store.sendGif).toHaveBeenCalledWith(GIF)
  })

  it('a buddy-read chapter: Stelle + Photo + GIF + Spoiler lead/tool the rail, no book share or phone; quote and spoiler work', async () => {
    const { store, buddy } = chapterStore()
    const { wrapper } = await mountChat({ id: 'c1', read: 'r1', position: '1' }, { store, buddy })
    expect(wrapper.find('[data-testid="chat.rail"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="buddy.quoteChip"]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="chat.shareBook"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="chat.sharePhone"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="chat.rail.photo"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-testid="chat.rail.gif"]')).toHaveLength(1)
    for (const id of ['buddy.quoteChip', 'chat.rail.photo', 'chat.rail.gif', 'chat.rail.spoiler']) {
      expect(wrapper.get(`[data-testid="${id}"]`).classes()).toContain('tool')
    }
    const spoiler = wrapper.get('[data-testid="chat.rail.spoiler"]')
    expect(spoiler.attributes('aria-label')).toBe(RAIL_WORDS.spoilerLabel)
    expect(spoiler.attributes('aria-pressed')).toBe('false')
    await spoiler.trigger('click')
    expect(store.spoilerNext).toBe(true)
    expect(spoiler.attributes('aria-pressed')).toBe('true')
    await wrapper.get('[data-testid="buddy.quoteChip"]').trigger('click')
    expect(wrapper.get('[data-testid="chat.bookSheet"]').attributes('data-quote-only')).toBe('true')

    // The chapter composer keeps its voice-off and quote placeholder; the palette searches and sends.
    await wrapper.get('[data-testid="chat.rail.gif"]').trigger('click')
    await flushPromises()
    expect(store.gifs).toHaveBeenCalledWith('', 1, 'booktok')
    await wrapper.get('[data-testid="chat.gif"]').trigger('click')
    await flushPromises()
    expect(store.sendGif).toHaveBeenCalledWith(GIF)
  })
})
