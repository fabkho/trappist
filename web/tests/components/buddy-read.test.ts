import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { defineComponent, h } from 'vue'
import UiBubble from '#layers/ui/app/components/ui/Bubble.vue'
import UiConfirm from '#layers/ui/app/components/ui/Confirm.vue'
import UiThreadRow from '#layers/ui/app/components/ui/ThreadRow.vue'
import BuddyChapterHead from '~/components/buddy/BuddyChapterHead.vue'
import BuddyChaptersSheet from '~/components/buddy/BuddyChaptersSheet.vue'
import BuddyEditSheet from '~/components/buddy/BuddyEditSheet.vue'
import BuddyInsertSheet from '~/components/buddy/BuddyInsertSheet.vue'
import BuddyMarkerSheet from '~/components/buddy/BuddyMarkerSheet.vue'
import BuddyReadPill from '~/components/buddy/BuddyReadPill.vue'
import type { BuddyReadSummary } from '~/data/buddyReads'
import { buddyRead as copy } from '~/copy/buddyRead'
import { uiStubs } from './stubs'

/**
 * The buddy read's own pieces (docs/plans/groups.md, G12, mock g10–g14), rendered with the base's components where the rule is
 * theirs: a veiled row's name and no title (`UiThreadRow`), the spoiler veil that keeps the words and the photo out of the
 * accessibility tree (`UiBubble` `veiled`), and the app's props-only parts: the pill whose counts never carry text, the marker
 * sheet's radios, no admin entries for a member.
 */

// What the base asks of a Nuxt app: auto-imports, and its words from the app's config (German).
for (const [name, value] of Object.entries(vue)) if (/^(use|on[A-Z]|to[A-Z]|ref$|computed$|watch|reactive$|shallow|nextTick$)/.test(name)) (globalThis as Record<string, unknown>)[name] = value
vi.stubGlobal('defineAppConfig', (config: unknown) => config)
const appConfig = (await import('~/app.config')).default as { ui: { text: unknown } }
;(globalThis as Record<string, unknown>).useAppConfig = () => appConfig

// The book search is the wizard's (a store of its own); the setup sheet only opens it.
vi.mock('~/components/wizard/BookSearchPalette.vue', () => ({ default: { name: 'BookSearchPalette', render: () => null } }))

const read = (over: Partial<BuddyReadSummary> = {}): BuddyReadSummary => ({
  id: 'r1',
  status: 'active',
  book: { title: 'Effi Briest', author: 'Theodor Fontane', cover: null, isbn: null, coverPath: null },
  sourceId: null,
  chapterCount: 22,
  readThrough: 6,
  readThroughTitle: 'Kapitel 6',
  unread: 4,
  createdAt: '2027-05-03T10:00:00Z',
  finishedAt: null,
  archivedAt: null,
  ...over,
})

describe('a chapter row', () => {
  it('is one button named by its number, title and counts, with the faces as decoration', () => {
    const row = mount(UiThreadRow, {
      props: { number: 7, label: 'Kapitel 7', title: 'Die Reise', count: 12, unread: 3, faces: [{ initials: 'L', label: 'Lena' }], facesLabel: 'Lena ist hier' },
      global: { components: stubs() },
    })
    expect(row.element.tagName).toBe('BUTTON')
    expect(row.attributes('aria-label')).toBe('Kapitel 7, Die Reise, 12 Kommentare, 3 neu, Lena ist hier')
  })

  it('a veiled row says its number, count and „verborgen“, never its title nor a new dot', () => {
    const row = mount(UiThreadRow, {
      props: { number: 9, label: 'Kapitel 9', title: 'Effis Tod', count: 12, unread: 5, veiled: true },
      global: { components: stubs() },
    })
    expect(row.attributes('aria-label')).toBe('Kapitel 9, 12 Kommentare, verborgen')
    expect(row.html()).not.toContain('Effis Tod')
    expect(row.find('[data-testid="thread.unread"]').exists()).toBe(false)
  })
})

describe('a spoiler comment', () => {
  const item = {
    key: 'k1',
    id: 'm1',
    senderId: 'berit',
    kind: 'text',
    body: 'Der Gärtner war es',
    createdAt: '2027-05-03T10:00:00Z',
    readAt: null,
    mine: false,
    delivery: 'sent',
    error: null,
    media: null,
    reactions: [],
    myReaction: null,
    quote: null,
  }

  it('is one button, „Spoiler · Zum Lesen antippen“; its words are out of sight and inert, so out of the accessibility tree', async () => {
    const bubble = mount(UiBubble, { props: { item: item as never, veiled: true }, global: { components: stubs() } })
    const veil = bubble.get('[data-testid="chat.veil"]')
    expect(veil.text()).toBe('Spoiler · Zum Lesen antippen')
    const words = bubble.findAll('div').find((d) => d.text().includes('Der Gärtner war es') && d.classes().includes('invisible'))!
    expect(words.exists()).toBe(true)
    expect(words.attributes('inert')).toBeDefined()
    await veil.trigger('click')
    expect(bubble.emitted('reveal')).toEqual([['k1']])
  })

  it('hides a photo the same way: not drawn at all', () => {
    const photo = { ...item, kind: 'media', body: '', media: { kind: 'image', url: 'https://signed.test/p.jpg', path: 'a/b.jpg', width: 2, height: 2, removed: false, unavailable: false, durationMs: null, peaks: null, mime: null } }
    const veiled = mount(UiBubble, { props: { item: photo as never, veiled: true }, global: { components: stubs() } })
    expect(veiled.html()).not.toContain('https://signed.test/p.jpg')
    expect(veiled.get('[data-testid="chat.veil"]').text()).toBe('Spoiler · Zum Lesen antippen')
    const open = mount(UiBubble, { props: { item: photo as never }, global: { components: stubs() } })
    expect(open.html()).toContain('https://signed.test/p.jpg')
  })

  it('shows its words once revealed', () => {
    const bubble = mount(UiBubble, { props: { item: item as never, veiled: false }, global: { components: stubs() } })
    expect(bubble.find('[data-testid="chat.veil"]').exists()).toBe(false)
    expect(bubble.text()).toContain('Der Gärtner war es')
  })
})

describe('the pill', () => {
  it('names the book, her chapter and the news, and opens the read', async () => {
    const pill = mount(BuddyReadPill, { props: { reads: [read()] }, global: { components: uiStubs } })
    expect(pill.get('[data-testid="buddy.pillText"]').text()).toBe('Buddy-Read · Effi Briest · bis Kapitel 6 · 4 neu')
    await pill.get('[data-testid="buddy.pill"]').trigger('click')
    expect(pill.emitted('open')).toEqual([['r1']])
  })

  it('says a custom chapter by its title: „bis Prolog“', () => {
    const pill = mount(BuddyReadPill, { props: { reads: [read({ readThrough: 2, readThroughTitle: 'Prolog' })] }, global: { components: uiStubs } })
    expect(pill.get('[data-testid="buddy.pillText"]').text()).toBe('Buddy-Read · Effi Briest · bis Prolog · 4 neu')
  })

  it('leaves out what has nothing to say', () => {
    const pill = mount(BuddyReadPill, { props: { reads: [read({ readThrough: 0, readThroughTitle: null, unread: 0 })] }, global: { components: uiStubs } })
    expect(pill.get('[data-testid="buddy.pillText"]').text()).toBe('Buddy-Read · Effi Briest')
  })

  it('says only a number for several, and lists them in a sheet', async () => {
    const reads = [read(), read({ id: 'r2', book: { title: 'Emma', author: null, cover: null, isbn: null, coverPath: null }, unread: 1 }), read({ id: 'r3', unread: 0 })]
    const pill = mount(BuddyReadPill, { props: { reads }, global: { components: uiStubs } })
    expect(pill.get('[data-testid="buddy.pillText"]').text()).toBe('3 Buddy-Reads · 5 neu')
    await pill.get('[data-testid="buddy.pill"]').trigger('click')
    expect(pill.findAll('[data-testid="buddy.pillRow"]')).toHaveLength(3)
    await pill.findAll('[data-testid="buddy.pillRow"]')[1]!.trigger('click')
    expect(pill.emitted('open')).toEqual([['r2']])
  })

  it('carries counts and names only: nothing it draws is a comment\'s words', () => {
    const pill = mount(BuddyReadPill, { props: { reads: [read()] }, global: { components: uiStubs } })
    expect(pill.text()).toMatch(/^Buddy-Read · Effi Briest · bis Kapitel 6 · 4 neu$/)
    expect(Object.keys(read())).not.toContain('body')
  })

  it('is not there without a read', () => {
    expect(mount(BuddyReadPill, { props: { reads: [] }, global: { components: uiStubs } }).find('[data-testid="buddy.pill"]').exists()).toBe(false)
  })
})

describe('„Wie weit bist du?“', () => {
  const chapters = [1, 2, 3].map((n) => ({ id: `k${n}`, position: n, kind: 'chapter' as const, title: `Kapitel ${n}`, pages: null, count: 0, unread: 0 })).concat([{ id: 'k4', position: 4, kind: 'end' as never, title: 'Das ganze Buch', pages: null, count: 0, unread: 0 }])

  it('is a group of native radios, „Noch nicht angefangen“ first, her chapter checked, the whole book no choice', () => {
    const sheet = mount(BuddyMarkerSheet, { props: { open: true, chapters, current: 2 }, global: { components: uiStubs } })
    const radios = sheet.findAll('input[type="radio"]')
    expect(radios).toHaveLength(4)
    expect(sheet.find('fieldset legend').text()).toBe('Dein Stand')
    expect(sheet.findAll('label').map((l) => l.text())).toEqual(['Noch nicht angefangen', 'Bis Kapitel 1', 'Bis Kapitel 2', 'Bis Kapitel 3'])
    expect(radios.map((r) => (r.element as HTMLInputElement).checked)).toEqual([false, false, true, false])
    expect(sheet.get('[data-testid="buddy.markerNote"]').text()).toBe('Die anderen sehen nur das Kapitel, nie die Seite.')
  })

  it('saves the chosen one', async () => {
    const sheet = mount(BuddyMarkerSheet, { props: { open: true, chapters, current: 0 }, global: { components: uiStubs } })
    await sheet.get('[data-testid="buddy.markerOption.3"]').setValue(true)
    sheet.getComponent(uiStubs.UiSheet).vm.$emit('action')
    expect(sheet.emitted('save')).toEqual([[3]])
  })
})

describe('„Kapitel einteilen“', () => {
  const sheet = (props: Record<string, unknown> = {}) => mount(BuddyChaptersSheet, { props: { open: true, mode: 'divide', ...props }, global: { components: { ...uiStubs, UiSegmented: segmented(), UiField: field(), UiPill: pill(), ErrorBanner: { template: '<p><slot /></p>' } } } })

  it('previews the chapters and the whole book last as the number is typed', async () => {
    const wrapper = sheet()
    await wrapper.get('[data-testid="buddy.setupCount"]').setValue('3')
    expect(wrapper.findAll('[data-testid="buddy.setupPreviewRow"]').map((r) => r.text())).toEqual(['Kapitel 1', 'Kapitel 2', 'Kapitel 3'])
    expect(wrapper.get('[data-testid="buddy.setupPreviewEnd"]').text()).toBe('Das ganze Buch')
  })

  it('offers „je 2“ and „je 3 zusammen“ only above 30 chapters', async () => {
    const wrapper = sheet()
    await wrapper.get('[data-testid="buddy.setupCount"]').setValue('30')
    expect(wrapper.find('[data-testid="buddy.setupGrouping"]').exists()).toBe(false)
    await wrapper.get('[data-testid="buddy.setupCount"]').setValue('40')
    expect(wrapper.findAll('[data-testid^="buddy.setupGrouping."]').map((b) => b.text())).toEqual(['einzeln', 'je 2 zusammen', 'je 3 zusammen'])
    await wrapper.get('[data-testid="buddy.setupGrouping.2"]').trigger('click')
    expect(wrapper.findAll('[data-testid="buddy.setupPreviewRow"]')).toHaveLength(20)
    expect(wrapper.findAll('[data-testid="buddy.setupPreviewRow"]')[0]!.text()).toBe('Kapitel 1–2')
  })

  it('divides by pages with the pages beside each part', async () => {
    const wrapper = sheet()
    wrapper.getComponent({ name: 'Segmented' }).vm.$emit('update:modelValue', 'pages')
    await wrapper.vm.$nextTick()
    await wrapper.get('[data-testid="buddy.setupPages"]').setValue('120')
    expect(wrapper.findAll('[data-testid="buddy.setupPreviewRow"] span').map((r) => r.text())).toEqual(['Kapitel 1', 'S. 1–50', 'Kapitel 2', 'S. 51–100', 'Kapitel 3', 'S. 101–120'])
  })

  it('says a number outside 1–100 is wrong and offers no division for it', async () => {
    const wrapper = sheet()
    await wrapper.get('[data-testid="buddy.setupCount"]').setValue('101')
    expect(wrapper.find('[data-testid="buddy.setupPreviewRow"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Bitte gib zwischen 1 und 100 Kapitel an.')
  })
})

describe('a chapter thread\'s head', () => {
  it('is the chapter, its title, the book small and the count', () => {
    const head = mount(BuddyChapterHead, { props: { label: 'Kapitel 7', title: 'Die Reise', book: { title: 'Effi Briest', author: null, cover: null }, count: 12 }, global: { components: uiStubs } })
    expect(head.get('[data-testid="buddy.threadLabel"]').text()).toBe('Kapitel 7')
    expect(head.get('[data-testid="buddy.threadTitle"]').text()).toBe('Die Reise')
    expect(head.get('[data-testid="buddy.threadMeta"]').text()).toBe('Effi Briest · 12 Kommentare')
  })

  it('does not say the chapter\'s own number twice', () => {
    const head = mount(BuddyChapterHead, { props: { label: 'Kapitel 7', title: 'Kapitel 7', book: { title: 'Effi Briest', author: null, cover: null }, count: 1 }, global: { components: uiStubs } })
    expect(head.find('[data-testid="buddy.threadTitle"]').exists()).toBe(false)
    expect(head.get('[data-testid="buddy.threadMeta"]').text()).toBe('Effi Briest · 1 Kommentar')
  })
})

describe('the buddy read\'s screen', () => {
  const insertSheet = (wrapper: ReturnType<typeof mount>) => wrapper.findAllComponents(actionSheet).find((c) => c.props('testid') === 'buddy.insertSheet')!
  const chapters = [1, 2, 3].map((n) => ({ id: `k${n}`, position: n, kind: 'chapter' as const, title: ['Prolog', 'Kapitel 1', 'Effis Tod'][n - 1]!, pages: null as [number, number] | null, count: 12, unread: n === 1 ? 3 : 5 }))
  const data = (over: Record<string, unknown> = {}) => ({
    id: 'r1',
    conversationId: 'g1',
    book: { title: 'Effi Briest', author: 'Theodor Fontane', cover: null, isbn: null, coverPath: null },
    status: 'active',
    sourceId: null,
    chaptersFrom: 'count',
    createdAt: '2027-05-03T10:00:00Z',
    chapters: [...chapters, { id: 'k4', position: 4, kind: 'end', title: 'Das ganze Buch', pages: null, count: 0, unread: 0 }],
    marks: [{ memberId: 'lena', name: 'Lena Brandt', avatarUrl: null, readThrough: 1 }],
    readThrough: 1,
    canManage: false,
    ...over,
  })

  async function screen(over: Record<string, unknown> = {}, options: { realSheets?: boolean } = {}) {
    const { createPinia, setActivePinia } = await import('pinia')
    const { useBuddyReadStore } = await import('~/stores/buddyRead')
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.stubGlobal('definePageMeta', () => undefined)
    vi.stubGlobal('useHead', () => undefined)
    vi.stubGlobal('useBackend', () => null)
    vi.stubGlobal('navigateTo', vi.fn())
    vi.stubGlobal('useRoute', () => ({ params: { id: 'g1', read: 'r1' } }))
    // The base's confirm asks the router for the system Back (`useBackDismiss`); there is no router under a test.
    vi.stubGlobal('useRouter', () => ({
      beforeEach: () => undefined,
      beforeResolve: () => undefined,
      afterEach: () => undefined,
      onError: () => undefined,
      options: { history: { go: () => undefined } },
      currentRoute: { value: { fullPath: '/friends/g1/lesen/r1' } },
    }))
    vi.stubGlobal('useRealtimeStore', undefined)
    const { useSessionStore } = await import('~/stores/session')
    useSessionStore().user = { id: 'me' } as never
    useBuddyReadStore().reads.r1 = data(over) as never
    const Page = (await import('~/pages/lesen.vue')).default
    const UiTopBar = defineComponent({ props: { backLabel: String, backTestid: String }, emits: ['back'], setup: (_p, { slots }) => () => h('div', [slots.trailing?.()]) })
    const passthrough = (tag: string) => defineComponent({ inheritAttrs: false, setup: (_p, { slots, attrs }) => () => h(tag, attrs, slots.default?.()) })
    const sheets = options.realSheets
      ? { BuddyEditSheet, BuddyInsertSheet, UiSegmented: segmented(), UiField: field(), UiPill: pill(), UiIcon: uiStubs.UiIcon, UiSheet: actionSheet }
      : { BuddyEditSheet: passthrough('div'), BuddyInsertSheet: passthrough('div') }
    return mount(Page, {
      global: {
        plugins: [pinia],
        // The base's dialogs teleport to `<body>`; a test reads them where the page mounts them.
        stubs: { Teleport: true },
        components: {
          ...uiStubs,
          UiTopBar,
          UiThreadRow,
          // The base's own confirm, so a test reads the words it actually says (its Cancel is `cancelLabel` where the app names one).
          UiConfirm,
          UiRoundButton: passthrough('button'),
          UiEmptyState: defineComponent({ props: { title: String, text: String, screen: String }, setup: (p, { slots }) => () => h('section', [h('h2', p.title), h('p', p.text), slots.default?.()]) }),
          UiSkeleton: passthrough('div'),
          ErrorBanner: passthrough('p'),
          BuddyMarkerSheet: passthrough('div'),
          ...sheets,
          BuddyChaptersSheet: passthrough('div'),
        },
      },
    })
  }

  it('lists the chapters: an open one with its title, a veiled one (past her marker) without it, and the whole book last', async () => {
    const wrapper = await screen()
    const rows = wrapper.findAll('[data-testid="buddy.chapter.row"]')
    expect(rows.map((r) => r.attributes('aria-label'))).toEqual([
      'Kapitel, Prolog, 12 Kommentare, 3 neu, Lena ist hier',
      'Kapitel 1, 12 Kommentare, verborgen',
      'Kapitel, 12 Kommentare, verborgen',
      'Ende, 0 Kommentare, verborgen',
    ])
    // The title „Effis Tod“ is nowhere in the page: it can spoil. A division's own „Kapitel 1“ says nothing, so a veiled row keeps it.
    expect(wrapper.html()).not.toContain('Effis Tod')
    // The mono column: the division's number, a dot for a chapter an admin named (a position is no number once one is inserted).
    expect(wrapper.findAll('[data-testid="buddy.chapter.row"]').map((r) => r.find('span').text())).toEqual(['·', '1', '·', 'Ende'])
    expect(wrapper.get('[data-testid="buddy.stand"]').text()).toContain('Bis Prolog gelesen')
  })

  it('asks before it opens a veiled chapter, and opens an open one at once', async () => {
    const wrapper = await screen()
    const rows = wrapper.findAll('[data-testid="buddy.chapter.row"]')
    await rows[0]!.trigger('click')
    expect(globalThis.navigateTo).toHaveBeenCalledWith('/friends/g1/lesen/r1/1')
    vi.mocked(globalThis.navigateTo).mockClear()
    await rows[2]!.trigger('click')
    expect(globalThis.navigateTo).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="buddy.peek"]').text()).toContain('Dieses Kapitel kann dir etwas verraten.')
    expect(wrapper.get('[data-testid="buddy.peek"]').text()).toContain('Du bist bis Prolog.')
    await wrapper.get('[data-testid="buddy.peek.confirm"]').trigger('click')
    expect(globalThis.navigateTo).toHaveBeenCalledWith('/friends/g1/lesen/r1/3')
  })

  it('offers „Lieber nicht“ where Cancel stands, and that answer only closes the question', async () => {
    // A peek is remembered on the device (`store.peeked`, localStorage): a fresh one, so chapter 3 is still veiled.
    window.localStorage.clear()
    const wrapper = await screen()
    await wrapper.findAll('[data-testid="buddy.chapter.row"]')[2]!.trigger('click')
    const cancel = wrapper.get('[data-testid="buddy.peek.cancel"]')
    // Not the app's own „Abbrechen“ (app.config.ts): the veil is a courtesy, keeping it is no cancellation.
    expect(cancel.text()).toBe('Lieber nicht')
    await cancel.trigger('click')
    // Cancel keeps its job: the dialog closes and the veiled chapter stays shut.
    const open = wrapper.findAllComponents(UiConfirm).some((c) => c.props('testid') === 'buddy.peek' && c.props('open'))
    expect(open).toBe(false)
    expect(globalThis.navigateTo).not.toHaveBeenCalled()
  })

  it('has no admin entries for a member: no ⋯, no „Kapitel einteilen“', async () => {
    const wrapper = await screen({ canManage: false })
    expect(wrapper.find('[data-testid="buddy.menu"]').exists()).toBe(false)
    const empty = await screen({ canManage: false, chapters: [], chaptersFrom: null, readThrough: 0 })
    expect(empty.text()).toContain('Noch keine Kapitel.')
    expect(empty.text()).toContain('Die Admins teilen sie ein.')
    expect(empty.find('[data-testid="buddy.divide"]').exists()).toBe(false)
  })

  it('lets an admin insert a chapter behind another: ⋯, „Kapitel bearbeiten“, the +, a quick pick, „Einfügen“; the call names the chapter it goes in front of', async () => {
    const wrapper = await screen({ canManage: true }, { realSheets: true })
    const { useBuddyReadStore } = await import('~/stores/buddyRead')
    const add = vi.spyOn(useBuddyReadStore(), 'addChapter').mockResolvedValue(null)
    await wrapper.get('[data-testid="buddy.menu"]').trigger('click')
    await wrapper.get('[data-testid="buddy.menuEdit"]').trigger('click')
    // „Kapitel 1“ is the second chapter: the + at it, „Danach“ (the default) is in front of the third.
    await wrapper.get('[data-testid="buddy.editInsert.2"]').trigger('click')
    expect(wrapper.find('[data-testid="buddy.editList"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="buddy.insertWhere"]').text()).toBe('Nach „Kapitel 1“')
    await wrapper.get('[data-testid="buddy.insertPick.Zwischenspiel"]').trigger('click')
    insertSheet(wrapper).vm.$emit('action')
    await vue.nextTick()
    expect(add).toHaveBeenCalledWith('r1', 'Zwischenspiel', 'k3')
  })

  it('„Davor“ goes in front of the chapter itself, and a refusal stays in the sheet in her words', async () => {
    const wrapper = await screen({ canManage: true }, { realSheets: true })
    const { useBuddyReadStore } = await import('~/stores/buddyRead')
    const add = vi.spyOn(useBuddyReadStore(), 'addChapter').mockResolvedValue('Dieses Kapitel gibt es nicht mehr.')
    await wrapper.get('[data-testid="buddy.menu"]').trigger('click')
    await wrapper.get('[data-testid="buddy.menuEdit"]').trigger('click')
    await wrapper.get('[data-testid="buddy.editInsert.1"]').trigger('click')
    await wrapper.findAll('[role="radio"]')[0]!.trigger('click')
    await wrapper.get('[data-testid="buddy.insertTitle"]').setValue('Vorwort')
    insertSheet(wrapper).vm.$emit('action')
    await new Promise((resolve) => setTimeout(resolve))
    expect(add).toHaveBeenCalledWith('r1', 'Vorwort', 'k1')
    expect(wrapper.get('[data-testid="buddy.insertError"]').text()).toBe('Dieses Kapitel gibt es nicht mehr.')
  })

  it('gives a member no + and no insert sheet', async () => {
    const wrapper = await screen({ canManage: false }, { realSheets: true })
    expect(wrapper.find('[data-testid^="buddy.editInsert."]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="buddy.insertSheet"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="buddy.menu"]').exists()).toBe(false)
  })

  it('gives an admin the ⋯, and „Kapitel einteilen“ while there are no chapters', async () => {
    const wrapper = await screen({ canManage: true })
    expect(wrapper.find('[data-testid="buddy.menu"]').exists()).toBe(true)
    const empty = await screen({ canManage: true, chapters: [], chaptersFrom: null, readThrough: 0 })
    expect(empty.get('[data-testid="buddy.divide"]').text()).toBe('Kapitel einteilen')
  })
})

describe('„Wie weit bist du?“ with custom chapters', () => {
  it('names a chapter by its title, whatever its position', () => {
    const chapters = [
      { id: 'p', position: 1, kind: 'chapter' as const, title: 'Prolog' },
      { id: 'k1', position: 2, kind: 'chapter' as const, title: 'Kapitel 1' },
      { id: 'z', position: 3, kind: 'chapter' as const, title: 'Zwischenspiel' },
      { id: 'e', position: 4, kind: 'end' as const, title: 'Das ganze Buch' },
    ].map((c) => ({ ...c, pages: null, count: 0, unread: 0 }))
    const sheet = mount(BuddyMarkerSheet, { props: { open: true, chapters, current: 2 }, global: { components: uiStubs } })
    expect(sheet.findAll('label').map((l) => l.text())).toEqual(['Noch nicht angefangen', 'Bis Prolog', 'Bis Kapitel 1', 'Bis Zwischenspiel'])
    expect(sheet.findAll('input[type="radio"]').map((r) => (r.element as HTMLInputElement).checked)).toEqual([false, false, true, false])
  })
})

describe('the words of a chapter (D26)', () => {
  const chapter = (title: string, kind: 'chapter' | 'end' = 'chapter') => ({ kind, title })

  it('calls a chapter by its title and the end by its own', () => {
    expect(copy.chapterName(chapter('Prolog'))).toBe('Prolog')
    expect(copy.chapterName(chapter('Kapitel 3'))).toBe('Kapitel 3')
    expect(copy.chapterName(chapter('Das ganze Buch', 'end'))).toBe('Das ganze Buch')
  })

  it('keeps a title a veiled row must not say out of it, except the division\'s own', () => {
    expect(copy.veiledName(chapter('Kapitel 3'))).toBe('Kapitel 3')
    expect(copy.veiledName(chapter('Kapitel 1–2'))).toBe('Kapitel 1–2')
    expect(copy.veiledName(chapter('Effis Tod'))).toBe('Dieses Kapitel')
    expect(copy.rowLabel(chapter('Effis Tod'))).toBe('Kapitel')
    expect(copy.rowNumber(chapter('Kapitel 1–2'))).toBe('1–2')
    expect(copy.rowNumber(chapter('Prolog'))).toBe('·')
  })

  it('says the marker and the foot of a thread by title', () => {
    expect(copy.screen.stand('Zwischenspiel')).toBe('Bis Zwischenspiel gelesen')
    expect(copy.screen.stand(null)).toBe('Noch nicht angefangen')
    expect(copy.thread.read('Epilog')).toBe('Epilog gelesen')
    expect(copy.peek.text(null)).toBe('Du hast noch nicht angefangen.')
  })

  it('has a word for a chapter whose title the server kept back', () => {
    expect(copy.chapterName(chapter(''))).toBe('Kapitel')
    expect(copy.veiledName(chapter(''))).toBe('Dieses Kapitel')
    expect(copy.marker.option('', 7)).toBe('Bis Kapitel 7')
    expect(copy.marker.option('Prolog', 1)).toBe('Bis Prolog')
    expect(copy.card.chapter('')).toBe('Kapitel')
  })
})

describe('„Kapitel bearbeiten“ (admins)', () => {
  const chapters = [
    { id: 'k1', position: 1, kind: 'chapter' as const, title: 'Kapitel 1', pages: null, count: 0, unread: 0 },
    { id: 'k2', position: 2, kind: 'chapter' as const, title: 'Kapitel 2', pages: null, count: 0, unread: 0 },
    { id: 'e', position: 3, kind: 'end' as const, title: 'Das ganze Buch', pages: null, count: 0, unread: 0 },
  ]
  const sheet = () => mount(BuddyEditSheet, { props: { open: true, chapters }, global: { components: { ...uiStubs, UiField: field() } } })

  it('has a + on every chapter, the whole book too, named by what it opens', () => {
    const wrapper = sheet()
    expect(wrapper.findAll('[data-testid^="buddy.editInsert."]').map((b) => b.attributes('aria-label'))).toEqual([
      'Kapitel bei Kapitel 1 einfügen',
      'Kapitel bei Kapitel 2 einfügen',
      'Kapitel bei Das ganze Buch einfügen',
    ])
    // The whole book cannot be removed; it can have a chapter put in front of it.
    expect(wrapper.find('[data-testid="buddy.editRemove.3"]').exists()).toBe(false)
  })

  it('says which chapter the + was on', async () => {
    const wrapper = sheet()
    await wrapper.get('[data-testid="buddy.editInsert.2"]').trigger('click')
    expect(wrapper.emitted('insert')).toEqual([[chapters[1]]])
  })
})

// The base's sheet as far as the action goes: a test reads whether „Einfügen“ is available.
const actionSheet = defineComponent({
  props: { open: Boolean, title: { type: String, default: '' }, testid: { type: String, default: '' }, action: { type: String, default: '' }, actionDisabled: Boolean },
  emits: ['update:open', 'action'],
  setup: (props, { slots }) => () => (props.open ? h('div', { role: 'dialog', 'aria-label': props.title }, [h('h2', props.title), slots.default?.()]) : null),
})

describe('„Kapitel einfügen“ (admins)', () => {
  const chapters = [
    { id: 'k1', position: 1, kind: 'chapter' as const, title: 'Kapitel 1', pages: null, count: 0, unread: 0 },
    { id: 'e', position: 2, kind: 'end' as const, title: 'Das ganze Buch', pages: null, count: 0, unread: 0 },
  ]
  const sheet = (props: Record<string, unknown> = {}) =>
    mount(BuddyInsertSheet, {
      props: { open: true, anchor: chapters[0], chapters, ...props },
      global: { components: { ...uiStubs, UiSheet: actionSheet, UiSegmented: segmented(), UiField: field(), UiPill: pill(), ErrorBanner: { template: '<p><slot /></p>' } } },
    })
  const action = (wrapper: ReturnType<typeof sheet>) => wrapper.getComponent(actionSheet).vm.$emit('action')
  const disabled = (wrapper: ReturnType<typeof sheet>) => wrapper.getComponent(actionSheet).props('actionDisabled')

  it('offers „Davor“ and „Danach“, the three quick picks and a free title, and says where it goes', async () => {
    const wrapper = sheet()
    expect(wrapper.findAll('[role="radio"]').map((b) => b.text())).toEqual(['Davor', 'Danach'])
    expect(wrapper.findAll('[data-testid^="buddy.insertPick."]').map((b) => b.text())).toEqual(['Prolog', 'Epilog', 'Zwischenspiel'])
    expect(wrapper.get('[data-testid="buddy.insertWhere"]').text()).toBe('Nach „Kapitel 1“')
    await wrapper.findAll('[role="radio"]')[0]!.trigger('click')
    expect(wrapper.get('[data-testid="buddy.insertWhere"]').text()).toBe('Vor „Kapitel 1“')
  })

  it('takes a quick pick as the title, and the title may be changed after it', async () => {
    const wrapper = sheet()
    await wrapper.get('[data-testid="buddy.insertPick.Prolog"]').trigger('click')
    expect((wrapper.get('[data-testid="buddy.insertTitle"]').element as HTMLInputElement).value).toBe('Prolog')
    await wrapper.get('[data-testid="buddy.insertTitle"]').setValue('Vorwort der Autorin')
    await wrapper.findAll('[role="radio"]')[0]!.trigger('click')
    action(wrapper)
    expect(wrapper.emitted('submit')).toEqual([[{ title: 'Vorwort der Autorin', placement: 'before' }]])
  })

  it('sends nothing without a title, and trims the one typed', async () => {
    const wrapper = sheet()
    expect(disabled(wrapper)).toBe(true)
    action(wrapper)
    expect(wrapper.emitted('submit')).toBeUndefined()
    await wrapper.get('[data-testid="buddy.insertTitle"]').setValue('  Epilog ')
    expect(disabled(wrapper)).toBe(false)
    action(wrapper)
    expect(wrapper.emitted('submit')).toEqual([[{ title: 'Epilog', placement: 'after' }]])
  })

  it('has only „davor“ at the whole book: nothing comes after it', () => {
    const wrapper = sheet({ anchor: chapters[1] })
    expect(wrapper.find('[role="radiogroup"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="buddy.insertWhere"]').text()).toBe('Vor „Das ganze Buch“')
  })

  it('shows what the database answered, and is shut while it works', () => {
    const wrapper = sheet({ error: 'Dieses Kapitel gibt es nicht mehr.', busy: true })
    expect(wrapper.get('[data-testid="buddy.insertError"]').text()).toBe('Dieses Kapitel gibt es nicht mehr.')
    expect(disabled(wrapper)).toBe(true)
  })
})

// ------------------------------------------------------------- small stand-ins

function stubs() {
  return { UiIcon: uiStubs.UiIcon, UiAvatarStack: uiStubs.UiAvatarStack }
}
function segmented() {
  return defineComponent({
    name: 'Segmented',
    props: { modelValue: String, options: { type: Array, default: () => [] }, label: String, testid: String, disabled: Boolean },
    emits: ['update:modelValue'],
    setup: (props, { emit }) => () =>
      h('div', { role: 'radiogroup', 'aria-label': props.label }, (props.options as { value: string; label: string }[]).map((o) => h('button', { role: 'radio', 'aria-checked': props.modelValue === o.value, onClick: () => emit('update:modelValue', o.value) }, o.label))),
  })
}
function field() {
  return defineComponent({
    inheritAttrs: false,
    props: { modelValue: String, label: String, error: { type: String, default: null }, hint: { type: String, default: '' }, id: String },
    emits: ['update:modelValue'],
    setup: (props, { emit, attrs }) => () => h('div', [h('input', { ...attrs, id: props.id, value: props.modelValue, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value) }), props.error ? h('p', props.error) : null]),
  })
}
function pill() {
  return defineComponent({ props: { pressed: Boolean, radio: Boolean }, setup: (_p, { slots, attrs }) => () => h('button', attrs, slots.default?.()) })
}
