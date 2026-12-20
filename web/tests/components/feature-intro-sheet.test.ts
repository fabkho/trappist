import { mount, type VueWrapper } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'
import FeatureIntroSheet from '~/components/shell/FeatureIntroSheet.vue'
import type { FeatureIntro } from '~/copy/featureIntro'
import { uiStubs } from './stubs'

/**
 * The generic „Gut zu wissen“ introduction sheet (components/shell/FeatureIntroSheet.vue): renders any definition's
 * eyebrow, title, illustrated tips and dismiss label, keeps dialog semantics and focus, and emits `dismiss` on every
 * close path. Nothing in it is Friends' own; the copy there is exercised in friends-list.test.ts.
 */
const intro: FeatureIntro = {
  id: 'release-2027-01',
  eyebrow: 'Zwei Neuerungen',
  title: 'Gut zu wissen',
  dismissLabel: 'Verstanden',
  closeLabel: 'Tipps schließen',
  tips: [
    { id: 'first', title: 'Erster Tipp', text: 'Ein Satz zum ersten Tipp.', art: 'hold-gesture' },
    { id: 'second', title: 'Zweiter Tipp', text: 'Ein Satz zum zweiten Tipp.', art: 'globe' },
    { id: 'third', title: 'Dritter Tipp', text: 'Ein unbekanntes Bild.', art: 'not-a-drawing' },
  ],
}

const render = (over: Record<string, unknown> = {}, attachTo?: Element) =>
  mount(FeatureIntroSheet, {
    props: { intro, open: true, ...over },
    attachTo,
    global: { stubs: { Teleport: true }, components: { ...uiStubs } },
  })

describe('FeatureIntroSheet', () => {
  it('renders the eyebrow, serif title, tips with their art and the dismiss action from plain data', () => {
    const wrapper = render()
    const dialog = wrapper.get('[data-testid="featureIntro"]')
    expect(dialog.attributes('role')).toBe('dialog')
    expect(dialog.attributes('aria-modal')).toBe('true')
    const title = wrapper.get('[data-testid="featureIntro.title"]')
    expect(dialog.attributes('aria-labelledby')).toBe(title.attributes('id'))
    expect(title.text()).toBe('Gut zu wissen')
    expect(title.classes()).toEqual(expect.arrayContaining(['font-serif']))
    expect(title.attributes('tabindex')).toBe('-1')
    expect(wrapper.get('[data-testid="featureIntro.eyebrow"]').text()).toBe('Zwei Neuerungen')
    expect(wrapper.get('[data-testid="featureIntro.grabber"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="featureIntro.close"]').attributes('aria-label')).toBe('Tipps schließen')
    expect(wrapper.get('[data-testid="featureIntro.action"]').text()).toBe('Verstanden')
    expect(wrapper.findAll('[data-testid="featureIntro.tip"]')).toHaveLength(3)
    expect(wrapper.findAll('[data-testid="featureIntro.tipTitle"]').map((n) => n.text())).toEqual(['Erster Tipp', 'Zweiter Tipp', 'Dritter Tipp'])
    expect(wrapper.findAll('[data-testid="featureIntro.art"]').map((n) => n.attributes('data-art'))).toEqual(['hold-gesture', 'globe', 'not-a-drawing'])
    expect(wrapper.findAll('[data-testid="featureIntro.artDrawing"]')).toHaveLength(2)
    // An art name this build does not know falls back to the quiet icon instead of an empty tile.
    const fallback = wrapper.get('[data-testid="featureIntro.artFallback"]')
    expect(fallback.attributes('data-art')).toBe('not-a-drawing')
    wrapper.unmount()
  })

  it('uses the default close label when the definition does not name one', () => {
    const wrapper = render({ intro: { ...intro, closeLabel: undefined } })
    expect(wrapper.get('[data-testid="featureIntro.close"]').attributes('aria-label')).toBe('Schließen')
    wrapper.unmount()
  })

  it('focuses the title on open and gives focus back to what opened it on close', async () => {
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    trigger.focus()

    const wrapper = render({}, document.body)
    await nextTick()
    await nextTick()
    expect(wrapper.get('[data-testid="featureIntro.title"]').element).toBe(document.activeElement)

    wrapper.unmount()
    expect(trigger).toBe(document.activeElement)
    trigger.remove()
  })

  it('makes the rest of the app inert while open and restores it on close', async () => {
    const host = document.createElement('div')
    host.id = '__nuxt'
    document.body.appendChild(host)

    const wrapper = render()
    await nextTick()
    expect(host.inert).toBe(true)

    await wrapper.get('[data-testid="featureIntro.action"]').trigger('click')
    expect(wrapper.emitted('update:open')?.[0]).toEqual([false])
    expect(wrapper.emitted('dismiss')).toHaveLength(1)
    await wrapper.setProps({ open: false })
    await nextTick()
    expect(host.inert).toBe(false)
    wrapper.unmount()
    host.remove()
  })

  it('emits dismiss and closes on the action, ✕, backdrop tap and Escape', async () => {
    const paths = ['action', 'close', 'scrim', 'escape'] as const
    for (const path of paths) {
      const wrapper: VueWrapper = render()
      if (path === 'escape') {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      } else {
        await wrapper.get(`[data-testid="featureIntro.${path}"]`).trigger('click')
      }
      await nextTick()
      expect(wrapper.emitted('dismiss'), path).toHaveLength(1)
      expect(wrapper.emitted('update:open')?.[0], path).toEqual([false])
      wrapper.unmount()
    }
  })

  it('renders nothing while closed', () => {
    const wrapper = render({ open: false })
    expect(wrapper.find('[data-testid="featureIntro"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="featureIntro.scrim"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
