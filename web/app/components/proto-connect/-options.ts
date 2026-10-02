import type { ProtoOption } from './-proto'
import O1Brief from './options/O1Brief.vue'
import O2Schleife from './options/O2Schleife.vue'
import O3Kreise from './options/O3Kreise.vue'
import O4Funkeln from './options/O4Funkeln.vue'
import O5Herzschlag from './options/O5Herzschlag.vue'

/** The five ideas, in the order the page shows them. */
export const OPTIONS: ProtoOption[] = [
  {
    id: 'brief',
    name: 'Brief abschicken',
    idea: 'Das Herz faltet sich zu einem kleinen Brief, der aus dem Knopf hinauf in ihr Gesicht fliegt; darunter setzt sich „Angefragt“. Ihr Ja ist ein Brief zurück, der im Knopf ankommt.',
    component: O1Brief,
  },
  {
    id: 'schleife',
    name: 'Schleife',
    idea: 'Ein Band läuft von beiden Rändern die Haarlinie entlang und bindet sich zur Schleife des Flyers. Ihr Ja zieht an den Enden: die Schleife sitzt fest, der Knopf füllt sich.',
    caveat: 'Bricht DESIGN.md §6: die Schleife ist nur an zwei Stellen erlaubt.',
    component: O2Schleife,
  },
  {
    id: 'kreise',
    name: 'Zwei Kreise',
    idea: 'Ein Ring für dich und ihr Gesicht kommen von den Enden des Knopfs und treiben aufeinander zu, bis „Angefragt“ zwischen euch steht. Ihr Ja schließt die Lücke: zwei Ringe, übereinander.',
    component: O3Kreise,
  },
  {
    id: 'funkeln',
    name: 'Funkeln',
    idea: 'Die Farbe des Knopfs läuft unter dem Finger zusammen und steigt als wenige, langsame ✦ auf; das Wort rollt weiter. Ihr Ja füllt den Knopf von der Mitte her.',
    caveat: 'Dehnt DESIGN.md §11: ✦ hier als Bewegung, nicht als Liste.',
    component: O4Funkeln,
  },
  {
    id: 'herzschlag',
    name: 'Herzschlag',
    idea: 'Das Herz schlägt einmal unter dem Finger, und der Schlag kommt bei ihr an: ein weicher Ring läuft hinter ihrem Gesicht über den Kopf des Profils. Ihr Ja ist ihr Herzschlag, zweimal.',
    component: O5Herzschlag,
  },
]
