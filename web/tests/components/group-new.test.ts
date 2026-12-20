import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive } from 'vue'
import GroupNewSheet from '~/components/group/GroupNewSheet.vue'
import { uiStubs } from './stubs'

/**
 * „Neue Gruppe“ (components/group/GroupNewSheet.vue, docs/plans/groups.md, g4–g5; mock idea B · Suche zuerst): one
 * single sheet — the serif name on a writing line, the optional icon-only round picture, the flat collapsible „Wer ist
 * dabei?“ member search (expanded by default, „Mind. 2“ in the header; Friends pill, three recent-first suggestions
 * direct-add; the AUSGEWÄHLT label and selected chips stay below the header while folded, with a quiet validation line
 * outside) and one footer action „Erstellen“. The store and the base's sheet stand in for here;
 * `tests/group-manage-store.test.ts` holds the real store to the stack.
 */

const store = reactive({
  open: true,
  picked: ['b', 'c'] as string[],
  title: '',
  canCreate: false,
  error: null as string | null,
  photo: null as Blob | null,
  photoUrl: null as string | null,
  setPhoto: vi.fn((blob: Blob | null) => {
    store.photo = blob
    store.photoUrl = blob ? 'blob:group' : null
  }),
  options: [
    { id: 'b', name: 'Berit Brandt', avatarUrl: null },
    { id: 'c', name: 'Clara Keller', avatarUrl: null },
    { id: 'd', name: 'Dora Winter', avatarUrl: null },
  ] as Array<{ id: string; name: string; avatarUrl: string | null }>,
  suggestions: [] as string[],
  optionsLoading: false,
  optionsError: null as string | null,
  maxPicked: 29,
  reload: vi.fn(),
  close: vi.fn(),
  create: vi.fn(async (): Promise<string | null> => null),
})
vi.mock('~/stores/groupNew', () => ({ useGroupNewStore: () => store }))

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
const choose = vi.fn()
const PhotoChoose = defineComponent({
  emits: ['picked', 'unreadable'],
  setup: (_, { expose }) => {
    expose({ choose })
    return () => h('div', { 'data-testid': 'photoChoose' })
  },
})
const ErrorBanner = defineComponent({
  inheritAttrs: false,
  setup: (_, { slots, attrs }) => () => h('p', { role: 'alert', ...attrs }, slots.default?.()),
})

const navigateTo = vi.fn()
const render = (attach = false) => {
  vi.stubGlobal('navigateTo', navigateTo)
  return mount(GroupNewSheet, {
    attachTo: attach ? document.body : undefined,
    global: { components: { ...uiStubs, UiSheet, PhotoChoose, ErrorBanner } },
  })
}

beforeEach(() => {
  navigateTo.mockReset()
  choose.mockClear()
  store.open = true
  store.title = ''
  store.canCreate = false
  store.picked = ['b', 'c']
  store.photo = null
  store.photoUrl = null
  store.error = null
  store.options = [
    { id: 'b', name: 'Berit Brandt', avatarUrl: null },
    { id: 'c', name: 'Clara Keller', avatarUrl: null },
    { id: 'd', name: 'Dora Winter', avatarUrl: null },
  ]
  store.suggestions = []
  store.optionsLoading = false
  store.optionsError = null
  store.maxPicked = 29
  store.setPhoto.mockClear()
  store.reload.mockReset()
  store.create.mockReset()
  store.create.mockResolvedValue(null)
  store.close.mockClear()
})

describe('the new group sheet', () => {
  it('is one idea B sheet: name line, icon-only photo, expanded members with Mind. 2 and Erstellen footer', async () => {
    const wrapper = render()
    expect(wrapper.get('[data-testid="groupNew"] h2').text()).toBe('Neue Gruppe')
    expect(wrapper.get('[data-testid="groupNew.cancel"]').text()).toBe('Abbrechen')
    expect(wrapper.find('[data-testid="groupNew.back"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.nameStep"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="groupNew.title"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Name der Gruppe')

    expect(wrapper.get('[data-testid="groupNew.photo"]').attributes('aria-label')).toBe('Bild wählen')
    expect(wrapper.get('[data-testid="groupNew.photo"] [data-icon="camera"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="groupNew.photo"]').text()).toBe('')

    const heading = wrapper.get('[data-testid="groupNew.heading"]')
    expect(heading.text()).toContain('Wer ist dabei?')
    expect(heading.text()).toContain('Mind. 2')
    expect(heading.attributes('aria-expanded')).toBe('true')
    expect(heading.attributes('aria-controls')).toBe('groupNew-members')
    expect(wrapper.get('[data-testid="groupNew.search"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="groupNew.picker"]').text()).toContain('Dora Winter')
    expect(wrapper.get('[data-testid="groupNew.searchField"]').classes()).toEqual(expect.arrayContaining(['rounded-pill', 'bg-fill-strong']))
    expect(wrapper.get('[data-testid="groupNew.search"]').attributes('placeholder')).toBe('Namen suchen')
    expect(wrapper.get('[data-testid="groupNew.resultsLabel"]').text()).toBe('Vorschläge')

    expect(wrapper.get('[data-testid="groupNew.tray"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="groupNew.chosenLabel"]').text()).toBe('Ausgewählt')
    expect(wrapper.get('[data-testid="groupNew.tray"]').text()).toContain('Berit')
    expect(wrapper.get('[data-testid="groupNew.tray"]').text()).toContain('Clara')
    expect(wrapper.get('[data-testid="groupNew.picker"]').classes()).not.toContain('rounded-lg')
    expect(wrapper.get('[data-testid="groupNew.picker"]').classes()).not.toContain('border')
    expect(wrapper.get('[data-testid="groupNew.tray"]').classes()).not.toContain('bg-accent-soft')
    expect(wrapper.find('[data-testid="groupNew.picker.count"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.directNote"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.empty"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.validation"]').exists()).toBe(false)

    await heading.trigger('click')
    expect(heading.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('[data-testid="groupNew.search"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.results"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="groupNew.tray"]').isVisible()).toBe(true)

    const action = wrapper.get('[data-testid="groupNew.action"]')
    expect(action.text()).toBe('Erstellen')
    expect(action.attributes('disabled')).toBeDefined()
  })

  it('starts expanded, keeps the selected chips visible and puts the min validation outside the tray; the chevron collapses it', async () => {
    store.picked = ['b']
    const wrapper = render()
    const heading = wrapper.get('[data-testid="groupNew.heading"]')
    expect(heading.element.tagName).toBe('BUTTON')
    expect(heading.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('[data-testid="groupNew.search"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="groupNew.results"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="groupNew.tray"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="groupNew.chosenLabel"]').text()).toBe('Ausgewählt')
    expect(wrapper.get('[data-testid="groupNew.remove.b"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="groupNew.tray"]').text()).toContain('Berit')
    expect(wrapper.find('[data-testid="groupNew.picker.count"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.directNote"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="groupNew.validation"]').text()).toBe('Wähle mindestens 2 weitere Mitglieder aus.')
    expect(wrapper.get('[data-testid="groupNew.tray"]').find('[data-testid="groupNew.validation"]').exists()).toBe(false)

    await heading.trigger('click')
    expect(heading.attributes('aria-expanded')).toBe('false')
    expect(wrapper.find('[data-testid="groupNew.search"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.results"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="groupNew.remove.b"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="groupNew.chosenLabel"]').isVisible()).toBe(true)

    await heading.trigger('click')
    expect(heading.attributes('aria-expanded')).toBe('true')
    expect(wrapper.get('[data-testid="groupNew.search"]').isVisible()).toBe(true)
  })

  it('shows three suggestions (recent 1:1 first, filled by name) while selected chips stay below, and hides the label when none are picked', async () => {
    store.options = [
      { id: 'm', name: 'Mira Klein', avatarUrl: null },
      { id: 'g', name: 'Greta Hahn', avatarUrl: null },
      { id: 'a', name: 'Anna Berger', avatarUrl: null },
      { id: 'c', name: 'Clara Weber', avatarUrl: null },
      { id: 'd', name: 'Dora Winter', avatarUrl: null },
    ]
    store.suggestions = ['g', 'a']
    store.picked = ['m']
    const wrapper = render()
    expect(wrapper.get('[data-testid="groupNew.resultsLabel"]').text()).toBe('Vorschläge')
    const rows = wrapper.get('[data-testid="groupNew.results"]').findAll('button')
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.text())).toEqual(['Greta Hahn', 'Anna Berger', 'Clara Weber'])
    expect(wrapper.get('[data-testid="groupNew.chosenLabel"]').text()).toBe('Ausgewählt')
    expect(wrapper.get('[data-testid="groupNew.tray"]').text()).toContain('Mira')

    store.picked = []
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-testid="groupNew.tray"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.chosenLabel"]').exists()).toBe(false)
  })

  it('uses the pill to search, adds directly from the suggestions, shows and removes chips, enforces the minimum and the cap', async () => {
    store.picked = []
    const wrapper = render()
    expect(wrapper.find('[data-testid="groupNew.tray"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groupNew.validation"]').exists()).toBe(false)
    const search = wrapper.get('[data-testid="groupNew.search"]')
    await search.setValue('dora')
    expect(wrapper.get('[data-testid="groupNew.resultsLabel"]').text()).toBe('Suchergebnisse')
    expect(wrapper.find('[data-testid="groupNew.picker.option.d"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="groupNew.picker.option.b"]').exists()).toBe(false)
    await wrapper.get('[data-testid="groupNew.searchClear"]').trigger('click')
    expect(wrapper.get('[data-testid="groupNew.resultsLabel"]').text()).toBe('Vorschläge')

    await wrapper.get('[data-testid="groupNew.picker.option.c"]').trigger('click')
    expect(store.picked).toEqual(['c'])
    expect(wrapper.get('[data-testid="groupNew.chosenLabel"]').text()).toBe('Ausgewählt')
    expect(wrapper.get('[data-testid="groupNew.tray"]').text()).toContain('Clara')
    expect(wrapper.get('[data-testid="groupNew.validation"]').text()).toBe('Wähle mindestens 2 weitere Mitglieder aus.')
    await wrapper.get('[data-testid="groupNew.picker.option.d"]').trigger('click')
    expect(store.picked).toEqual(['c', 'd'])
    expect(wrapper.find('[data-testid="groupNew.validation"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="groupNew.tray"]').text()).toContain('Clara')
    expect(wrapper.get('[data-testid="groupNew.tray"]').text()).toContain('Dora')
    const chip = wrapper.get('[data-testid="groupNew.remove.c"]')
    expect(chip.attributes('aria-label')).toBe('Clara Keller entfernen')
    expect(chip.text()).toContain('Clara')
    await chip.trigger('click')
    expect(store.picked).toEqual(['d'])
    expect(wrapper.find('[data-testid="groupNew.validation"]').exists()).toBe(true)

    await wrapper.get('[data-testid="groupNew.picker.option.c"]').trigger('click')
    expect(store.picked).toEqual(['d', 'c'])
    store.maxPicked = 2
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="groupNew.picker.option.b"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="groupNew.picker.option.c"]').exists()).toBe(false)
  })

  it('enables Erstellen only when the store says so, creates and opens the new chat; a refusal stays in the sheet', async () => {
    store.title = 'Krimi-Runde'
    const wrapper = render()
    expect(wrapper.get('[data-testid="groupNew.action"]').attributes('disabled')).toBeDefined()

    store.canCreate = true
    store.create.mockResolvedValue('g-new')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="groupNew.action"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="groupNew.action"]').trigger('click')
    expect(store.create).toHaveBeenCalledOnce()
    expect(navigateTo).toHaveBeenCalledWith('/friends/g-new')

    store.error = 'Das hat nicht geklappt.'
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[data-testid="groupNew.error"]').text()).toBe('Das hat nicht geklappt.')
  })

  it('offers an optional round picture: a tap opens the picker, the cropped one is kept in the store', async () => {
    const wrapper = render()
    const slot = wrapper.get('[data-testid="groupNew.photo"]')
    expect(slot.attributes('aria-label')).toBe('Bild wählen')
    await slot.trigger('click')
    expect(choose).toHaveBeenCalledOnce()
    const cropped = new Blob(['x'], { type: 'image/jpeg' })
    wrapper.getComponent(PhotoChoose).vm.$emit('picked', cropped)
    await wrapper.vm.$nextTick()
    expect(store.setPhoto).toHaveBeenCalledWith(cropped)
    expect(wrapper.get('[data-testid="groupNew.photoPreview"]').attributes('src')).toBe('blob:group')
    expect(wrapper.get('[data-testid="groupNew.photo"]').attributes('aria-label')).toBe('Bild ändern')
  })

  it('shows the chosen picture, lets her remove it, and says nothing is wrong without one', async () => {
    store.photo = new Blob(['x'], { type: 'image/jpeg' })
    store.photoUrl = 'blob:preview'
    const wrapper = render()
    expect(wrapper.get('[data-testid="groupNew.photoPreview"]').attributes('src')).toBe('blob:preview')
    await wrapper.get('[data-testid="groupNew.photoRemove"]').trigger('click')
    expect(store.setPhoto).toHaveBeenCalledWith(null)
  })

  it('tells her a file the browser cannot open, and keeps the sheet as it was', async () => {
    const wrapper = render()
    wrapper.getComponent(PhotoChoose).vm.$emit('unreadable', 'Dieses Bild können wir nicht öffnen. Bitte wähle ein anderes.')
    await wrapper.vm.$nextTick()
    expect(wrapper.get('[role="alert"]').text()).toContain('nicht öffnen')
    expect(store.setPhoto).not.toHaveBeenCalled()
  })

  it('shows loading, a retryable error or nobody to add when expanded, keeping only the selected chips below', async () => {
    store.optionsLoading = true
    const loading = render()
    expect(loading.get('[data-testid="groupNew.loading"]').text()).toContain('geladen')
    expect(loading.get('[data-testid="groupNew.tray"]').isVisible()).toBe(true)
    expect(loading.find('[data-testid="groupNew.search"]').exists()).toBe(true)
    loading.unmount()

    store.optionsLoading = false
    store.optionsError = 'Die Mitglieder konnten nicht geladen werden.'
    const failed = render()
    expect(failed.get('[data-testid="groupNew.optionsError"]').text()).toContain('nicht geladen')
    await failed.get('[data-testid="groupNew.retry"]').trigger('click')
    expect(store.reload).toHaveBeenCalledOnce()
    failed.unmount()

    store.optionsError = null
    store.options = []
    const none = render()
    expect(none.get('[data-testid="groupNew.none"]').text()).toBe('Es gibt gerade niemanden, den du hinzufügen kannst.')
  })

  it('takes the focus to the member heading when the sheet opens', async () => {
    const wrapper = render(true)
    await flushPromises()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="groupNew.heading"]').element)
    wrapper.unmount()
    document.body.innerHTML = ''
  })

  it('closes through the sheet and keeps the form state until the next show', async () => {
    store.title = 'Krimi-Runde'
    const wrapper = render()
    wrapper.getComponent(UiSheet).vm.$emit('update:open', false)
    await wrapper.vm.$nextTick()
    expect(store.open).toBe(false)
    expect(wrapper.find('[data-testid="groupNew"]').exists()).toBe(false)
  })
})
