import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import FeedBookCall from '~/components/feed/FeedBookCall.vue'
import FeedBookChat from '~/components/feed/FeedBookChat.vue'
import FeedBookChatMenu from '~/components/feed/FeedBookChatMenu.vue'
import FeedBookJoinerList from '~/components/feed/FeedBookJoinerList.vue'
import type { FeedPost } from '~/data/feed'
import type { FeedBook, FeedBookJoiner } from '~/data/feedBook'
import { uiStubs } from './stubs'

/**
 * A call's card and what it says about the group chat (components/feed/FeedBookCall.vue, FeedBookChat.vue,
 * docs/plans/groups.md, § UI's table, D15, D16, D17, D24), with the base's parts stood in for: no chat button before „Ich bin
 * dabei“; „Gruppenchat beitreten“ when invited (one tap, no prompt); the prompt right after a late „Ich bin dabei“ and
 * „Nicht jetzt“ leaves the button; „Zum Gruppenchat“ once in; the button gone again when she takes „Ich bin dabei“ back
 * (after the question while she is in); the author's line without a button while nobody is dabei, the button with the names
 * once somebody is, „Gruppenchat öffnen“ and „im Chat“ after; the closed line; the „⋯“ entry for the author only.
 */

const face = (id: string, name: string, over: Partial<FeedBookJoiner> = {}): FeedBookJoiner => ({ memberId: id, name, avatarUrl: null, ...over })
const LENA = face('lena', 'Lena Brandt')
const SOFIA = face('sofia', 'Sofia Mohr')
const GRETA = face('greta', 'Greta Voss')

const call = (over: { post?: Partial<FeedPost>; book?: Partial<FeedBook> } = {}): FeedPost =>
  ({
    id: 'p1',
    authorId: 'mira',
    authorName: 'Mira Schmidt',
    avatarUrl: null,
    kind: 'book',
    visibility: 'all',
    body: '',
    images: [],
    createdAt: '2027-05-01T10:00:00Z',
    editedAt: null,
    pinned: false,
    hidden: false,
    mine: false,
    canEdit: false,
    myReaction: null,
    reactions: {},
    commentCount: 0,
    poll: null,
    book: {
      status: 'buddy',
      title: 'Effi Briest',
      author: 'Theodor Fontane',
      cover: null,
      isbn: null,
      blurb: null,
      progressPage: null,
      pageCount: null,
      rating: null,
      verdict: null,
      startsOn: null,
      quote: null,
      quotePage: null,
      joined: false,
      joinCount: 3,
      joiners: [LENA, SOFIA, GRETA],
      groupId: null,
      inGroup: false,
      invited: false,
      groupOpen: false,
      ...over.book,
    },
    ...over.post,
  }) as FeedPost

const GROUP = { groupId: 'g1', groupOpen: true }
const components = { ...uiStubs, FeedBookChat }
const render = (post: FeedPost, props: Record<string, unknown> = {}) => mount(FeedBookCall, { props: { post, meId: 'me', ...props }, global: { components } })
const has = (w: ReturnType<typeof render>, id: string) => w.find(`[data-testid="${id}"]`).exists()
const text = (w: ReturnType<typeof render>, id: string) => w.get(`[data-testid="${id}"]`).text()

describe('a member who has not joined', () => {
  it('has no chat button, with a group or without (D15)', () => {
    expect(has(render(call()), 'feed.bookChat')).toBe(false)
    const withGroup = render(call({ book: GROUP }))
    expect(has(withGroup, 'feed.bookChat')).toBe(false)
    expect(has(withGroup, 'feed.bookChatJoin')).toBe(false)
    expect(text(withGroup, 'feed.bookJoin')).toBe('Ich bin dabei')
  })

  it('has none after „Ich bin dabei“ either while no group exists', () => {
    const w = render(call({ book: { joined: true } }))
    expect(text(w, 'feed.bookJoin')).toBe('Du bist dabei')
    expect(has(w, 'feed.bookChat')).toBe(false)
  })
})

describe('an invited member', () => {
  const invited = () => call({ book: { joined: true, invited: true, ...GROUP } })

  it('reads „Gruppenchat beitreten“ under „Du bist dabei“, and one tap joins with no prompt', async () => {
    const w = render(invited())
    expect(text(w, 'feed.bookJoin')).toBe('Du bist dabei')
    expect(w.get('[data-testid="feed.bookJoin"]').attributes('aria-pressed')).toBe('true')
    expect(text(w, 'feed.bookChatJoin')).toBe('Gruppenchat beitreten')
    await w.get('[data-testid="feed.bookChatJoin"]').trigger('click')
    expect(w.emitted('joinChat')).toHaveLength(1)
    expect(has(w, 'feed.chatPrompt')).toBe(false)
  })

  it('is „in“ once in the group: „Zum Gruppenchat“ opens it', async () => {
    const w = render(call({ book: { joined: true, inGroup: true, ...GROUP } }))
    expect(text(w, 'feed.bookChatEnter')).toBe('Zum Gruppenchat')
    expect(has(w, 'feed.bookChatJoin')).toBe(false)
    await w.get('[data-testid="feed.bookChatEnter"]').trigger('click')
    expect(w.emitted('openChat')).toHaveLength(1)
  })

  it('is invited again after she left the chat herself (the group is open, she joined the read)', () => {
    expect(text(render(invited()), 'feed.bookChatJoin')).toBe('Gruppenchat beitreten')
  })

  it('has no chat button when an admin removed her (open group, joined, neither in nor invited)', () => {
    const w = render(call({ book: { joined: true, ...GROUP } }))
    expect(has(w, 'feed.bookChat')).toBe(false)
  })

  it('reads the quiet line when the author closed the chat (D17)', () => {
    const w = render(call({ book: { joined: true, groupId: 'g1', groupOpen: false } }))
    expect(text(w, 'feed.bookChatClosed')).toBe('Der Gruppenchat nimmt gerade niemanden neu auf.')
    expect(has(w, 'feed.bookChatJoin')).toBe(false)
  })
})

describe('the prompt (mock g18)', () => {
  it('rises right after a late „Ich bin dabei“, and „Nicht jetzt“ leaves the button', async () => {
    const w = render(call({ book: { joined: false, invited: false, ...GROUP } }))
    await w.get('[data-testid="feed.bookJoin"]').trigger('click')
    expect(w.emitted('setJoined')![0]).toEqual([true])
    expect(has(w, 'feed.chatPrompt')).toBe(false)
    // The answer arrives: she is in the call and invited.
    await w.setProps({ post: call({ book: { joined: true, invited: true, ...GROUP } }) })
    expect(has(w, 'feed.chatPrompt')).toBe(true)
    expect(w.emitted('promptOpened')).toHaveLength(1)
    expect(text(w, 'feed.chatPromptText')).toBe('Mira hat einen Gruppenchat für „Effi Briest“ eröffnet. Beitreten?')
    await w.get('[data-testid="feed.chatPromptLater"]').trigger('click')
    expect(w.emitted('dismissChat')).toHaveLength(1)
    expect(w.emitted('joinChat')).toBeUndefined()
    expect(has(w, 'feed.chatPrompt')).toBe(false)
    expect(text(w, 'feed.bookChatJoin')).toBe('Gruppenchat beitreten')
  })

  it('does not rise when no group is open or when she was not the one who tapped', async () => {
    const closed = render(call({ book: { joined: false, groupId: 'g1', groupOpen: false } }))
    await closed.get('[data-testid="feed.bookJoin"]').trigger('click')
    await closed.setProps({ post: call({ book: { joined: true, groupId: 'g1', groupOpen: false } }) })
    expect(has(closed, 'feed.chatPrompt')).toBe(false)

    const other = render(call({ book: { joined: false, ...GROUP } }))
    await other.setProps({ post: call({ book: { joined: true, invited: true, ...GROUP } }) })
    expect(has(other, 'feed.chatPrompt')).toBe(false)
  })

  it('„Beitreten“ joins and closes it; Escape or Back count as „Nicht jetzt“', async () => {
    const w = render(call({ book: { joined: false, ...GROUP } }))
    await w.get('[data-testid="feed.bookJoin"]').trigger('click')
    await w.setProps({ post: call({ book: { joined: true, invited: true, ...GROUP } }) })
    await w.get('[data-testid="feed.chatPromptJoin"]').trigger('click')
    expect(w.emitted('joinChat')).toHaveLength(1)
    expect(w.emitted('dismissChat')).toBeUndefined()
    expect(has(w, 'feed.chatPrompt')).toBe(false)

    const esc = render(call({ book: { joined: true, invited: true, ...GROUP } }), { prompt: true })
    expect(has(esc, 'feed.chatPrompt')).toBe(true)
    esc.findComponent({ name: 'UiSheet' }).vm.$emit('update:open', false)
    await esc.vm.$nextTick()
    expect(esc.emitted('dismissChat')).toHaveLength(1)
    expect(has(esc, 'feed.chatPrompt')).toBe(false)
  })

  it('opens from the push (`prompt`) when invited, and shows who is in once the page has read it', async () => {
    const w = render(call({ book: { joined: true, invited: true, ...GROUP } }), { prompt: true })
    expect(has(w, 'feed.chatPrompt')).toBe(true)
    expect(w.emitted('promptOpened')).toHaveLength(1)
    expect(has(w, 'feed.chatPromptMembers')).toBe(false)
    await w.setProps({
      preview: { conversationId: 'g1', title: 'Effi Briest', bookCover: null, openedBy: { memberId: 'mira', name: 'Mira', avatarUrl: null }, memberCount: 3, faces: [LENA, SOFIA, GRETA] },
    })
    expect(text(w, 'feed.chatPromptMembers')).toBe('Lena und 2 weitere sind schon drin')
  })

  it('opens the chat, not the prompt, when she is in already (another device)', () => {
    const w = render(call({ book: { joined: true, inGroup: true, ...GROUP } }), { prompt: true })
    expect(has(w, 'feed.chatPrompt')).toBe(false)
    expect(w.emitted('openChat')).toHaveLength(1)
  })
})

describe('taking „Ich bin dabei“ back', () => {
  it('asks first while she is in the chat (§ UI), then leaves; the chat button is gone with her join', async () => {
    const w = render(call({ book: { joined: true, inGroup: true, ...GROUP } }))
    await w.get('[data-testid="feed.bookJoin"]').trigger('click')
    expect(w.emitted('setJoined')).toBeUndefined()
    expect(w.get('[data-testid="feed.leaveReadAsk"]').text()).toContain('Doch nicht dabei?')
    expect(w.get('[data-testid="feed.leaveReadAsk"]').text()).toContain('Du verlässt damit auch den Gruppenchat.')
    await w.get('[data-testid="feed.leaveReadAsk.confirm"]').trigger('click')
    expect(w.emitted('setJoined')![0]).toEqual([false])
    await w.setProps({ post: call({ book: { joined: false, invited: false, inGroup: false, ...GROUP } }) })
    expect(has(w, 'feed.bookChat')).toBe(false)
    expect(text(w, 'feed.bookJoin')).toBe('Ich bin dabei')
  })

  it('needs no question while she is only invited, and the chat button goes at once', async () => {
    const w = render(call({ book: { joined: true, invited: true, ...GROUP } }))
    await w.get('[data-testid="feed.bookJoin"]').trigger('click')
    expect(w.emitted('setJoined')![0]).toEqual([false])
    await w.setProps({ post: call({ book: { joined: false, invited: false, ...GROUP } }) })
    expect(has(w, 'feed.bookChatJoin')).toBe(false)
  })
})

describe('the author', () => {
  const mine = (book: Partial<FeedBook> = {}) => call({ post: { mine: true }, book })

  it('has no join button and, while nobody is dabei, a line and no button', () => {
    const w = render(mine({ joinCount: 0, joiners: [] }))
    expect(has(w, 'feed.bookJoin')).toBe(false)
    expect(text(w, 'feed.bookChatNone')).toContain('Noch kein Gruppenchat')
    expect(text(w, 'feed.bookChatNone')).toContain('Erstellen kannst du ihn, sobald jemand dabei ist.')
    expect(has(w, 'feed.bookChatCreate')).toBe(false)
  })

  it('gets the button with the names once somebody is dabei', async () => {
    const w = render(mine())
    expect(text(w, 'feed.bookChatCreate')).toBe('Gruppenchat erstellen')
    expect(text(w, 'feed.bookChatInvites')).toBe('Lena, Sofia und Greta bekommen eine Einladung.')
    await w.get('[data-testid="feed.bookChatCreate"]').trigger('click')
    // The question is asked once for the Feed (FeedBookHost): the card only says she wants it.
    expect(w.emitted('createChat')).toHaveLength(1)
  })

  it('names two and counts the rest, and one alone', () => {
    const many = render(mine({ joinCount: 6 }))
    expect(text(many, 'feed.bookChatInvites')).toBe('Lena, Sofia und 4 weitere bekommen eine Einladung.')
    const one = render(mine({ joinCount: 1, joiners: [LENA] }))
    expect(text(one, 'feed.bookChatInvites')).toBe('Lena bekommt eine Einladung.')
  })

  it('opens the group once it exists, also after she closed the door', async () => {
    for (const groupOpen of [true, false]) {
      const w = render(mine({ inGroup: true, groupId: 'g1', groupOpen }))
      expect(text(w, 'feed.bookChatOpen')).toBe('Gruppenchat öffnen')
      await w.get('[data-testid="feed.bookChatOpen"]').trigger('click')
      expect(w.emitted('openChat')).toHaveLength(1)
    }
  })

  it('comes back with „Gruppenchat beitreten“ after she left it', () => {
    expect(text(render(mine({ invited: true, ...GROUP })), 'feed.bookChatJoin')).toBe('Gruppenchat beitreten')
  })
})

describe('„im Chat“ in „Wer liest mit?“', () => {
  const list = (joiners: FeedBookJoiner[]) => mount(FeedBookJoinerList, { props: { joiners, meId: 'mira' }, global: { components: uiStubs } })

  it('stands after each joiner who is in, for the author', () => {
    const rows = list([face('lena', 'Lena Brandt', { inChat: true }), face('sofia', 'Sofia Mohr', { inChat: false })]).findAll('[data-testid="feed.joiner"]')
    expect(rows[0]!.text()).toContain('im Chat')
    expect(rows[0]!.attributes('aria-label')).toBe('Lena Brandt, im Chat')
    expect(rows[1]!.text()).not.toContain('im Chat')
    expect(rows[1]!.attributes('aria-label')).toBe('Sofia Mohr, Profil öffnen')
  })

  it('stands nowhere when the database did not say (everybody but the author)', () => {
    expect(list([LENA, SOFIA]).text()).not.toContain('im Chat')
  })

  it('opens her profile', async () => {
    const w = list([LENA])
    await w.get('[data-testid="feed.joiner"]').trigger('click')
    expect(w.emitted('member')![0]).toEqual(['lena'])
  })

  it('shows the sheet’s chat lines too: the same button as the card, and a line for those who wait', async () => {
    const sheet = (props: Record<string, unknown>) => mount(FeedBookChat, { props: { variant: 'sheet', ...props }, global: { components: uiStubs } })
    expect(sheet({ state: 'authorOpen' }).get('[data-testid="feed.bookChatOpen"]').text()).toBe('Gruppenchat öffnen')
    expect(sheet({ state: 'in' }).get('[data-testid="feed.bookChatEnter"]').text()).toBe('Zum Gruppenchat')
    expect(sheet({ state: 'none', joined: false, groupExists: true }).text()).toBe('Wer mitliest, wird in den Gruppenchat eingeladen.')
    expect(sheet({ state: 'none', joined: true, groupExists: false, authorName: 'Mira' }).text()).toBe(
      'Noch kein Gruppenchat. Eröffnet Mira einen, wirst du eingeladen.',
    )
    expect(sheet({ state: 'removed' }).text()).toBe('')
  })
})

describe('the „⋯“ entry on a call (D17, mock g15)', () => {
  const menu = (props: { mine: boolean; hasGroup: boolean; open: boolean }) => mount(FeedBookChatMenu, { props, global: { components: uiStubs } })

  it('offers the author to close the door, and to open it again', async () => {
    const open = menu({ mine: true, hasGroup: true, open: true })
    expect(open.get('[data-testid="feed.chatClose"]').text()).toBe('Keine neuen Mitglieder im Gruppenchat')
    expect(open.text()).toContain('Wer schon drin ist, schreibt weiter.')
    await open.get('[data-testid="feed.chatClose"]').trigger('click')
    expect(open.emitted('toggle')![0]).toEqual([false])

    const closed = menu({ mine: true, hasGroup: true, open: false })
    expect(closed.get('[data-testid="feed.chatOpen"]').text()).toBe('Gruppenchat für Mitlesende öffnen')
    await closed.get('[data-testid="feed.chatOpen"]').trigger('click')
    expect(closed.emitted('toggle')![0]).toEqual([true])
  })

  it('is never on anybody else’s post, and not before the group exists', () => {
    expect(menu({ mine: false, hasGroup: true, open: true }).find('[data-testid="feed.chatMenu"]').exists()).toBe(false)
    expect(menu({ mine: true, hasGroup: false, open: false }).find('[data-testid="feed.chatMenu"]').exists()).toBe(false)
  })
})
