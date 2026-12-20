import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive } from 'vue'
import CommunityNewSheet from '~/components/communities/CommunityNewSheet.vue'
import { uiStubs } from './stubs'

/**
 * „Neue Community“ (components/communities/CommunityNewSheet.vue, docs/plans/chat-list-and-communities.md, C2;
 * mock idea B · Suche zuerst): the serif title on a writing line, the optional circle picture beside it, the flat
 * collapsible member search (collapsed by default; Friends pill and three recent-first suggestions direct-add; the
 * AUSGEWÄHLT label and selected chips stay below the header while folded, and are absent when nobody is picked) and
 * the required description below it (counter and validation), plus the two footer actions („Leer starten“ keeps the
 * picks on an incomplete form). The store and the base's sheet stand in for.
 */

const store = reactive({
  open: true,
  title: '',
  description: '',
  picked: [] as string[],
  busy: false,
  error: null as string | null,
  photo: null as Blob | null,
  photoUrl: null as string | null,
  options: [{ id: 'b', name: 'Berit Brandt', avatarUrl: null }] as Array<{ id: string; name: string; avatarUrl: string | null }>,
  suggestions: [] as string[],
  optionsLoading: false,
  optionsError: null as string | null,
  maxPicked: 199,
  get canCreate() {
    return store.title.trim().length > 0 && store.description.trim().length > 0 && store.picked.length <= store.maxPicked && !store.busy
  },
  reload: vi.fn(),
  setPhoto: vi.fn((blob: Blob | null) => {
    store.photo = blob
    store.photoUrl = blob ? 'blob:community' : null
  }),
  create: vi.fn(async (): Promise<string | null> => null),
  hide: vi.fn(() => {
    store.open = false
    store.title = ''
    store.description = ''
    store.picked = []
    store.photo = null
    store.photoUrl = null
    store.error = null
  }),
  show: vi.fn(),
})
vi.mock('~/stores/communityNew', () => ({ useCommunityNewStore: () => store }))

const choose = vi.fn()
const PhotoChoose = defineComponent({
  setup: (_, { expose }) => {
    expose({ choose })
    return () => h('i')
  },
})
const UiSheet = defineComponent({
  props: {
    open: Boolean,
    title: { type: String, default: '' },
    testid: { type: String, default: '' },
  },
  emits: ['update:open'],
  setup: (props, { slots, emit }) => () =>
    props.open
      ? h('section', { 'data-testid': props.testid }, [
          h('button', { type: 'button', 'data-testid': `${props.testid}.cancel`, onClick: () => emit('update:open', false) }, 'Abbrechen'),
          h('h2', props.title),
          slots.default?.(),
        ])
      : null,
})
const ErrorBanner = defineComponent({
  inheritAttrs: false,
  setup: (_, { slots, attrs }) => () => h('p', { role: 'alert', ...attrs }, slots.default?.()),
})

const navigateTo = vi.fn()
const render = (attach = false) => {
  vi.stubGlobal('navigateTo', navigateTo)
  return mount(CommunityNewSheet, {
    attachTo: attach ? document.body : undefined,
    global: { components: { ...uiStubs, UiSheet, PhotoChoose, ErrorBanner } },
  })
}

beforeEach(() => {
  navigateTo.mockReset()
  choose.mockClear()
  store.open = true
  store.title = ''
  store.description = ''
  store.picked = []
  store.busy = false
  store.error = null
  store.photo = null
  store.photoUrl = null
  store.options = [{ id: 'b', name: 'Berit Brandt', avatarUrl: null }]
  store.suggestions = []
  store.optionsLoading = false
  store.optionsError = null
  store.maxPicked = 199
  store.reload.mockReset()
  store.setPhoto.mockClear()
  store.create.mockReset()
  store.create.mockResolvedValue(null)
  store.hide.mockClear()
  store.show.mockClear()
})

describe('the create-community sheet', () => {
  it('lays out idea B: title line, icon-only photo circle, collapsed members with the description below', async () => {
    const wrapper = render()
    expect(wrapper.get('[data-testid="communityNew"] h2').text()).toBe('Neue Community')
    expect(wrapper.get('[data-testid="communityNew.submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="communityNew.emptyStart"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.get('[data-testid="communityNew.title"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="communityNew.titleError"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.photo"]').attributes('aria-label')).toBe('Bild wählen')
    expect(wrapper.get('[data-testid="communityNew.photo"] [data-icon="camera"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="communityNew.photo"]').text()).toBe('')

    const heading = wrapper.get('[data-testid="communityNew.heading"]')
    expect(heading.text()).toContain('Mitglieder hinzufügen')
    expect(heading.text()).toContain('Optional')
    expect(heading.attributes('aria-expanded')).toBe('false')
    expect(heading.attributes('aria-controls')).toBe('communityNew-members')
    expect(wrapper.find('[data-testid="communityNew.searchField"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.search"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.results"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.tray"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.chosenLabel"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.picker"]').classes()).not.toContain('rounded-lg')
    expect(wrapper.get('[data-testid="communityNew.picker"]').classes()).not.toContain('border')
    expect(wrapper.find('[data-testid="communityNew.picker.count"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.empty"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.directNote"]').exists()).toBe(false)

    await heading.trigger('click')
    expect(heading.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('[data-testid="communityNew.searchField"]').classes()).toEqual(expect.arrayContaining(['rounded-pill', 'bg-fill-strong']))
    expect(wrapper.get('[data-testid="communityNew.search"]').attributes('placeholder')).toBe('Namen suchen')
    expect(wrapper.get('[data-testid="communityNew.resultsLabel"]').text()).toBe('Vorschläge')
    expect(wrapper.get('[data-testid="communityNew.picker"]').text()).toContain('Berit Brandt')
    expect(wrapper.find('[data-testid="communityNew.tray"]').exists()).toBe(false)

    expect(wrapper.get('[data-testid="communityNew.description"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="communityNew.descriptionCounter"]').text()).toBe('0 / 200')
    expect(wrapper.text()).toContain('1 bis 200 Zeichen · Pflichtfeld')
  })

  it('validates the title (max 60) and description (1–200) with the description counter', async () => {
    const wrapper = render()
    store.title = 'x'.repeat(61)
    store.description = '   '
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="communityNew.titleError"]').text()).toBe('Gib der Community einen Titel mit höchstens 60 Zeichen.')
    expect(wrapper.get('[data-testid="communityNew.descriptionError"]').text()).toBe('Gib eine Beschreibung mit 1 bis 200 Zeichen an (Pflichtfeld).')

    store.title = 'Küchentisch'
    store.description = 'Worum es geht.'
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="communityNew.titleError"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.descriptionError"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.descriptionCounter"]').text()).toBe('14 / 200')
    expect(wrapper.get('[data-testid="communityNew.submit"]').attributes('disabled')).toBeUndefined()
  })

  it('keeps the picture optional: choosing one opens the chooser, shows the preview and lets her remove it', async () => {
    const wrapper = render()
    await wrapper.get('[data-testid="communityNew.photo"]').trigger('click')
    expect(choose).toHaveBeenCalledOnce()
    const blob = new Blob(['x'], { type: 'image/jpeg' })
    wrapper.getComponent(PhotoChoose).vm.$emit('picked', blob)
    await wrapper.vm.$nextTick()
    expect(store.setPhoto).toHaveBeenCalledWith(blob)
    expect(wrapper.get('[data-testid="communityNew.photoPreview"]').attributes('src')).toBe('blob:community')
    expect(wrapper.get('[data-testid="communityNew.photo"]').attributes('aria-label')).toBe('Bild ändern')
    await wrapper.get('[data-testid="communityNew.photoRemove"]').trigger('click')
    expect(store.setPhoto).toHaveBeenCalledWith(null)
  })

  it('starts collapsed and keeps only the selected chips visible: header toggles with aria-expanded, no tray text', async () => {
    store.options = [
      { id: 'b', name: 'Berit Brandt', avatarUrl: null },
      { id: 'c', name: 'Clara Keller', avatarUrl: null },
    ]
    store.picked = ['b']
    const wrapper = render()
    const heading = wrapper.get('[data-testid="communityNew.heading"]')
    expect(heading.element.tagName).toBe('BUTTON')
    expect(heading.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('[data-testid="communityNew.search"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.results"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.tray"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="communityNew.remove.b"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="communityNew.chosenLabel"]').text()).toBe('Ausgewählt')
    expect(wrapper.get('[data-testid="communityNew.tray"]').text()).toContain('Berit')
    expect(wrapper.get('[data-testid="communityNew.tray"]').classes()).not.toContain('bg-accent-soft')
    expect(wrapper.find('[data-testid="communityNew.picker.count"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.empty"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.directNote"]').exists()).toBe(false)

    await heading.trigger('click')
    expect(heading.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('[data-testid="communityNew.search"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="communityNew.searchField"]').classes()).toEqual(expect.arrayContaining(['rounded-pill', 'bg-fill-strong']))

    await heading.trigger('click')
    expect(heading.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('[data-testid="communityNew.search"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.remove.b"]').isVisible()).toBe(true)
  })

  it('expands to the search pill with three recent-1:1 suggestions (filled by name), switches to results while typing and direct-adds', async () => {
    store.options = [
      { id: 'm', name: 'Mira Klein', avatarUrl: null },
      { id: 'g', name: 'Greta Hahn', avatarUrl: null },
      { id: 'a', name: 'Anna Berger', avatarUrl: null },
      { id: 'c', name: 'Clara Weber', avatarUrl: null },
      { id: 'd', name: 'Dora Winter', avatarUrl: null },
    ]
    store.suggestions = ['g', 'a']
    const wrapper = render()
    expect(wrapper.findAll('[data-testid^="communityNew.picker.option."]')).toHaveLength(0)
    await wrapper.get('[data-testid="communityNew.heading"]').trigger('click')
    expect(wrapper.get('[data-testid="communityNew.resultsLabel"]').text()).toBe('Vorschläge')
    const rows = wrapper.get('[data-testid="communityNew.results"]').findAll('button')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.text())).toEqual(['Greta Hahn', 'Anna Berger', 'Clara Weber'])

    const search = wrapper.get('[data-testid="communityNew.search"]')
    await search.setValue('mira')
    expect(wrapper.get('[data-testid="communityNew.resultsLabel"]').text()).toBe('Suchergebnisse')
    expect(wrapper.findAll('[data-testid^="communityNew.picker.option."]')).toHaveLength(1)
    expect(wrapper.find('[data-testid="communityNew.picker.option.m"]').exists()).toBe(true)
    await search.setValue('zzz')
    expect(wrapper.get('[data-testid="communityNew.noneFound"]').text()).toBe('Keine weiteren Mitglieder gefunden.')
    await search.setValue('clara')
    await wrapper.get('[data-testid="communityNew.picker.option.c"]').trigger('click')
    expect(store.picked).toEqual(['c'])
    expect(wrapper.find('[data-testid="communityNew.picker.option.c"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.chosenLabel"]').text()).toBe('Ausgewählt')

    await wrapper.get('[data-testid="communityNew.heading"]').trigger('click')
    expect(wrapper.find('[data-testid="communityNew.search"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.results"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.tray"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="communityNew.remove.c"]').isVisible()).toBe(true)
  })

  it('searches with the pill (folded accents, clear), adds suggestions directly, shows chips and removes them, and stops at the cap', async () => {
    store.options = [
      { id: 'b', name: 'Berit Brandt', avatarUrl: null },
      { id: 'j', name: 'José Álvarez', avatarUrl: null },
      { id: 'c', name: 'Clara Keller', avatarUrl: null },
    ]
    const wrapper = render()
    await wrapper.get('[data-testid="communityNew.heading"]').trigger('click')
    const search = wrapper.get('[data-testid="communityNew.search"]')
    await search.setValue('jose')
    expect(wrapper.get('[data-testid="communityNew.resultsLabel"]').text()).toBe('Suchergebnisse')
    expect(wrapper.find('[data-testid="communityNew.picker.option.j"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="communityNew.picker.option.b"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.searchClear"]').attributes('aria-label')).toBe('Suche löschen')
    await wrapper.get('[data-testid="communityNew.searchClear"]').trigger('click')
    expect((search.element as HTMLInputElement).value).toBe('')
    expect(wrapper.get('[data-testid="communityNew.resultsLabel"]').text()).toBe('Vorschläge')
    expect(wrapper.find('[data-testid="communityNew.picker.option.b"]').exists()).toBe(true)

    const row = wrapper.get('[data-testid="communityNew.picker.option.j"]')
    expect(row.attributes('aria-label')).toBe('José Álvarez hinzufügen')
    await row.trigger('click')
    expect(store.picked).toEqual(['j'])
    expect(wrapper.find('[data-testid="communityNew.picker.option.j"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.chosenLabel"]').text()).toBe('Ausgewählt')
    expect(wrapper.get('[data-testid="communityNew.tray"]').text()).toContain('José')
    const chip = wrapper.get('[data-testid="communityNew.remove.j"]')
    expect(chip.attributes('aria-label')).toBe('José Álvarez entfernen')
    expect(chip.text()).toContain('José')
    await chip.trigger('click')
    expect(store.picked).toEqual([])
    expect(wrapper.find('[data-testid="communityNew.tray"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="communityNew.chosenLabel"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.picker.option.j"]').exists()).toBe(true)

    store.maxPicked = 1
    await wrapper.vm.$nextTick()
    await wrapper.get('[data-testid="communityNew.picker.option.b"]').trigger('click')
    expect(store.picked).toEqual(['b'])
    expect(wrapper.get('[data-testid="communityNew.picker.option.j"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="communityNew.tray"]').text()).toContain('Berit')
  })

  it('shows loading, a retryable error or nobody to add when expanded, with no tray while nobody is picked', async () => {
    store.optionsLoading = true
    const loading = render()
    expect(loading.find('[data-testid="communityNew.loading"]').exists()).toBe(false)
    expect(loading.find('[data-testid="communityNew.tray"]').exists()).toBe(false)
    await loading.get('[data-testid="communityNew.heading"]').trigger('click')
    expect(loading.get('[data-testid="communityNew.loading"]').text()).toContain('geladen')
    expect(loading.find('[data-testid="communityNew.search"]').exists()).toBe(true)
    loading.unmount()

    store.optionsLoading = false
    store.optionsError = 'Die Mitglieder konnten nicht geladen werden.'
    const failed = render()
    await failed.get('[data-testid="communityNew.heading"]').trigger('click')
    expect(failed.get('[data-testid="communityNew.optionsError"]').text()).toContain('nicht geladen')
    await failed.get('[data-testid="communityNew.retry"]').trigger('click')
    expect(store.reload).toHaveBeenCalledOnce()
    failed.unmount()

    store.optionsError = null
    store.options = []
    const none = render()
    await none.get('[data-testid="communityNew.heading"]').trigger('click')
    expect(none.get('[data-testid="communityNew.none"]').text()).toBe('Es gibt gerade niemanden, den du hinzufügen kannst.')
  })

  it('validates first on „Leer starten“: an incomplete form keeps the picks, surfaces the missing fields and focuses the title', async () => {
    store.title = ''
    store.description = ''
    store.picked = ['b']
    const wrapper = render(true)
    await wrapper.get('[data-testid="communityNew.emptyStart"]').trigger('click')
    await flushPromises()
    expect(store.picked).toEqual(['b'])
    expect(store.create).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="communityNew.titleError"]').text()).toContain('Titel')
    expect(wrapper.get('[data-testid="communityNew.descriptionError"]').text()).toContain('Pflichtfeld')
    expect(document.activeElement).toBe(document.getElementById('community-new-title'))
    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('starts with nobody when „Leer starten“ is pressed: clears the picked members, creates and opens the chat', async () => {
    store.title = 'Küchentisch'
    store.description = 'Worum es geht.'
    store.picked = ['b']
    store.create.mockResolvedValue('c-new')
    const wrapper = render()
    await wrapper.get('[data-testid="communityNew.emptyStart"]').trigger('click')
    expect(store.picked).toEqual([])
    expect(store.create).toHaveBeenCalledOnce()
    expect(navigateTo).toHaveBeenCalledWith('/friends/c-new')
  })

  it('creates with the picked members and opens the new chat; a refusal stays in the sheet', async () => {
    store.title = 'Küchentisch'
    store.description = 'Worum es geht.'
    store.picked = ['b']
    store.create.mockResolvedValue('c-new')
    const wrapper = render()
    await wrapper.get('[data-testid="communityNew.submit"]').trigger('click')
    expect(store.create).toHaveBeenCalledOnce()
    expect(navigateTo).toHaveBeenCalledWith('/friends/c-new')

    store.error = 'Eine Community hat höchstens 200 Mitglieder.'
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="communityNew.error"]').text()).toBe('Eine Community hat höchstens 200 Mitglieder.')
  })

  it('resets the form when the sheet is closed', async () => {
    store.title = 'Entwurf'
    store.description = 'Wird verworfen.'
    const wrapper = render()
    wrapper.getComponent(UiSheet).vm.$emit('update:open', false)
    expect(store.hide).toHaveBeenCalledOnce()
    expect(store.open).toBe(false)
    expect(store.title).toBe('')
    expect(store.description).toBe('')
  })
})
