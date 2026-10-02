import { reactive } from 'vue'
import type { PassableStep, ProfileField, Saved, WizardStep } from '~/data/profile'

/**
 * What the wizard's pages and its step components agree on. A step component
 * holds its form, shows its own field errors and exposes a `StepHandle`; the
 * page (wizard or edit mode) owns the chrome and decides what happens after a
 * save: `passStep` and the next step in the wizard, back to `/profil` in edit.
 */

/** `wizard`: first run, "Weiter". `edit`: one section of a complete profile, "Speichern". */
export type WizardMode = 'wizard' | 'edit'

export type StepHandle = {
  /** Sends what the step holds. True when it is saved (or there was nothing to save). */
  save: () => Promise<boolean>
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

/** The six steps with a screen of their own, in order; `done` follows. */
export const WIZARD_FORM_STEPS: readonly PassableStep[] = [
  'about',
  'photo',
  'weekends-genre',
  'top',
  'hate',
  'bio',
]

/** Steps that may be left empty: the footer offers "Überspringen". */
export const WIZARD_OPTIONAL_STEPS: ReadonlySet<WizardStep> = new Set(['photo', 'hate', 'bio'])

export function isWizardFormStep(value: unknown): value is PassableStep {
  return typeof value === 'string' && (WIZARD_FORM_STEPS as readonly string[]).includes(value)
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

  return { errors, clear, take, any }
}
