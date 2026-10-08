import { inject, reactive, watch, type ComputedRef, type InjectionKey } from 'vue'
import type { DraftStep, DraftValues } from '~/data/draft'
import type { Problems } from '~/data/checks'
import type { PassableStep, ProfileField, Saved, WizardStep } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'

/**
 * What the wizard's pages and its step components agree on. A step component
 * holds its form, shows its own field errors and exposes a `StepHandle`; the
 * page (wizard or edit mode) owns the chrome and decides what happens after a
 * save: `passStep` and the next step in the wizard, back to `/profil` in edit.
 *
 * A step's `save` checks its form on the device and hands it to the save
 * queue: it answers at once, never after a request, in the wizard and in edit
 * mode alike. The database's answer comes later (`useStepRefusal`).
 */

/** `wizard`: first run, "Weiter". `edit`: one section of a complete profile, "Speichern". */
export type WizardMode = 'wizard' | 'edit'

export type StepHandle = {
  /** Checks the form and queues its write; true when she may go on (or leave, in edit mode). */
  save: () => boolean | Promise<boolean>
  /**
   * Takes the primary button over while the step has nothing to save: the
   * photo step without a photo offers "Foto wählen" instead of "Weiter".
   */
  primary?: { label: string; run: () => void } | null
  /**
   * Which step's form this is. While steps slide (out-in), the page's handle
   * still points at the leaving one for a moment; a tap then must not save
   * the old form under the new step's name.
   */
  step?: PassableStep
}

/** The seven steps with a screen of their own, in order; `done` follows. */
export const WIZARD_FORM_STEPS: readonly PassableStep[] = [
  'about',
  'photo',
  'weekends-genre',
  'top',
  'hate',
  'bio',
  'more',
]

/** Steps that may be left empty: the footer offers "Überspringen". */
export const WIZARD_OPTIONAL_STEPS: ReadonlySet<WizardStep> = new Set(['photo', 'hate', 'bio', 'more'])

export function isWizardFormStep(value: unknown): value is PassableStep {
  return typeof value === 'string' && (WIZARD_FORM_STEPS as readonly string[]).includes(value)
}

/**
 * Profil bearbeiten's sections. The wizard keeps „Über dich“ and „Über mich“ as two short steps
 * (the first required, the second optional, so a new member can skip her words); editing a complete
 * profile has them in one section, „Über dich“: name, birthday, city and her words together
 * (owner, test round 2). `/profil/bearbeiten/bio` leads to `about`.
 */
export type EditSection = Exclude<PassableStep, 'bio'>

/** The sections in Profil bearbeiten's order: the photo leads, as on the profile itself, then the wizard's. */
export const EDIT_SECTIONS: readonly EditSection[] = ['photo', 'about', 'weekends-genre', 'top', 'hate', 'more']

export function isEditSection(value: unknown): value is EditSection {
  return typeof value === 'string' && (EDIT_SECTIONS as readonly string[]).includes(value)
}

/** The section of Profil bearbeiten that edits a step's answers. */
export function sectionOf(step: PassableStep): EditSection {
  return step === 'bio' ? 'about' : step
}

/**
 * The sentences of one step: each under the field it belongs to, `form` for a
 * banner over the whole step (the data layer's `field: null`).
 */
export function useWizardErrors() {
  const errors = reactive<Partial<Record<ProfileField | 'form', string>>>({})

  function clear() {
    for (const key of Object.keys(errors)) delete errors[key as ProfileField | 'form']
  }

  /** Files a refusal under its field. True when the write worked. */
  function take(saved: Saved): boolean {
    if (!saved.error) return true
    errors[saved.field ?? 'form'] = saved.error
    return false
  }

  const any = () => Object.keys(errors).length > 0

  /** Files what the device's checks found (`app/data/checks.ts`), keeping a sentence already there. */
  function add(problems: Problems) {
    for (const [field, sentence] of Object.entries(problems)) {
      const key = field as ProfileField
      if (sentence && !errors[key]) errors[key] = sentence
    }
  }

  return { errors, clear, take, add, any }
}

/**
 * A write the database refused after she had moved on (the wizard) or left
 * (edit mode): when she comes back to the step, its sentence stands under the
 * field (or over the step), as if she had just tapped "Weiter" / "Speichern".
 * In edit mode the form shows what she had entered (`wizard.formValues`).
 */
export function useStepRefusal(
  step: () => PassableStep,
  _mode: WizardMode,
  errors: Partial<Record<ProfileField | 'form', string>>,
) {
  const wizard = useWizardStore()
  watch(
    () => wizard.refusalFor(step()),
    (refusal) => {
      if (refusal) errors[refusal.field ?? 'form'] = refusal.error
    },
    { immediate: true },
  )
}

/**
 * The preview above a form (WizardPreview) is on screen: WizardFrame provides it when its `preview`
 * slot is filled. The photo step then puts her face into the preview instead of over its form.
 */
export const PREVIEW_SHOWN: InjectionKey<ComputedRef<boolean>> = Symbol('previewShown')

/**
 * Edit mode: what each section's form holds right now, for the preview above it. The section page
 * provides an empty object; the step writes its form into it as she types. (The wizard needs none:
 * its forms write her draft, which the preview reads.)
 */
export const LIVE_FORM: InjectionKey<Partial<DraftValues>> = Symbol('liveForm')

export function useLiveForm<S extends DraftStep>(step: S, mode: WizardMode, values: () => DraftValues[S]) {
  if (mode !== 'edit') return
  const live = inject(LIVE_FORM, null)
  if (!live) return
  watch(values, (now) => (live[step] = JSON.parse(JSON.stringify(now)) as DraftValues[S]), {
    immediate: true,
    deep: true,
  })
}
