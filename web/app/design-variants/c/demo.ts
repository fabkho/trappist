import { ref } from 'vue'
import type { InboxRequest } from '~/data/inbox'
import { demoRequests } from '../state'

// Two made-up requests for Friends in layout C (see `demoRequests` in ../state.ts): from Lena
// and Sophie of the seed, who have no connection with the dev account, so her face, her sheet
// and what you share are real. Annehmen and Ablehnen only take the card away here.
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()

const REQUESTS: InboxRequest[] = [
  {
    connectionId: 'demo-lena',
    memberId: 'de000000-0000-4000-8000-000000000005',
    name: 'Lena Schmidt',
    avatarUrl: null,
    city: 'München',
    isHost: false,
    requestedAt: hoursAgo(2),
  },
  {
    connectionId: 'demo-sophie',
    memberId: 'de000000-0000-4000-8000-000000000006',
    name: 'Sophie Wagner',
    avatarUrl: null,
    city: 'Köln',
    isHost: false,
    requestedAt: hoursAgo(27),
  },
]

const answered = ref(new Set<string>())

export const isDemoRequest = (connectionId: string) => connectionId.startsWith('demo-')

/** The demo requests still waiting, ahead of the real ones. */
export function withDemoRequests(real: InboxRequest[]): InboxRequest[] {
  if (!demoRequests.value) return real
  const shown = new Set(real.map((request) => request.memberId))
  return [...REQUESTS.filter((r) => !answered.value.has(r.connectionId) && !shown.has(r.memberId)), ...real]
}

export function answerDemo(connectionId: string) {
  answered.value = new Set([...answered.value, connectionId])
}
