import { mount } from '@vue/test-utils'
import UiMediaViewer from '@fabkho/ui/app/components/ui/MediaViewer.vue'
import { DrawerContent, DrawerDescription, DrawerPortal, DrawerRoot, DrawerTitle } from 'vaul-vue'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'

/**
 * Her photo, large, over the member sheet (Sentry, 1.30.1 on the Karte: „RangeError: Maximum call stack size exceeded.“).
 * The sheet is vaul, whose content is Reka UI's `FocusScope` with `trapped`: it pulls focus back when focus leaves it for
 * another element. The photo in the sheet's head (ProfileHead) opens the base's `UiMediaViewer`, which keeps focus on its
 * close button and brings back focus that lands elsewhere. In WebKit a tap on the photo focuses the sheet (its content is
 * `tabindex="-1"`, the nearest focusable), so the trap had a focus to pull back to, and the two bounced focus between
 * them until the stack ran out, at every tap on a photo in the sheet. The base (fabkho/ui, utils/layerFocus.ts) now lets go
 * of the focus under the viewer before its close button takes it, and never fights a trap over it.
 *
 * The real vaul sheet and the real viewer, nothing stood in for but the app config the viewer's icon reads (the base's
 * own story `Base/MediaViewer › Over A Foreign Trap` is the same case in Chromium, with focus going back on close; this is
 * the pair the app ships).
 */
;(globalThis as { useAppConfig?: () => unknown }).useAppConfig = () => ({ ui: {} })

const PHOTO = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='

const SheetWithPhoto = defineComponent({
  props: { zoomed: { type: Boolean, default: false } },
  emits: ['zoom', 'close'],
  setup: (props, { emit }) => () =>
    h(DrawerRoot, { open: true }, () =>
      h(DrawerPortal, () =>
        h(DrawerContent, { 'data-testid': 'member.sheet' }, () => [
          h(DrawerTitle, () => 'Anna'),
          h(DrawerDescription, () => 'Profil'),
          h('button', { type: 'button', 'data-testid': 'profile.photoButton', onClick: () => emit('zoom') }, 'Foto'),
          h(UiMediaViewer, {
            open: props.zoomed,
            url: PHOTO,
            label: 'Anna',
            dialogLabel: 'Foto',
            closeLabel: 'Schließen',
            testid: 'profile.viewer',
            onClose: () => emit('close'),
          }),
        ]),
      ),
    ),
})

const testid = () => document.activeElement?.getAttribute('data-testid') ?? document.activeElement?.tagName
const settle = async () => {
  for (let i = 0; i < 3; i++) await nextTick()
  await new Promise((resolve) => setTimeout(resolve, 20))
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('the photo viewer over the member sheet', () => {
  it('takes focus once, with no bouncing between the sheet and the viewer', async () => {
    const zoomed = ref(false)
    const wrapper = mount(() => h(SheetWithPhoto, { zoomed: zoomed.value, onZoom: () => (zoomed.value = true), onClose: () => (zoomed.value = false) }), {
      attachTo: document.body,
    })
    await settle()
    // What WebKit does with the tap: the sheet's content takes focus (the trap now has something to pull back to).
    document.querySelector<HTMLElement>('[data-testid="member.sheet"]')!.focus()
    expect(testid()).toBe('member.sheet')

    let moves = 0
    const count = () => moves++
    document.addEventListener('focusin', count, true)
    zoomed.value = true
    await settle()
    document.removeEventListener('focusin', count, true)

    expect(testid()).toBe('profile.viewerClose')
    // One focus for the close button; the bounce was thousands, until „Maximum call stack size exceeded“.
    expect(moves).toBeLessThanOrEqual(2)
    wrapper.unmount()
  })
})
