import { byId, members, type Member } from '~/components/proto/data'
import { cityPoint } from './geo'

/** Initials for members without a photo. */
export const initials = (m: Member) =>
  m.name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

/** Warm fallback fills, indexed by `Member.fallback` (1–6). */
export const fallbackFills = ['#D4ADA1', '#E1C299', '#A0BAB7', '#CFC5B8', '#E7BDB1', '#C9B8A8']
export const fillOf = (m: Member) => fallbackFills[(m.fallback - 1) % fallbackFills.length]!

/** Every member sits on their real city. */
export const memberPoints = members.map((m) => ({ member: m, ...cityPoint(m.city) }))
export const mePoint = cityPoint('Frankfurt')

/** Two members are linked when they were at the same retreat weekend. */
export const sharedWeekend = (a: Member, b: Member) => a.weekends.some((w) => b.weekends.includes(w))

export interface Link {
  a: { x: number; y: number }
  b: { x: number; y: number }
  key: string
}

export const links: Link[] = (() => {
  const out: Link[] = []
  for (let i = 0; i < memberPoints.length; i++) {
    for (let j = i + 1; j < memberPoints.length; j++) {
      const p = memberPoints[i]!
      const q = memberPoints[j]!
      if (sharedWeekend(p.member, q.member)) out.push({ a: p, b: q, key: `${p.member.id}-${q.member.id}` })
    }
  }
  return out
})()

/** A deterministic hue per book title, so spines keep their colour between renders. */
export function titleHash(title: string): number {
  let h = 0
  for (let i = 0; i < title.length; i++) h = (h * 31 + title.charCodeAt(i)) >>> 0
  return h
}

/** Muted cloth-binding colours for the Ex-Libris spines. */
const spinePalette = [
  { bg: '#7A3B32', fg: '#F3E3C8' },
  { bg: '#2F4A42', fg: '#EFE2C4' },
  { bg: '#374464', fg: '#E8E2D2' },
  { bg: '#8A6A2E', fg: '#F6ECD6' },
  { bg: '#5A3A5A', fg: '#F0E2D8' },
  { bg: '#3C4A2E', fg: '#EDE7CE' },
  { bg: '#8C4A28', fg: '#F7E9D2' },
]
export const spineOf = (title: string) => spinePalette[titleHash(title) % spinePalette.length]!

export { byId, members }
export type { Member }
