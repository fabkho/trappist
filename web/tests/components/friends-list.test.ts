import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, reactive } from 'vue'
import InboxChatSections from '~/components/inbox/InboxChatSections.vue'
import InboxDirectRow from '~/components/inbox/InboxDirectRow.vue'
import InboxGroupRow from '~/components/inbox/InboxGroupRow.vue'
import InboxSelectionConfirm from '~/components/inbox/InboxSelectionConfirm.vue'
import { communityGlobeDotKey, useCommunityGlobeDot } from '~/composables/useCommunityGlobeDot'
import { featureIntroSeenKey, useFeatureIntro } from '~/composables/useFeatureIntro'
import { currentFeatureIntro } from '~/copy/featureIntro'
import { uiStubs } from './stubs'

/**
 * Friends' flat list, search, selection and confirm sheet (pages/friends/index.vue, components/inbox/*,
 * docs/plans/chat-list-and-communities.md F6b, mock m1c). The real page, rows, selection composable and confirm
 * sheet are mounted; the stores and the base's sheet/list components stand in for.
 */

const mocks = vi.hoisted(() => ({
  inbox: null as unknown as Record<string, unknown>,
  profile: { profile: { id: 'me', topBooks: [], hateBooks: [], more: { subBooks: [] } }, isComplete: true },
  session: { user: { id: 'me' } },
  map: { members: [], status: 'ready', open: vi.fn(), load: vi.fn() },
  groupNew: { show: vi.fn() },
}))
vi.mock('~/stores/inbox', () => ({ useInboxStore: () => mocks.inbox }))
vi.mock('~/stores/profile', () => ({ useProfileStore: () => mocks.profile }))
vi.mock('~/stores/session', () => ({ useSessionStore: () => mocks.session }))
vi.mock('~/stores/map', () => ({ useMapStore: () => mocks.map }))
vi.mock('~/stores/groupNew', () => ({ useGroupNewStore: () => mocks.groupNew }))

type Row = Record<string, unknown>

const direct = (over: Row = {}) => ({
  kind: 'direct' as const,
  conversationId: 'd1',
  memberId: 'm1',
  name: 'Mara Müller',
  isHost: false,
  avatarUrl: null,
  departed: false,
  lastMessage: { kind: 'text' as const, preview: 'Bist du Sonntag dabei?', at: '2027-05-03T09:24:00Z', mine: false },
  unread: 0,
  pinned: false,
  hidden: false,
  ...over,
})

const group = (over: Row = {}) => ({
  kind: 'group' as const,
  conversationId: 'g1',
  name: 'Krimi zu zweit',
  photoUrl: null,
  bookCover: null,
  faces: [],
  memberCount: 3,
  lastMessage: { kind: 'text' as const, preview: 'Mira: Glasflut · Anruf am Freitag', at: '2027-05-03T09:17:00Z', mine: false },
  last: null,
  unread: 0,
  muted: false,
  pinned: false,
  visibility: 'private' as const,
  ...over,
})

function makeStore(conversations: Row[] = [], over: Row = {}) {
  const store = reactive({
    conversations,
    incoming: [],
    outgoing: [],
    invitations: [],
    suggestions: [],
    shared: {},
    status: 'ready',
    error: null,
    actionError: null,
    confirmingWithdraw: null,
    get visibleConversations() {
      return [...store.conversations]
        .filter((c) => c.kind === 'group' || !c.hidden)
        .sort((a, b) => {
          const pin = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned))
          if (pin) return pin
          return String((b.lastMessage as { at?: string } | null)?.at ?? '').localeCompare(String((a.lastMessage as { at?: string } | null)?.at ?? ''))
        })
    },
    get isEmpty() {
      return !store.visibleConversations.length && !store.incoming.length && !store.outgoing.length && !store.invitations.length
    },
    open: vi.fn(async () => undefined),
    load: vi.fn(async () => undefined),
    loadSuggestions: vi.fn(async () => undefined),
    loadShared: vi.fn(async () => undefined),
    joinInvitation: vi.fn(async () => null),
    dismissInvitation: vi.fn(),
    accept: vi.fn(async () => null),
    decline: vi.fn(async () => null),
    askWithdraw: vi.fn(),
    keepRequest: vi.fn(),
    withdraw: vi.fn(async () => null),
    setPinnedMany: vi.fn(async (ids: string[], pinned: boolean) => {
      for (const c of store.conversations) if (ids.includes(c.conversationId)) c.pinned = pinned
      return null
    }),
    deleteChats: vi.fn(async (ids: string[]) => {
      store.conversations = store.conversations.filter((c) => !(c.kind === 'group' && ids.includes(c.conversationId)))
      for (const c of store.conversations) {
        if (c.kind === 'direct' && ids.includes(c.conversationId)) c.hidden = true
      }
      return null
    }),
    ...over,
  })
  return store
}

const passthrough = (tag = 'div') =>
  defineComponent({
    inheritAttrs: false,
    setup: (_props, { slots, attrs }) => () => h(tag, attrs, slots.default?.()),
  })
const UiListMotion = defineComponent({
  props: { tag: { type: String, default: 'div' } },
  inheritAttrs: false,
  setup: (props, { slots, attrs }) => () => h(props.tag, attrs, slots.default?.()),
})
const UiEmptyState = defineComponent({
  props: { screen: String, title: String, text: String },
  setup: (props, { slots }) => () => h('section', [h('h2', props.title), h('p', { 'data-testid': `${props.screen}.empty` }, props.text), slots.default?.()]),
})

async function screen(conversations: Row[] = [], over: Row = {}, { showIntro = false }: { showIntro?: boolean } = {}) {
  mocks.inbox = makeStore(conversations, over) as unknown as Record<string, unknown>
  const currentMember = (mocks.session as { user?: { id?: string } }).user?.id ?? null
  // The existing list tests are about the list: the one-time introduction is already dismissed for them. The
  // introduction's own tests below mount freshly with `showIntro: true` and their own member.
  if (!showIntro) useFeatureIntro().markSeen(currentFeatureIntro.id, currentMember)
  vi.stubGlobal('definePageMeta', () => undefined)
  vi.stubGlobal('useHead', () => undefined)
  vi.stubGlobal('navigateTo', vi.fn())
  vi.stubGlobal('useRoute', () => ({ query: {} }))
  vi.stubGlobal('useRouter', () => ({ push: vi.fn(), replace: vi.fn() }))
  const Page = (await import('~/pages/friends/index.vue')).default
  return mount(Page, {
    global: {
      stubs: { Teleport: true, InboxGroupFace: true },
      components: {
        ...uiStubs,
        InboxChatSections,
        InboxDirectRow,
        InboxGroupRow,
        InboxSelectionConfirm,
        ShellGate: passthrough('div'),
        InboxPushPrompt: passthrough('div'),
        UiListMotion,
        UiReveal: passthrough('div'),
        UiAmbient: passthrough('div'),
        UiEmptyState,
        UiSkeleton: passthrough('div'),
        ErrorBanner: passthrough('p'),
        MemberHostBadge: passthrough('span'),
        InboxInvitation: passthrough('li'),
        GroupNewSheet: passthrough('div'),
        ChatGroupInfo: defineComponent({ setup: () => () => h('div', { 'data-testid': 'groupInfo' }) }),
      },
    },
  })
}

const storeOf = () => mocks.inbox as unknown as ReturnType<typeof makeStore>
const rowMenu = (wrapper: VueWrapper, index = 0) => wrapper.findAll('[data-testid="inbox.rowMenu"]')[index]!
const chatRows = (wrapper: VueWrapper) => wrapper.findAll('[data-testid="inbox.conversation"]')

/** Real DOM pointer events (bubbling, cancelable) like a browser sends for touch and mouse. */
const pointerEvent = (type: string, over: Record<string, unknown> = {}) => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(event, { pointerId: 1, button: 0, isPrimary: true, clientX: 0, clientY: 0, ...over })
  return event
}

/** Holds a row for the hold duration; deliberately no release click, as on desktop where the link left the DOM. */
const holdRow = async (element: Element, holdMs = 500) => {
  element.dispatchEvent(pointerEvent('pointerdown'))
  vi.advanceTimersByTime(holdMs)
  await nextTick()
  element.dispatchEvent(pointerEvent('pointerup'))
  await nextTick()
}

/** A full tap: pointerdown, pointerup, then the browser's click. */
const tap = async (element: Element) => {
  element.dispatchEvent(pointerEvent('pointerdown'))
  element.dispatchEvent(pointerEvent('pointerup'))
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  await nextTick()
}

beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Friends heading row', () => {
  it('shows Friends, the Communities link and Neue Gruppe by default; selection swaps the row for count and actions', async () => {
    const wrapper = await screen([direct(), group()])
    expect(wrapper.get('[data-testid="inbox.title"]').text()).toBe('Friends')
    const communities = wrapper.get('[data-testid="inbox.communities"]')
    expect(communities.attributes('href')).toBe('/communities')
    expect(communities.attributes('aria-label')).toBe('Communities')
    expect(wrapper.get('[data-testid="inbox.newGroup"]').attributes('aria-label')).toBe('Neue Gruppe')
    expect(wrapper.find('[data-testid="inbox.selectionPin"]').exists()).toBe(false)
    // No visible „Auswählen“ toolbar button.
    expect(wrapper.findAll('button').some((b) => b.text().trim() === 'Auswählen')).toBe(false)

    await rowMenu(wrapper).trigger('click')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    expect(wrapper.find('[data-testid="inbox.title"]').exists()).toBe(false)
    const pin = wrapper.get('[data-testid="inbox.selectionPin"]')
    const del = wrapper.get('[data-testid="inbox.selectionDelete"]')
    const cancel = wrapper.get('[data-testid="inbox.selectionCancel"]')
    expect(pin.exists()).toBe(true)
    expect(del.exists()).toBe(true)
    expect(cancel.exists()).toBe(true)
    // Selection actions are outlined circles, the trash in the error colour (mock m3).
    for (const button of [pin, cancel]) {
      expect(button.classes()).toEqual(expect.arrayContaining(['rounded-pill', 'border']))
      expect(button.classes()).not.toContain('bg-fill')
    }
    expect(del.classes()).toEqual(expect.arrayContaining(['rounded-pill', 'border', 'text-error']))
    expect(wrapper.find('[data-testid="inbox.communities"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="inbox.newGroup"]').exists()).toBe(false)
  })
})

describe('Friends search', () => {
  it('filters direct chats, groups and communities by folded name or preview, and finds hidden chats', async () => {
    const wrapper = await screen([
      direct(),
      direct({ conversationId: 'd2', memberId: 'm2', name: 'Kilian Kroll', hidden: true, lastMessage: { kind: 'text', preview: 'Danke für den Tipp!', at: '2027-05-02T10:00:00Z', mine: false } }),
      group(),
      group({ conversationId: 'g2', name: 'Seitenwechsel', visibility: 'public' }),
    ])
    const search = wrapper.get('[data-testid="inbox.search"]')
    expect(search.attributes('placeholder')).toBe('Chats und Gruppen durchsuchen')

    // Hidden chat is not in the normal list but the search finds it and renders it normally.
    expect(wrapper.text()).not.toContain('Kilian Kroll')
    await search.setValue('kroll')
    expect(wrapper.find('[data-testid="inbox.conversations"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="inbox.conversations"]').text()).toContain('Kilian Kroll')
    expect(wrapper.find('[data-testid="inbox.groups"]').exists()).toBe(false)

    // Accents folded, case-insensitive.
    await search.setValue('MULLER')
    expect(wrapper.get('[data-testid="inbox.conversations"]').text()).toContain('Mara Müller')

    // Matches a preview too.
    await search.setValue('anruf')
    expect(wrapper.get('[data-testid="inbox.groups"]').text()).toContain('Krimi zu zweit')

    // Only communities/groups remain in the Gruppen section.
    await search.setValue('seiten')
    expect(wrapper.find('[data-testid="inbox.conversations"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.groups"]').text()).toContain('Seitenwechsel')

    // No match says so; the clear button restores the normal sections.
    await search.setValue('zzz')
    expect(wrapper.get('[data-testid="inbox.searchNone"]').text()).toBe('Nichts gefunden')
    expect(wrapper.find('[data-testid="inbox.conversations"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.searchClear"]').attributes('aria-label')).toBe('Suche leeren')
    await wrapper.get('[data-testid="inbox.searchClear"]').trigger('click')
    expect((wrapper.get('[data-testid="inbox.search"]').element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('[data-testid="inbox.conversations"]').text()).toContain('Mara Müller')
    expect(wrapper.get('[data-testid="inbox.groups"]').text()).toContain('Seitenwechsel')
    expect(wrapper.text()).not.toContain('Kilian Kroll')
  })

  it('ranks direct and group search results by relevance and keeps counts on the filtered sections', async () => {
    const wrapper = await screen([
      direct({ name: 'Sophie Neuling' }),
      direct({ conversationId: 'd2', memberId: 'm2', name: 'Maria Döring' }),
      direct({ conversationId: 'd3', memberId: 'm3', name: 'Inga Angenent' }),
      group({ conversationId: 'g2', name: 'Ingolstadt Lesekreis' }),
    ])
    await wrapper.get('[data-testid="inbox.search"]').setValue('ing')
    const directOrder = wrapper
      .findAll('[data-testid="inbox.conversations"] [data-testid="inbox.conversation"]')
      .map((row) => row.text())
    expect(directOrder).toEqual([
      expect.stringContaining('Inga Angenent'),
      expect.stringContaining('Sophie Neuling'),
      expect.stringContaining('Maria Döring'),
    ])
    expect(wrapper.get('[data-testid="inbox.directCount"]').text()).toBe('3')
    expect(wrapper.get('[data-testid="inbox.groups"]').text()).toContain('Ingolstadt Lesekreis')
    expect(wrapper.get('[data-testid="inbox.groupsCount"]').text()).toBe('1')
  })

  it('is shown above the empty state and results replace it for a matching hidden chat', async () => {
    const hidden = direct({ name: 'Kilian Kroll', hidden: true })
    const wrapper = await screen([hidden])
    expect(wrapper.get('[data-testid="inbox.title"]').text()).toBe('Friends')
    expect(wrapper.find('[data-testid="inbox.search"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="inbox.empty"]').exists()).toBe(true)

    await wrapper.get('[data-testid="inbox.search"]').setValue('kilian')
    expect(wrapper.find('[data-testid="inbox.empty"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.searchResults"]').text()).toContain('Kilian Kroll')

    await wrapper.get('[data-testid="inbox.search"]').setValue('')
    expect(wrapper.find('[data-testid="inbox.empty"]').exists()).toBe(true)
  })

  it('leaves selection mode when a query is typed', async () => {
    const wrapper = await screen([direct(), group()])
    await rowMenu(wrapper).trigger('click')
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(true)
    await wrapper.get('[data-testid="inbox.search"]').setValue('krimi')
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.title"]').text()).toBe('Friends')
  })
})

describe('Friends sections and marks', () => {
  it('splits visible chats into Gespräche and Gruppen, showing pin marks and the public mark', async () => {
    const wrapper = await screen([
      direct({ pinned: true }),
      direct({ conversationId: 'd2', memberId: 'm2', name: 'Jonte', lastMessage: null }),
      group({ pinned: true }),
      group({ conversationId: 'g2', name: 'Seitenwechsel', visibility: 'public' }),
    ])
    expect(wrapper.get('[data-testid="inbox.directHeading"]').text()).toBe('Gespräche')
    expect(wrapper.get('[data-testid="inbox.directCount"]').text()).toBe('2')
    expect(wrapper.get('[data-testid="inbox.groupsHeading"]').text()).toBe('Gruppen')
    expect(wrapper.get('[data-testid="inbox.groupsCount"]').text()).toBe('2')
    expect(wrapper.get('[data-testid="inbox.conversations"]').text()).toContain('Mara Müller')
    expect(wrapper.get('[data-testid="inbox.conversations"]').text()).not.toContain('Krimi zu zweit')
    expect(wrapper.get('[data-testid="inbox.groups"]').text()).toContain('Krimi zu zweit')
    expect(wrapper.get('[data-testid="inbox.groups"]').text()).toContain('Seitenwechsel')

    const pins = wrapper.findAll('[data-testid="inbox.pinMark"]')
    expect(pins).toHaveLength(2)
    expect(pins.every((pin) => pin.attributes('aria-label') === 'Angeheftet')).toBe(true)
    const publicMark = wrapper.get('[data-testid="inbox.publicMark"]')
    expect(publicMark.text()).toContain('Community')
    expect(publicMark.attributes('aria-label')).toBe('Öffentliche Community')
  })
})

describe('Friends selection', () => {
  it('enters selection on a hold, makes the row a checkbox, toggles on tap, suppresses links and face clicks, and cancels', async () => {
    vi.useFakeTimers()
    const wrapper = await screen([direct(), group()])
    const first = chatRows(wrapper)[0]!
    const down = new Event('pointerdown', { bubbles: true })
    Object.assign(down, { pointerId: 1, button: 0, isPrimary: true, clientX: 0, clientY: 0 })
    first.element.dispatchEvent(down)
    vi.advanceTimersByTime(500)
    await nextTick()
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    expect(first.attributes('role')).toBe('checkbox')
    expect(first.attributes('aria-checked')).toBe('true')
    expect(first.attributes('tabindex')).toBe('0')
    expect(wrapper.find('[data-testid="inbox.conversationLink"]').exists()).toBe(false)

    // The click after a recognized hold is swallowed (still one selected).
    const up = new Event('pointerup', { bubbles: true })
    Object.assign(up, { pointerId: 1, button: 0 })
    first.element.dispatchEvent(up)
    await first.trigger('click')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')

    // A tap on another row (even its face) toggles that row while selecting; it never opens the group info.
    const second = chatRows(wrapper)[1]!
    const groupFace = wrapper.get('[data-testid="inbox.groups"] [data-testid="inbox.conversationAvatar"]')
    await groupFace.trigger('click')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    expect(second.attributes('aria-checked')).toBe('true')
    expect(wrapper.find('[data-testid="groupInfo"]').exists()).toBe(false)

    // Keyboard: Enter and Space on the row toggle it.
    await first.trigger('keydown.enter')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    expect(first.attributes('aria-checked')).toBe('false')
    await second.trigger('keydown.space')
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.title"]').text()).toBe('Friends')

    // Cancel exits selection too, and Escape does as well.
    await rowMenu(wrapper).trigger('click')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    await wrapper.get('[data-testid="inbox.selectionCancel"]').trigger('click')
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
    await rowMenu(wrapper).trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
  })

  it('pins or unpins the selection with setPinnedMany, the label following pinAction', async () => {
    const wrapper = await screen([direct({ pinned: true }), group({ pinned: true })])
    await rowMenu(wrapper).trigger('click')
    await chatRows(wrapper)[1]!.trigger('click')
    const pin = wrapper.get('[data-testid="inbox.selectionPin"]')
    expect(pin.attributes('aria-label')).toBe('Lösen')
    await pin.trigger('click')
    expect(storeOf().setPinnedMany).toHaveBeenCalledWith(['d1', 'g1'], false)
    // Selection stays after pinning.
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')

    await wrapper.get('[data-testid="inbox.selectionCancel"]').trigger('click')
    await rowMenu(wrapper).trigger('click')
    const pinAgain = wrapper.get('[data-testid="inbox.selectionPin"]')
    expect(pinAgain.attributes('aria-label')).toBe('Anheften')
    await pinAgain.trigger('click')
    expect(storeOf().setPinnedMany).toHaveBeenLastCalledWith(['d1'], true)
  })

  it('taps toggle rows once selection is active; a hold without a release click does not swallow the next tap', async () => {
    vi.useFakeTimers()
    const wrapper = await screen([direct(), group()])
    await holdRow(chatRows(wrapper)[0]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    expect(chatRows(wrapper)[0]!.attributes('aria-checked')).toBe('true')
    expect(chatRows(wrapper)[0]!.find('.tick').exists()).toBe(true)

    // A normal tap on another row toggles it; no second hold needed.
    await tap(chatRows(wrapper)[1]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    expect(chatRows(wrapper)[1]!.attributes('aria-checked')).toBe('true')

    // A tap on a selected row toggles it off again.
    await tap(chatRows(wrapper)[0]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    expect(chatRows(wrapper)[0]!.attributes('aria-checked')).toBe('false')
  })

  it('header Delete after a hold opens the confirm sheet without toggling a row and deletes exactly the selected ids', async () => {
    vi.useFakeTimers()
    const wrapper = await screen([direct(), group()])
    await holdRow(chatRows(wrapper)[0]!.element)
    await tap(chatRows(wrapper)[1]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')

    await tap(wrapper.get('[data-testid="inbox.selectionDelete"]').element)
    expect(wrapper.get('[data-testid="inbox.confirm"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    expect(chatRows(wrapper).map((row) => row.attributes('aria-checked'))).toEqual(['true', 'true'])
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Chats ausblenden und Gruppen verlassen?')

    await tap(wrapper.get('[data-testid="inbox.confirm.confirm"]').element)
    await flushPromises()
    await nextTick()
    expect(storeOf().deleteChats).toHaveBeenCalledWith(['d1', 'g1'])
    expect(wrapper.find('[data-testid="inbox.confirm"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
  })

  it('header Pin uses exactly the selected ids and X / Escape clear selection immediately', async () => {
    vi.useFakeTimers()
    const wrapper = await screen([direct({ pinned: true }), group()])
    await holdRow(chatRows(wrapper)[0]!.element)
    await tap(chatRows(wrapper)[1]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')

    const pin = wrapper.get('[data-testid="inbox.selectionPin"]')
    expect(pin.attributes('aria-label')).toBe('Anheften')
    await tap(pin.element)
    await flushPromises()
    await nextTick()
    expect(storeOf().setPinnedMany).toHaveBeenLastCalledWith(['d1', 'g1'], true)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')

    const unpin = wrapper.get('[data-testid="inbox.selectionPin"]')
    expect(unpin.attributes('aria-label')).toBe('Lösen')
    await tap(unpin.element)
    await flushPromises()
    await nextTick()
    expect(storeOf().setPinnedMany).toHaveBeenLastCalledWith(['d1', 'g1'], false)

    // Header actions never toggle a row; X leaves selection at once.
    await tap(wrapper.get('[data-testid="inbox.selectionCancel"]').element)
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.title"]').text()).toBe('Friends')

    // The Auswählen row menu enters selection, taps toggle, Escape exits.
    await tap(rowMenu(wrapper).element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    await tap(chatRows(wrapper)[1]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
  })

  it('deselecting a selected direct row via its check mark keeps selection coherent and header actions working', async () => {
    vi.useFakeTimers()
    const wrapper = await screen([
      direct(),
      direct({
        conversationId: 'd2',
        memberId: 'm2',
        name: 'Kilian Kroll',
        lastMessage: { kind: 'text', preview: 'Hallo', at: '2027-05-03T09:20:00Z', mine: false },
      }),
      group(),
    ])
    await holdRow(chatRows(wrapper)[0]!.element)
    await tap(chatRows(wrapper)[1]!.element)
    await tap(chatRows(wrapper)[2]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('3 ausgewählt')
    expect(chatRows(wrapper).map((row) => row.attributes('aria-checked'))).toEqual(['true', 'true', 'true'])

    // Tapping the check mark of a selected direct row deselects only that row.
    await tap(chatRows(wrapper)[0]!.get('.tick').element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    expect(chatRows(wrapper).map((row) => row.attributes('aria-checked'))).toEqual(['false', 'true', 'true'])

    // Selection stays coherent: a single tap toggles the unselected row again, no hold needed.
    await tap(chatRows(wrapper)[0]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('3 ausgewählt')
    await tap(chatRows(wrapper)[0]!.get('.tick').element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    expect(chatRows(wrapper).map((row) => row.attributes('aria-checked'))).toEqual(['false', 'true', 'true'])

    // Pin applies to exactly the remaining selected ids.
    await tap(wrapper.get('[data-testid="inbox.selectionPin"]').element)
    await flushPromises()
    await nextTick()
    expect(storeOf().setPinnedMany).toHaveBeenLastCalledWith(['d2', 'g1'], true)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')

    // Delete opens the confirm sheet without toggling any row; Cancel keeps the selection, X clears it.
    await tap(wrapper.get('[data-testid="inbox.selectionDelete"]').element)
    expect(wrapper.get('[data-testid="inbox.confirm"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Chats ausblenden und Gruppen verlassen?')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    // Pinning reorders the pinned rows, so verify by id rather than position.
    expect(
      chatRows(wrapper)
        .filter((row) => row.attributes('aria-checked') === 'true')
        .map((row) => row.attributes('data-conversation-id'))
        .sort(),
    ).toEqual(['d2', 'g1'])
    await tap(wrapper.get('[data-testid="inbox.confirm.cancel"]').element)
    expect(wrapper.find('[data-testid="inbox.confirm"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    await tap(wrapper.get('[data-testid="inbox.selectionCancel"]').element)
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.title"]').text()).toBe('Friends')
  })

  it('deselecting a selected group row via its check mark updates the count and the last deselect exits cleanly', async () => {
    vi.useFakeTimers()
    const wrapper = await screen([direct(), group()])
    // Enter selection from the group row's Auswählen menu, then add the direct row.
    await tap(rowMenu(wrapper, 1).element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    await tap(chatRows(wrapper)[0]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    expect(chatRows(wrapper).map((row) => row.attributes('aria-checked'))).toEqual(['true', 'true'])

    // Tapping the group row's check mark deselects only the group; Delete now words a direct-only selection.
    await tap(chatRows(wrapper)[1]!.get('.tick').element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    expect(chatRows(wrapper).map((row) => row.attributes('aria-checked'))).toEqual(['true', 'false'])
    await tap(wrapper.get('[data-testid="inbox.selectionDelete"]').element)
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Chat ausblenden?')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    await tap(wrapper.get('[data-testid="inbox.confirm.cancel"]').element)

    // Deselecting the last selected row exits selection mode cleanly.
    await tap(chatRows(wrapper)[0]!.get('.tick').element)
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.title"]').text()).toBe('Friends')
    expect(chatRows(wrapper).every((row) => row.attributes('role') === undefined)).toBe(true)
    expect(wrapper.findAll('[data-testid="inbox.conversationLink"]')).toHaveLength(2)

    // And a fresh hold after leaving selection still works with single taps.
    await holdRow(chatRows(wrapper)[0]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
    await tap(chatRows(wrapper)[1]!.element)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
  })

  it('offers the row menu Auswählen as keyboard-accessible button, and never selects requests or suggestions', async () => {
    const request = { connectionId: 'c1', memberId: 'r1', name: 'Eva Fragt', avatarUrl: null, city: 'Berlin', isHost: false }
    const suggestion = {
      memberId: 's1',
      reasons: [],
      profile: { name: 'Nele Neu', avatarUrl: null, topBooks: [], hateBooks: [], more: { subBooks: [] } },
    }
    const wrapper = await screen([direct()], { incoming: [request], suggestions: [suggestion] })
    const menu = rowMenu(wrapper)
    expect(menu.element.tagName).toBe('BUTTON')
    expect(menu.attributes('aria-label')).toBe('Auswählen')
    // No visible overflow icon in the normal list; the button stays focusable and announces itself.
    expect(menu.classes()).toContain('sr-only')
    expect(menu.attributes('tabindex')).toBeUndefined()
    expect((menu.element as HTMLButtonElement).tabIndex).toBe(0)
    expect((menu.element as HTMLButtonElement).disabled).toBe(false)
    await menu.trigger('click')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')

    const requestLi = wrapper.get('[data-testid="inbox.request"]')
    expect(requestLi.attributes('role')).not.toBe('checkbox')
    expect(requestLi.find('[data-testid="inbox.rowMenu"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.peopleHeading"]').text()).toBe('Vorschläge · Alle Mitglieder')
    expect(wrapper.get('[data-testid="inbox.allMembers"]').text()).toContain('Neue und weitere Mitglieder')
    const suggestionButton = wrapper.get('[data-testid="inbox.suggestion"]')
    expect(suggestionButton.attributes('role')).not.toBe('checkbox')
    expect(suggestionButton.find('[data-testid="inbox.rowMenu"]').exists()).toBe(false)

    // A suggestion remains a profile action while selecting (no selection added).
    await suggestionButton.trigger('click')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')
  })
})

describe('Friends confirm sheet', () => {
  it('adapts wording to direct, group and mixed selections; cancel closes and keeps selection', async () => {
    const wrapper = await screen([direct(), group()])
    await rowMenu(wrapper).trigger('click')
    await wrapper.get('[data-testid="inbox.selectionDelete"]').trigger('click')
    expect(wrapper.get('[data-testid="inbox.confirm"]').attributes('role')).toBe('dialog')
    expect(wrapper.get('[data-testid="inbox.confirmBody"]').classes()).toContain('flex-col')
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Chat ausblenden?')
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Du findest ihn weiter über die Suche')
    expect(wrapper.get('[data-testid="inbox.confirm.confirm"]').text()).toBe('Ausblenden')
    await wrapper.get('[data-testid="inbox.confirm.cancel"]').trigger('click')
    expect(wrapper.find('[data-testid="inbox.confirm"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('1 ausgewählt')

    await wrapper.get('[data-testid="inbox.selectionCancel"]').trigger('click')
    await rowMenu(wrapper, 1).trigger('click')
    await wrapper.get('[data-testid="inbox.selectionDelete"]').trigger('click')
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Gruppe verlassen?')
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Die anderen sehen das als Nachricht im Gruppenchat')
    expect(wrapper.get('[data-testid="inbox.confirm.confirm"]').text()).toBe('Verlassen')
    await wrapper.get('[data-testid="inbox.confirm.cancel"]').trigger('click')

    // Mixed: direct + group.
    await chatRows(wrapper)[0]!.trigger('click')
    expect(wrapper.get('[data-testid="inbox.selectionCount"]').text()).toBe('2 ausgewählt')
    await wrapper.get('[data-testid="inbox.selectionDelete"]').trigger('click')
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Chats ausblenden und Gruppen verlassen?')
    expect(wrapper.get('[data-testid="inbox.confirm"]').text()).toContain('Ausblenden und verlassen')
  })

  it('confirm calls store.deleteChats, closes the sheet and clears selection', async () => {
    const wrapper = await screen([direct(), group()])
    await rowMenu(wrapper).trigger('click')
    await wrapper.get('[data-testid="inbox.selectionDelete"]').trigger('click')
    await wrapper.get('[data-testid="inbox.confirm.confirm"]').trigger('click')
    expect(storeOf().deleteChats).toHaveBeenCalledWith(['d1'])
    expect(wrapper.find('[data-testid="inbox.confirm"]').exists()).toBe(false)
    await flushPromises()
    await nextTick()
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="inbox.conversations"]').exists()).toBe(false)
  })

  it('clears selection on a partial failure while failed rows stay visible and the store sentence shows', async () => {
    const wrapper = await screen([direct(), group({ pinned: false })])
    vi.spyOn(storeOf(), 'deleteChats').mockImplementation(async () => {
      storeOf().actionError = 'Das hat nicht geklappt.'
      return 'Das hat nicht geklappt.'
    })
    await rowMenu(wrapper).trigger('click')
    await chatRows(wrapper)[1]!.trigger('click')
    await wrapper.get('[data-testid="inbox.selectionDelete"]').trigger('click')
    await wrapper.get('[data-testid="inbox.confirm.confirm"]').trigger('click')
    await flushPromises()
    await nextTick()
    expect(wrapper.find('[data-testid="inbox.selectionCount"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="inbox.conversations"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="inbox.groups"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="inbox.actionError"]').text()).toBe('Das hat nicht geklappt.')
  })
})

describe('Friends row styles', () => {
  it('keeps selected rows unhighlighted: no selected-row background fill in either row type', () => {
    for (const file of ['InboxDirectRow.vue', 'InboxGroupRow.vue']) {
      const source = readFileSync(resolve(process.cwd(), 'app/components/inbox', file), 'utf8')
      expect(source).not.toMatch(/\.chat-row\[aria-checked='true'\]/)
      expect(source).not.toContain('--color-fill-strong')
    }
  })

  it('disables native text selection, touch callout and drag on both row types and the chat list', () => {
    for (const file of ['InboxDirectRow.vue', 'InboxGroupRow.vue']) {
      const source = readFileSync(resolve(process.cwd(), 'app/components/inbox', file), 'utf8')
      expect(source).toContain('-webkit-user-select: none;')
      expect(source).toContain('user-select: none;')
      expect(source).toContain('-webkit-touch-callout: none;')
      expect(source).toContain('-webkit-user-drag: none;')
    }
    const sections = readFileSync(resolve(process.cwd(), 'app/components/inbox/InboxChatSections.vue'), 'utf8')
    expect(sections).toContain('class="chat-list flex flex-col"')
    expect(sections).toContain('.chat-list {')
    expect(sections).toContain('-webkit-user-select: none;')
    expect(sections).toContain('user-select: none;')
    expect(sections).toContain('-webkit-touch-callout: none;')
    expect(sections).toContain('-webkit-user-drag: none;')
  })

  it('prevents selectstart and dragstart on direct and group rows but leaves the search field selectable', async () => {
    const wrapper = await screen([direct(), group()])
    expect(wrapper.get('[data-kind="direct"]').classes()).toContain('chat-row')
    expect(wrapper.get('[data-kind="group"]').classes()).toContain('chat-row')
    expect(wrapper.findAll('ul.chat-list')).toHaveLength(2)

    for (const row of chatRows(wrapper)) {
      const select = new Event('selectstart', { bubbles: true, cancelable: true })
      row.element.dispatchEvent(select)
      expect(select.defaultPrevented).toBe(true)
      const drag = new Event('dragstart', { bubbles: true, cancelable: true })
      row.element.dispatchEvent(drag)
      expect(drag.defaultPrevented).toBe(true)
    }

    const search = wrapper.get('[data-testid="inbox.search"]').element
    const select = new Event('selectstart', { bubbles: true, cancelable: true })
    search.dispatchEvent(select)
    expect(select.defaultPrevented).toBe(false)
  })

  it('keeps the hidden row menu out of layout until keyboard focus, so the time sits at the right edge', async () => {
    const wrapper = await screen([direct(), group()])
    const menus = wrapper.findAll('[data-testid="inbox.rowMenu"]')
    expect(menus).toHaveLength(2)
    const layoutUtilities = ['relative', 'z-10', 'flex', 'size-(--size-touch)', 'shrink-0', 'items-center', 'justify-center']
    for (const menu of menus) {
      expect(menu.classes()).toContain('sr-only')
      for (const utility of layoutUtilities) expect(menu.classes()).not.toContain(utility)
      expect(menu.attributes('aria-label')).toBe('Auswählen')
      expect(menu.attributes('tabindex')).toBeUndefined()
    }
    for (const file of ['InboxDirectRow.vue', 'InboxGroupRow.vue']) {
      const source = readFileSync(resolve(process.cwd(), 'app/components/inbox', file), 'utf8')
      // The reveal must live in scoped CSS (higher specificity than sr-only), not in layout utilities the hidden button also carries.
      expect(source).toMatch(/\.row-menu:focus-visible \{/)
      expect(source).toMatch(/class="row-menu rounded-pill text-ink-faint sr-only"/)
      expect(source).toMatch(/\.row-menu:focus-visible \{[^}]*width: var\(--size-touch\)/)
      expect(source).toMatch(/\.row-menu:focus-visible \{[^}]*position: relative/)
      expect(source).toMatch(/\.row-menu:focus-visible \{[^}]*clip: auto/)
    }
  })
})


describe('Friends globe Communities dot', () => {
  const withMember = async (id: string) => {
    mocks.session = { user: { id } }
    mocks.profile = { profile: { id, topBooks: [], hateBooks: [], more: { subBooks: [] } }, isComplete: true }
    return screen([direct()])
  }

  it('shows an aria-hidden accent dot on the globe by default and leaves the link name alone', async () => {
    const wrapper = await withMember('dot-initial')
    const link = wrapper.get('[data-testid="inbox.communities"]')
    expect(link.attributes('href')).toBe('/communities')
    expect(link.attributes('aria-label')).toBe('Communities')
    expect(link.attributes('title')).toBe('Communities')
    const dot = link.get('[data-testid="inbox.communitiesDot"]')
    expect(dot.attributes('aria-hidden')).toBe('true')
    expect(dot.classes()).toEqual(expect.arrayContaining(['bg-accent', 'rounded-pill']))
    expect(link.text()).not.toContain('•')
  })

  it('hides the dot immediately when Communities is marked visited, persists across remount, and is per member', async () => {
    localStorage.clear()
    const id = 'dot-persist'
    const wrapper = await withMember(id)
    expect(wrapper.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(true)

    const { markVisited } = useCommunityGlobeDot()
    markVisited(id)
    await nextTick()
    expect(wrapper.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(false)
    expect(localStorage.getItem(communityGlobeDotKey(id))).toBe('1')
    wrapper.unmount()

    const again = await withMember(id)
    expect(again.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(false)
    again.unmount()

    // Another member on the same device still sees the dot.
    const other = await withMember('dot-other')
    expect(other.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(true)
    other.unmount()
  })

  it('after the visit shows the dot only for unread joined communities, not private groups or read ones', async () => {
    localStorage.clear()
    const id = 'dot-unread'
    const { markVisited } = useCommunityGlobeDot()
    markVisited(id)
    const wrapper = await withMember(id)
    expect(wrapper.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(false)

    // Unread public community -> dot; muted still counts.
    await wrapper.unmount()
    const unread = await withMember(id)
    storeOf().conversations = [direct(), group({ conversationId: 'c1', visibility: 'public', unread: 3, muted: true })]
    await nextTick()
    expect(unread.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(true)
    // markVisited only clears the discovery hint, not the unread dot.
    markVisited(id)
    await nextTick()
    expect(unread.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(true)

    // Reading the community clears it reactively; a new unread brings it back.
    storeOf().conversations = [direct(), group({ conversationId: 'c1', visibility: 'public', unread: 0 })]
    await nextTick()
    expect(unread.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(false)
    storeOf().conversations = [direct(), group({ conversationId: 'c1', visibility: 'public', unread: 1 })]
    await nextTick()
    expect(unread.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(true)

    // Private groups' unread and public communities with unread 0 never count.
    storeOf().conversations = [direct(), group({ conversationId: 'g-private', visibility: 'private', unread: 5 }), group({ conversationId: 'c-read', visibility: 'public', unread: 0 })]
    await nextTick()
    expect(unread.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(false)
    unread.unmount()
  })

  it('does not throw without a window and treats Communities as unseen there', () => {
    const { beenVisited, markVisited } = useCommunityGlobeDot()
    const hadWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
    Object.defineProperty(globalThis, 'window', { value: undefined, configurable: true, writable: true })
    try {
      expect(typeof window).toBe('undefined')
      expect(() => markVisited('dot-ssr')).not.toThrow()
      expect(beenVisited('dot-ssr')).toBe(false)
    } finally {
      if (hadWindow) Object.defineProperty(globalThis, 'window', hadWindow)
      else delete (globalThis as Record<string, unknown>).window
    }
  })
})

describe('Friends one-time feature introduction', () => {
  const withIntroMember = async (id: string, conversations: Row[] = [direct()], over: Row = {}) => {
    mocks.session = { user: { id } }
    mocks.profile = { profile: { id, topBooks: [], hateBooks: [], more: { subBooks: [] } }, isComplete: true }
    return screen(conversations, over, { showIntro: true })
  }

  it('shows the current „Gut zu wissen“ sheet once when a selectable chat row exists', async () => {
    localStorage.clear()
    const id = 'intro-shows'
    const wrapper = await withIntroMember(id)
    await nextTick()

    expect(wrapper.get('[data-testid="featureIntro"]').attributes('role')).toBe('dialog')
    expect(wrapper.get('[data-testid="featureIntro"]').attributes('aria-modal')).toBe('true')
    expect(wrapper.get('[data-testid="featureIntro.eyebrow"]').text()).toBe('Zwei Tipps')
    expect(wrapper.get('[data-testid="featureIntro.title"]').text()).toBe('Gut zu wissen')
    expect(wrapper.get('[data-testid="featureIntro.title"]').classes()).toEqual(expect.arrayContaining(['font-serif']))
    expect(wrapper.findAll('[data-testid="featureIntro.tip"]')).toHaveLength(2)
    expect(wrapper.findAll('[data-testid="featureIntro.tipTitle"]').map((n) => n.text())).toEqual(['Chats auswählen', 'Communities entdecken'])
    expect(wrapper.get('[data-testid="featureIntro.action"]').text()).toBe('Verstanden')
    expect(wrapper.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('waits for the inbox to be ready and a selectable row with a conversationId before showing', async () => {
    localStorage.clear()
    const id = 'intro-waits'
    const wrapper = await withIntroMember(id, [], { status: 'loading' })
    await nextTick()
    expect(wrapper.find('[data-testid="featureIntro"]').exists()).toBe(false)

    storeOf().status = 'ready'
    await nextTick()
    expect(wrapper.find('[data-testid="featureIntro"]').exists()).toBe(false)

    // An optimistic row without a conversation id is not selectable yet.
    storeOf().conversations = [direct({ conversationId: '' })]
    await nextTick()
    expect(wrapper.find('[data-testid="featureIntro"]').exists()).toBe(false)

    storeOf().conversations = [direct()]
    await nextTick()
    expect(wrapper.find('[data-testid="featureIntro"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('hides on Verstanden, persists per member and leaves the globe dot and its visited marker alone', async () => {
    localStorage.clear()
    const id = 'intro-verstanden'
    const wrapper = await withIntroMember(id)
    await nextTick()

    await wrapper.get('[data-testid="featureIntro.action"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="featureIntro"]').exists()).toBe(false)
    expect(localStorage.getItem(featureIntroSeenKey(currentFeatureIntro.id, id))).toBe('1')
    expect(localStorage.getItem(communityGlobeDotKey(id))).toBeNull()
    expect(useCommunityGlobeDot().beenVisited(id)).toBe(false)
    expect(wrapper.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(true)
    wrapper.unmount()

    const again = await withIntroMember(id)
    await nextTick()
    expect(again.find('[data-testid="featureIntro"]').exists()).toBe(false)
    expect(again.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(true)

    // Opening Communities afterwards still takes the globe dot away, independently of the intro.
    useCommunityGlobeDot().markVisited(id)
    await nextTick()
    expect(again.find('[data-testid="inbox.communitiesDot"]').exists()).toBe(false)
    again.unmount()
  })

  it('hides on the round ✕ too and does not show when the intro was already seen on this device', async () => {
    localStorage.clear()
    const id = 'intro-close'
    const wrapper = await withIntroMember(id)
    await nextTick()
    await wrapper.get('[data-testid="featureIntro.close"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="featureIntro"]').exists()).toBe(false)
    expect(localStorage.getItem(featureIntroSeenKey(currentFeatureIntro.id, id))).toBe('1')
    wrapper.unmount()

    const seenId = 'intro-already-seen'
    localStorage.setItem(featureIntroSeenKey(currentFeatureIntro.id, seenId), '1')
    const alreadySeen = await withIntroMember(seenId)
    await nextTick()
    expect(alreadySeen.find('[data-testid="featureIntro"]').exists()).toBe(false)
    alreadySeen.unmount()
  })
})
