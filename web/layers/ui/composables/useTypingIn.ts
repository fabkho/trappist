import type { Ref } from 'vue'
import { isTextEntry } from '../utils/keyboard'

/**
 * Whether one of the layer's own text fields has the focus (added for Bookretreats): the only time an on-screen keyboard
 * can be up for it. UiSheet and UiConfirm lift themselves by the keyboard only then (`isTextEntry` says why): a layer
 * without a field, or with its fields unfocused, stays on the screen's bottom edge whatever the visual viewport reads.
 * Listens only while `active`.
 */
export function useTypingIn(root: Ref<HTMLElement | null | undefined>, active: () => boolean): Readonly<Ref<boolean>> {
  const typing = ref(false)
  const inside = (target: EventTarget | null) => target instanceof HTMLElement && Boolean(root.value?.contains(target)) && isTextEntry(target)

  const onFocusin = (event: FocusEvent) => (typing.value = inside(event.target))
  // `relatedTarget` is where the focus goes: a tap from one field to the next never reads as the keyboard going away.
  const onFocusout = (event: FocusEvent) => (typing.value = inside(event.relatedTarget))

  if (import.meta.client) {
    watch(
      active,
      async (isActive) => {
        const method = isActive ? 'addEventListener' : 'removeEventListener'
        document[method]('focusin', onFocusin)
        document[method]('focusout', onFocusout)
        if (!isActive) return void (typing.value = false)
        // A field that already has the focus as the layer opens (taken in the opening tap) counts at once.
        await nextTick()
        typing.value = inside(document.activeElement)
      },
      { immediate: true },
    )
    onUnmounted(() => {
      document.removeEventListener('focusin', onFocusin)
      document.removeEventListener('focusout', onFocusout)
    })
  }
  return typing
}
