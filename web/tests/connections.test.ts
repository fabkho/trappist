import { beforeAll, describe, expect, it } from 'vitest'
import { createConnections, translateConnectionError } from '@/data/connections'
import { completeMember, signUpMember, type Member } from './support/member'
import { sql } from './support/stack'

/**
 * Connect requests through the data layer the profile sheet uses (#14): every
 * call resolves to the state the button shows next, or a German sentence. The
 * paths are covered in full by supabase/tests/connections_test.sql; here they
 * are walked once from the client, decline and rate limit included.
 */

const sentence = (key: string) => translateConnectionError(key)

describe('connecting', () => {
  let ida: Member
  let berit: Member
  let carla: Member
  let dora: Member
  let nora: Member

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    carla = await signUpMember('Carla Clever')
    dora = await signUpMember('Dora Dichterin')
    nora = await signUpMember('Nora Neu')
    for (const m of [ida, berit, carla, dora]) await completeMember(m)
  })

  it('asks, is asked, accepts: requested → incoming → connected', async () => {
    const mine = createConnections(ida.client)
    const hers = createConnections(berit.client)
    expect(await mine.state(berit.id)).toEqual({ data: { state: 'none', id: null }, error: null })

    const asked = await mine.request(berit.id)
    expect(asked.error).toBeNull()
    expect(asked.data).toEqual({ state: 'requested', id: expect.any(String) })
    const id = asked.data!.id!
    expect((await mine.state(berit.id)).data).toEqual({ state: 'requested', id })
    expect((await hers.state(ida.id)).data).toEqual({ state: 'incoming', id })

    expect(await mine.request(berit.id)).toEqual({ data: null, error: sentence('connection_already_requested') })
    expect(await hers.request(ida.id)).toEqual({ data: null, error: sentence('connection_incoming_pending') })

    expect(await hers.respond(id, true)).toEqual({ data: { state: 'connected', id }, error: null })
    expect((await mine.state(berit.id)).data).toEqual({ state: 'connected', id })
    expect(await mine.request(berit.id)).toEqual({ data: null, error: sentence('connection_already_connected') })
    expect(await hers.respond(id, false)).toEqual({ data: null, error: sentence('connection_not_pending') })
  })

  it('never shows the member who asked that she was declined', async () => {
    const asking = createConnections(carla.client)
    const declining = createConnections(dora.client)
    const { data } = await asking.request(dora.id)
    const id = data!.id!

    expect(await declining.respond(id, false)).toEqual({ data: { state: 'none', id: null }, error: null })
    expect((await declining.state(carla.id)).data).toEqual({ state: 'none', id: null })
    // To Carla nothing has changed, and asking again reads as before.
    expect((await asking.state(dora.id)).data).toEqual({ state: 'requested', id })
    expect(await asking.request(dora.id)).toEqual({ data: null, error: sentence('connection_already_requested') })

    // Dora, who said no, may still ask herself later: a fresh request her way.
    const turned = await declining.request(carla.id)
    expect(turned.data?.state).toBe('requested')
    expect((await asking.state(dora.id)).data).toEqual({ state: 'incoming', id: turned.data!.id })
  })

  it('takes a request back', async () => {
    const mine = createConnections(ida.client)
    const { data } = await mine.request(carla.id)
    expect(await mine.withdraw(data!.id!)).toEqual({ data: { state: 'none', id: null }, error: null })
    expect((await createConnections(carla.client).state(ida.id)).data).toEqual({ state: 'none', id: null })
    expect(await mine.withdraw(data!.id!)).toEqual({ data: null, error: sentence('connection_not_found') })
  })

  it('refuses herself, an unfinished member, and an unfinished member asking', async () => {
    expect(await createConnections(ida.client).request(ida.id)).toEqual({
      data: null,
      error: sentence('connection_self'),
    })
    expect(await createConnections(ida.client).request(nora.id)).toEqual({
      data: null,
      error: sentence('connection_member_unavailable'),
    })
    expect(await createConnections(nora.client).request(ida.id)).toEqual({
      data: null,
      error: sentence('connection_profile_incomplete'),
    })
  })

  it('keeps a pair’s row from everybody else, and the status from everybody', async () => {
    const { data } = await createConnections(ida.client).request(dora.id)
    const id = data!.id!

    const third = await nora.client.from('connections').select('id').eq('id', id)
    expect(third.data ?? []).toEqual([])
    const party = await dora.client.from('connections').select('id').eq('id', id)
    expect(party.data).toEqual([{ id }])
    const status = await dora.client.from('connections').select('status').eq('id', id)
    expect(status.error?.code).toBe('42501')
    const write = await ida.client.from('connections').update({ status: 'accepted' }).eq('id', id)
    expect(write.error?.code).toBe('42501')

    expect(await createConnections(carla.client).respond(id, true)).toEqual({
      data: null,
      error: sentence('connection_not_found'),
    })
  })

  it('stops at twenty requests a day, with a sentence that says so', async () => {
    // Twenty sent today, written where the database counts them: asking twenty
    // real members first is the pgTAP suite's job.
    await sql(
      `insert into public.connection_request_log (requester_id)
       select $1 from generate_series(1, 20)`,
      [berit.id],
    )
    const refused = await createConnections(berit.client).request(carla.id)
    expect(refused).toEqual({ data: null, error: sentence('connection_rate_limited') })
    expect(refused.error).toContain('20 Anfragen')
    expect((await createConnections(berit.client).state(carla.id)).data?.state).toBe('none')
  })

  it('lets an admin past twenty a day: the sentence never comes for her', async () => {
    // The limit is the members' spam brake; the Orga and the host have none
    // (pgTAP walks both). Here once from the client: an admin who brings a full
    // day along — she was a member this morning — still gets through, and is
    // not written down either.
    const orga = await signUpMember('Ada Admin')
    await completeMember(orga)
    await sql(`update public.accounts set role = 'admin' where id = $1`, [orga.id])
    try {
      await sql(
        `insert into public.connection_request_log (requester_id)
         select $1 from generate_series(1, 25)`,
        [orga.id],
      )
      const asked = await createConnections(orga.client).request(dora.id)
      expect(asked.error).toBeNull()
      expect(asked.data?.state).toBe('requested')
      const [logged] = await sql<{ count: string }>(
        `select count(*) from public.connection_request_log where requester_id = $1`,
        [orga.id],
      )
      expect(Number(logged!.count)).toBe(25)
    } finally {
      await sql(`update public.accounts set role = 'member' where id = $1`, [orga.id])
    }
  })
})
