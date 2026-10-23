import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import PhotoCrop from '~/components/photo/PhotoCrop.vue'
import { uiStubs } from './stubs'

/**
 * The crop dialog (components/photo/PhotoCrop.vue): the base's `UiImageCrop` under a title, with „Übernehmen“ and „Abbrechen“.
 * The crop itself (geometry, gestures, the slider) is the base's and tested there (`tests/image-crop.test.ts`, its stories);
 * here: what the dialog adds: the rest of the app goes inert, Escape and „Abbrechen“ leave, focus comes back, and
 * „Übernehmen“ hands over what the crop cut (at the size the caller asked).
 */

const cut = new Blob(['jpeg'], { type: 'image/jpeg' })
const crop = vi.fn(async () => cut)
const UiImageCrop = defineComponent({
  props: { image: { type: Object, default: null }, shape: { type: String, default: 'round' }, output: { type: Number, default: 1024 } },
  setup: (props, { expose }) => {
    expose({ crop })
    return () => h('div', { 'data-testid': 'crop', 'data-shape': props.shape, 'data-output': props.output })
  },
})

const image = {} as HTMLImageElement
const mountDialog = (props: Record<string, unknown> = {}) =>
  mount(PhotoCrop, { props: { image, ...props }, attachTo: document.body, global: { components: { ...uiStubs, UiImageCrop }, stubs: { Teleport: true } } })

afterEach(() => {
  document.body.innerHTML = ''
  crop.mockClear()
})

describe('the crop dialog', () => {
  it('is a modal with the title and the hint, the round crop at 1024 px by default', () => {
    const wrapper = mountDialog()
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(wrapper.get('#photo-crop-title').text()).toBe('Ausschnitt wählen')
    expect(wrapper.text()).toContain('Verschieben und zoomen, bis es passt.')
    expect(wrapper.get('[data-testid="wizardCrop.cropper"]').attributes()).toMatchObject({ 'data-shape': 'round', 'data-output': '1024' })
  })

  it('takes the caller’s words, shape and output (a group’s picture)', () => {
    const wrapper = mountDialog({ title: 'Gruppenbild wählen', hint: 'Passt es?', shape: 'square', output: 256 })
    expect(wrapper.get('#photo-crop-title').text()).toBe('Gruppenbild wählen')
    expect(wrapper.text()).toContain('Passt es?')
    expect(wrapper.get('[data-testid="wizardCrop.cropper"]').attributes()).toMatchObject({ 'data-shape': 'square', 'data-output': '256' })
  })

  it('hands over what the crop cut on „Übernehmen“', async () => {
    const wrapper = mountDialog()
    await wrapper.get('[data-testid="wizardCrop.confirm"]').trigger('click')
    await vi.waitFor(() => expect(wrapper.emitted('confirm')).toHaveLength(1))
    expect(wrapper.emitted('confirm')![0]).toEqual([cut])
    expect(crop).toHaveBeenCalledOnce()
  })

  it('leaves on „Abbrechen“ and on Escape', async () => {
    const wrapper = mountDialog()
    await wrapper.get('[data-testid="wizardCrop.cancel"]').trigger('click')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('cancel')).toHaveLength(2)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('makes the app inert while it is open and gives focus back when it closes', () => {
    document.body.innerHTML = '<div id="__nuxt"><button id="opener">Bild</button></div>'
    const opener = document.getElementById('opener') as HTMLButtonElement
    opener.focus()
    const wrapper = mountDialog()
    expect(document.getElementById('__nuxt')!.hasAttribute('inert')).toBe(true)
    wrapper.unmount()
    expect(document.getElementById('__nuxt')!.hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(opener)
  })
})
