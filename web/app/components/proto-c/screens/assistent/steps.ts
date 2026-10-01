/**
 * The first-run wizard asks the ten profile fields of SPEC.md §4.2 (#0 Foto …
 * #9 Telefonnummer) — not the eight of prototype A. Short answers that belong
 * together share a screen ("Über dich" takes name, age and city), so a screen
 * stands for the first field it asks; the counter and the bar follow this list.
 */
export const wizardFields = [
  'Foto',
  'Name',
  'Alter',
  'Ort',
  'Wochenenden',
  'Lieblingsgenre',
  'Top 3',
  'Nicht meins',
  'Über mich',
  'Telefonnummer',
] as const

export const stepCount = wizardFields.length
