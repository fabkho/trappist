import { noteDate, whatsNewOnStart, WHATS_NEW_KEY, type Release } from '~/utils/whatsNew'

/**
 * Was ist neu (README, "Releases"): the German note of the release this build is
 * (`appConfig.release`, embedded at build time by nuxt.config.ts from `version.txt` and
 * `app/content/whats-new/`) in a sheet.
 *
 * After an update the signed-in shell shows it once on this device by itself (`check`;
 * `whatsNewOnStart` in utils/whatsNew.ts has the rules); the device keeps the last version it
 * saw under `bookretreats.whatsNew`. Einstellungen → „Version x.y.z · Was ist neu“ opens it any
 * time (`show`), the newest note there is when this version has none. One sheet for the whole
 * app (layouts/tabs.vue).
 */
let checked = false

export function useWhatsNew() {
  const release = useAppConfig().release as Release
  const open = useState('whatsNew.open', () => false)
  const date = noteDate(release.notes?.date ?? '')

  /** Once per visit: opens the note when this device last saw an older release, and remembers this one. */
  function check() {
    if (!import.meta.client || checked || !release.version) return
    checked = true
    let seen: string | null = null
    try {
      seen = window.localStorage.getItem(WHATS_NEW_KEY)
      const { show, remember } = whatsNewOnStart(seen, release)
      if (remember) window.localStorage.setItem(WHATS_NEW_KEY, release.version)
      if (show) open.value = true
    } catch {
      // storage blocked: never nag on every start
    }
  }

  function show() {
    open.value = true
  }

  return { release, date, open, check, show }
}
