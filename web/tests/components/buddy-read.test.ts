import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { defineComponent, h } from 'vue'
import UiBubble from '#layers/ui/app/components/ui/Bubble.vue'
import UiConfirm from '#layers/ui/app/components/ui/Confirm.vue'
import UiThreadRow from '#layers/ui/app/components/ui/ThreadRow.vue'
import BuddyChapterHead from '~/components/buddy/BuddyChapterHead.vue'
import BuddyChaptersSheet from '~/components/buddy/BuddyChaptersSheet.vue'
import BuddyMarkerSheet from '~/components/buddy/BuddyMarkerSheet.vue'
import BuddyReadPill from '~/components/buddy/BuddyReadPill.vue'
import type { BuddyReadSummary } from '~/data/buddyReads'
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

  it('leaves out what has nothing to say', () => {
    const pill = mount(BuddyReadPill, { props: { reads: [read({ readThrough: 0, unread: 0 })] }, global: { components: uiStubs } })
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
  const chapters = [1, 2, 3].map((n) => ({ id: `k${n}`, position: n, kind: 'chapter' as const, title: n === 3 ? 'Effis Tod' : `Titel ${n}`, pages: null as [number, number] | null, count: 12, unread: n === 1 ? 3 : 5 }))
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

  async function screen(over: Record<string, unknown> = {}) {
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
          BuddyEditSheet: passthrough('div'),
          BuddyChaptersSheet: passthrough('div'),
        },
      },
    })
  }

  it('lists the chapters: an open one with its title, a veiled one (past her marker) with its number only, and the whole book last', async () => {
    const wrapper = await screen()
    const rows = wrapper.findAll('[data-testid="buddy.chapter.row"]')
    expect(rows.map((r) => r.attributes('aria-label'))).toEqual([
      'Kapitel 1, Titel 1, 12 Kommentare, 3 neu, Lena ist hier',
      'Kapitel 2, 12 Kommentare, verborgen',
      'Kapitel 3, 12 Kommentare, verborgen',
      'Ende, 0 Kommentare, verborgen',
    ])
    // The title „Effis Tod“ is nowhere in the page: it can spoil.
    expect(wrapper.html()).not.toContain('Effis Tod')
    expect(wrapper.get('[data-testid="buddy.stand"]').text()).toContain('Bis Kapitel 1 gelesen')
  })

  it('asks before it opens a veiled chapter, and opens an open one at once', async () => {
    const wrapper = await screen()
    const rows = wrapper.findAll('[data-testid="buddy.chapter.row"]')
    await rows[0]!.trigger('click')
    expect(globalThis.navigateTo).toHaveBeenCalledWith('/friends/g1/lesen/r1/1')
    vi.mocked(globalThis.navigateTo).mockClear()
    await rows[2]!.trigger('click')
    expect(globalThis.navigateTo).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="buddy.peek"]').text()).toContain('Kapitel 3 kann dir etwas verraten.')
    expect(wrapper.get('[data-testid="buddy.peek"]').text()).toContain('Du bist bis Kapitel 1.')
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

  it('gives an admin the ⋯, and „Kapitel einteilen“ while there are no chapters', async () => {
    const wrapper = await screen({ canManage: true })
    expect(wrapper.find('[data-testid="buddy.menu"]').exists()).toBe(true)
    const empty = await screen({ canManage: true, chapters: [], chaptersFrom: null, readThrough: 0 })
    expect(empty.get('[data-testid="buddy.divide"]').text()).toBe('Kapitel einteilen')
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
