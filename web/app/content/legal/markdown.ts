/**
 * The small piece of Markdown the legal texts use, read into blocks the page
 * draws with plain elements (no `v-html`, no package): headings `#` `##` `###`,
 * paragraphs, lists (`- `), `**bold**`, links `[text](url)` and placeholders
 * `[Name der Betreiberin]` (square brackets without a link), which the page
 * marks so a draft shows what is still missing. Inside a paragraph a line break
 * stays a line break (an address). Framework-free, so Vitest and a native port
 * read the same files the same way.
 */

export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'link'; text: string; href: string }
  | { kind: 'placeholder'; text: string }

export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; text: Inline[] }
  | { type: 'paragraph'; lines: Inline[][] }
  | { type: 'list'; items: Inline[][] }

const TOKEN = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|\[([^\]]+)\]/g

export function parseInline(source: string): Inline[] {
  const out: Inline[] = []
  let last = 0
  for (const match of source.matchAll(TOKEN)) {
    const at = match.index ?? 0
    if (at > last) out.push({ kind: 'text', text: source.slice(last, at) })
    if (match[1] !== undefined) out.push({ kind: 'strong', text: match[1] })
    else if (match[2] !== undefined) out.push({ kind: 'link', text: match[2], href: match[3]! })
    else out.push({ kind: 'placeholder', text: `[${match[4]}]` })
    last = at + match[0].length
  }
  if (last < source.length) out.push({ kind: 'text', text: source.slice(last) })
  return out
}

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = []
  let paragraph: string[] = []
  let list: string[] = []

  const flush = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', lines: paragraph.map(parseInline) })
    if (list.length) blocks.push({ type: 'list', items: list.map(parseInline) })
    paragraph = []
    list = []
  }

  for (const raw of source.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    const heading = /^(#{1,3})\s+(.*)$/.exec(line)
    if (heading) {
      flush()
      blocks.push({ type: 'heading', level: heading[1]!.length as 1 | 2 | 3, text: parseInline(heading[2]!) })
    } else if (/^[-*]\s+/.test(line)) {
      if (paragraph.length) flush()
      list.push(line.replace(/^[-*]\s+/, ''))
    } else if (line.trim() === '') {
      flush()
    } else if (list.length && /^\s+/.test(raw)) {
      // A list item that goes on, indented, on the next line.
      list[list.length - 1] += ` ${line.trim()}`
    } else {
      if (list.length) flush()
      paragraph.push(line.trim())
    }
  }
  flush()
  return blocks
}

/** The plain text of some inlines (titles, labels). */
export function plainText(inlines: Inline[]): string {
  return inlines.map((i) => i.text).join('')
}
