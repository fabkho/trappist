import type { Component } from 'vue'
import FeatureIntroArtHoldGesture from './FeatureIntroArtHoldGesture.vue'
import FeatureIntroArtGlobe from './FeatureIntroArtGlobe.vue'

/**
 * The drawings a feature introduction's tip may name in its `art` field (copy/featureIntro.ts). Add a component here
 * to make a drawing reusable; a name this build does not know draws the quiet fallback icon in FeatureIntroArt.vue.
 */
export const featureIntroArt: Record<string, Component> = {
  'hold-gesture': FeatureIntroArtHoldGesture,
  globe: FeatureIntroArtGlobe,
}
