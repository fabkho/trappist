import { describe, expect, it } from 'vitest'
import { MEMBER_VIEW_PARAMS, membersPath, memberViewFromParam, type MemberView } from '@/stores/orga'
import { orga } from '@/copy/orga'

/** The Mitglieder list's connection views (docs/plans/orga-connections.md): addresses and German. */
describe('the connection views of Mitglieder', () => {
  it('reads and writes `ansicht` for „Ohne Verbindung“ and „Nur eine“', () => {
    expect(membersPath('alone')).toBe('/orga/mitglieder?ansicht=ohne-verbindung')
    expect(membersPath('single')).toBe('/orga/mitglieder?ansicht=eine-verbindung')
    expect(memberViewFromParam('ohne-verbindung')).toBe('alone')
    expect(memberViewFromParam('eine-verbindung')).toBe('single')
  })

  it('round-trips every view, and falls back to all', () => {
    for (const view of Object.keys(MEMBER_VIEW_PARAMS) as MemberView[]) {
      expect(memberViewFromParam(MEMBER_VIEW_PARAMS[view])).toBe(view)
    }
    expect(memberViewFromParam('nonsense')).toBe('all')
    expect(memberViewFromParam(undefined)).toBe('all')
  })

  it('has the German words, counted right', () => {
    expect(orga.members.filters.alone).toBe('Ohne Verbindung')
    expect(orga.members.filters.single).toBe('Nur eine')
    expect(orga.members.connEyebrow.alone(6)).toBe('6 ohne Verbindung')
    expect(orga.members.connCount(1)).toBe('1 Verbindung')
    expect(orga.members.connCount(0)).toBe('0 Verbindungen')
    expect(orga.member.connections.line('12. Okt.', 'Volume 2 gemeinsam')).toBe('seit 12. Okt. · Volume 2 gemeinsam')
    expect(orga.member.connections.line('12. Okt.', '')).toBe('seit 12. Okt.')
  })
})
