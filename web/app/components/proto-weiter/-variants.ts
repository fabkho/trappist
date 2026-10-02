import type { Variant } from './-proto'
import V01Press from './buttons/V01Press.vue'
import V02Check from './buttons/V02Check.vue'
import V03Arrow from './buttons/V03Arrow.vue'
import V04Fill from './buttons/V04Fill.vue'
import V05Circle from './buttons/V05Circle.vue'
import V06Roll from './buttons/V06Roll.vue'
import V07Shimmer from './buttons/V07Shimmer.vue'
import V08Ink from './buttons/V08Ink.vue'
import V09Sparkle from './buttons/V09Sparkle.vue'
import V10Turn from './buttons/V10Turn.vue'

/** The ten ideas, in the order the page shows them. Holds are ms at 1×. */
export const VARIANTS: Variant[] = [
  {
    id: 'press',
    name: 'Andrücken',
    idea: 'Der Knopf sinkt unter dem Finger ein und setzt sich wie Papier wieder ab; Spinner, dann Slide-through.',
    button: V01Press,
    transition: 'slide',
    successHold: 0,
    arriveHold: 300,
    errorHold: 500,
  },
  {
    id: 'check',
    name: 'Häkchen',
    idea: 'Das Wort geht nach oben weg, ein Ring dreht, ein Häkchen zeichnet sich ein — erst dann geht es weiter.',
    button: V02Check,
    transition: 'slide',
    successHold: 380,
    arriveHold: 320,
    errorHold: 500,
  },
  {
    id: 'arrow',
    name: 'Pfeil',
    idea: 'Der Pfeil wird beim Drücken gespannt, lehnt sich beim Speichern vor und zieht den Schritt hinter sich her.',
    button: V03Arrow,
    transition: 'pull',
    successHold: 150,
    arriveHold: 480,
    errorHold: 500,
  },
  {
    id: 'fill',
    name: 'Füllstand',
    idea: 'Der Knopf füllt sich von links wie der Fortschrittsbalken oben, und der nächste Balken übernimmt.',
    button: V04Fill,
    transition: 'slide',
    successHold: 300,
    arriveHold: 100,
    errorHold: 520,
  },
  {
    id: 'circle',
    name: 'Kreis',
    idea: 'Die Pille zieht sich zu einem Kreis mit Spinner zusammen und öffnet sich auf dem neuen Schritt wieder.',
    button: V05Circle,
    transition: 'slide',
    successHold: 340,
    arriveHold: 480,
    errorHold: 820,
  },
  {
    id: 'roll',
    name: 'Rollen',
    idea: 'Die Beschriftung rollt wie ein Zählwerk: Weiter → Speichert … → Gespeichert → Weiter.',
    button: V06Roll,
    transition: 'slide',
    successHold: 480,
    arriveHold: 300,
    errorHold: 1100,
  },
  {
    id: 'shimmer',
    name: 'Schimmer',
    idea: 'Ein weicher Lichtstreifen zieht beim Speichern über den Knopf. Verstößt gegen MOTION.md (kein Shimmer) — nur zum Vergleich.',
    button: V07Shimmer,
    transition: 'slide',
    successHold: 380,
    arriveHold: 100,
    errorHold: 500,
  },
  {
    id: 'ink',
    name: 'Tinte',
    idea: 'Tinte breitet sich vom Fingerpunkt aus, pulsiert beim Speichern und läuft dann leicht über die ganze Seite.',
    button: V08Ink,
    transition: 'slide',
    successHold: 300,
    arriveHold: 100,
    errorHold: 500,
  },
  {
    id: 'sparkle',
    name: 'Funkeln',
    idea: 'Bei Erfolg wird der Spinner zum ✦ des Flyers und sechs kleine ✦ stieben heraus. Nur beim Ankommen.',
    button: V09Sparkle,
    transition: 'slide',
    successHold: 480,
    arriveHold: 360,
    errorHold: 500,
  },
  {
    id: 'turn',
    name: 'Umblättern',
    idea: 'Der Schritt ist eine Buchseite: der Knopf gibt den Anstoß, die Seite hebt sich und blättert um.',
    button: V10Turn,
    transition: 'turn',
    successHold: 160,
    arriveHold: 200,
    errorHold: 500,
  },
]
