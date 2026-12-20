import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, reactive } from 'vue'
import CommunityNewSheet from '~/components/communities/CommunityNewSheet.vue'
import { uiStubs } from './stubs'

/**
 * „Neue Community“ (components/communities/CommunityNewSheet.vue, docs/plans/chat-list-and-communities.md, C2; mock C5):
 * title (1–60), description (1–200 with counter and validation), optional picture, optional initial members (0–199,
 * addable members, loading/error/retry) and the „Leer starten“ path. The store and the base's sheet stand in for.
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
  options: [{ id: 'b', name: 'Berit Brandt', avatarUrl: null }],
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
    action: { type: String, default: '' },
    actionDisabled: Boolean,
  },
  emits: ['update:open', 'action'],
  setup: (props, { slots, emit }) => () =>
    props.open
      ? h('section', { 'data-testid': props.testid, 'data-action': props.action, 'data-action-disabled': String(props.actionDisabled) }, [
          h('button', { type: 'button', 'data-testid': `${props.testid}.cancel`, onClick: () => emit('update:open', false) }, 'Abbrechen'),
          h('h2', props.title),
          h('button', { type: 'button', 'data-testid': `${props.testid}.action`, disabled: props.actionDisabled, onClick: () => emit('action') }, props.action),
          slots.default?.(),
        ])
      : null,
})
const UiField = defineComponent({
  inheritAttrs: false,
  props: { id: String, label: String, error: String, errorTestid: String, modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  setup: (p, { emit, attrs }) => () =>
    h('div', [
      h('label', { for: p.id }, p.label),
      h('input', { ...attrs, id: p.id, value: p.modelValue, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value) }),
      p.error ? h('p', { 'data-testid': p.errorTestid }, p.error) : null,
    ]),
})
const UiTextArea = defineComponent({
  inheritAttrs: false,
  props: { id: String, label: String, hint: String, error: String, errorTestid: String, modelValue: { type: String, default: '' } },
  emits: ['update:modelValue'],
  setup: (p, { emit, attrs }) => () =>
    h('div', [
      h('label', { for: p.id }, p.label),
      h('textarea', { ...attrs, value: p.modelValue, onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value) }),
      p.error ? h('p', { 'data-testid': p.errorTestid }, p.error) : null,
    ]),
})
const GroupMemberPicker = defineComponent({
  props: { testid: { type: String, default: '' }, options: { type: Array, default: () => [] }, modelValue: { type: Array, default: () => [] }, min: Number, max: Number },
  setup: (p, { attrs }) => () =>
    h('div', {
      ...attrs,
      'data-testid': p.testid,
      'data-options': (p.options as Array<{ id: string }>).map((o) => o.id).join(','),
      'data-min': p.min,
      'data-max': p.max,
      'data-picked': (p.modelValue as string[]).join(','),
    }),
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
    global: { components: { ...uiStubs, UiSheet, UiField, UiTextArea, GroupMemberPicker, PhotoChoose, ErrorBanner } },
  })
}

beforeEach(() => {
  navigateTo.mockReset()
  store.open = true
  store.title = ''
  store.description = ''
  store.picked = []
  store.busy = false
  store.error = null
  store.photo = null
  store.photoUrl = null
  store.options = [{ id: 'b', name: 'Berit Brandt', avatarUrl: null }]
  store.optionsLoading = false
  store.optionsError = null
  store.maxPicked = 199
  store.reload.mockReset()
  store.setPhoto.mockClear()
  store.create.mockReset()
  store.hide.mockClear()
  store.show.mockClear()
})

describe('the create-community sheet', () => {
  it('shows title, description with counter, optional picture, optional members and disabled submit until valid', () => {
    const wrapper = render()
    expect(wrapper.get('[data-testid="communityNew"]').attributes('data-action')).toBe('')
    expect(wrapper.get('[data-testid="communityNew.submit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="communityNew.title"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="communityNew.description"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="communityNew.descriptionCounter"]').text()).toBe('0 / 200')
    expect(wrapper.find('[data-testid="communityNew.titleCounter"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="communityNew.photo"]').attributes('aria-label')).toBe('Bild wählen')
    expect(wrapper.get('[data-testid="communityNew.photo"] [data-icon="camera"]').exists()).toBe(true)
    const picker = wrapper.get('[data-testid="communityNew.picker"]')
    expect(picker.attributes('data-min')).toBe('0')
    expect(picker.attributes('data-max')).toBe('199')
    expect(picker.attributes('data-options')).toBe('b')
    expect(wrapper.get('[data-testid="communityNew.chosenCount"]').text()).toBe('0 ausgewählt · Die ausgewählten Personen sind sofort dabei.')
  })

  it('validates the title (max 60) and description (1–200) with the counters', async () => {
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

  it('shows loading, a retryable error or nobody to add around the member picker', async () => {
    store.optionsLoading = true
    const loading = render()
    expect(loading.get('[data-testid="communityNew.loading"]').text()).toContain('geladen')
    expect(loading.find('[data-testid="communityNew.picker"]').exists()).toBe(false)
    loading.unmount()

    store.optionsLoading = false
    store.optionsError = 'Die Mitglieder konnten nicht geladen werden.'
    const failed = render()
    expect(failed.get('[data-testid="communityNew.optionsError"]').text()).toContain('nicht geladen')
    await failed.get('[data-testid="communityNew.retry"]').trigger('click')
    expect(store.reload).toHaveBeenCalledOnce()
    failed.unmount()

    store.optionsError = null
    store.options = []
    const none = render()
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
