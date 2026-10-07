import type { BookRow } from '~/data/draft'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'

/**
 * The cover a book row shows while she fills a list (the wizard's preview, the rows of the
 * form): the cover of the suggestion she picked (`coverSource`, fetched through the books
 * function, as the suggestion list shows it), else the cover her profile already keeps for that
 * title and author, else none (the generated cloth stands in).
 */
export function useBookCovers() {
  const wizard = useWizardStore()
  const profileStore = useProfileStore()
  const loaded = ref<Record<string, string | null>>({})

  function load(source: string) {
    // Asked for while a template renders: the answer is written afterwards.
    queueMicrotask(() => {
      if (source in loaded.value) return
      loaded.value = { ...loaded.value, [source]: null }
      void wizard.bookCover(source).then((url) => {
        loaded.value = { ...loaded.value, [source]: url }
      })
    })
  }

  function coverOf(row: Pick<BookRow, 'title' | 'author' | 'coverSource'>): string | null {
    const source = row.coverSource
    if (source) {
      if (!(source in loaded.value)) load(source)
      return loaded.value[source] ?? null
    }
    const p = profileStore.profile
    const title = row.title.trim()
    const author = row.author.trim()
    const kept = [...(p?.topBooks ?? []), ...(p?.hateBooks ?? []), ...(p?.more?.subBooks ?? [])]
    return kept.find((book) => book.title === title && (book.author ?? '') === author)?.cover ?? null
  }

  return { coverOf }
}
