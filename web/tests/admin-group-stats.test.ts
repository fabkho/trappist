import { describe, expect, it } from 'vitest'
import { createAdmin } from '@/data/admin'

/**
 * The Orga's numbers about groups, communities and buddy reads (`admin_group_stats`, owner decision 2026-10-23): the data
 * layer maps the seven counts and nothing else, and a refusal reads in German. A stand-in client: the database's side is
 * pgTAP's (admin_group_stats_test.sql).
 */
const client = (answer: { data?: unknown; error?: { message: string } }) =>
  ({ rpc: async (fn: string) => (fn === 'admin_group_stats' ? { data: answer.data ?? null, error: answer.error ?? null } : { data: null, error: { message: 'x' } }) }) as never

describe('admin.groupStats', () => {
  it('maps the seven counts, and only them', async () => {
    const admin = createAdmin(
      client({
        data: {
          groups: 12,
          groups_last_30_days: 3,
          buddy_reads_started: 7,
          buddy_reads_finished: 2,
          communities: 4,
          communities_last_30_days: 1,
          community_members: 19,
          group_name: 'Lesekreis',
          id: 'x',
        },
      }),
    )
    expect(await admin.groupStats()).toEqual({
      data: {
        groups: 12,
        groupsLast30Days: 3,
        buddyReadsStarted: 7,
        buddyReadsFinished: 2,
        communities: 4,
        communitiesLast30Days: 1,
        communityMembers: 19,
      },
      error: null,
    })
  })

  it('refuses a member in German', async () => {
    const admin = createAdmin(client({ error: { message: 'admin_only' } }))
    expect((await admin.groupStats()).error).toBe('Das kann nur die Orga.')
  })
})
