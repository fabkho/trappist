import { SIGNUP_BASE, fmtDate, weekendById, type InviteCode } from '../../-data'

/**
 * Formatting the Einladungen screens share. The sign-up link is what the QR
 * code carries: `https://trappist.app/?code=STILLE26`.
 */

export const signupUrl = (code: string) => `https://${SIGNUP_BASE}${code}`
/** The same link as it is shown under the QR code, without the scheme. */
export const signupLabel = (code: string) => `${SIGNUP_BASE}${code}`

export const usesShort = (c: InviteCode) => `${c.uses}/${c.maxUses}`
export const usesLong = (c: InviteCode) => `${c.uses} von ${c.maxUses}`
export const expiryLabel = (c: InviteCode) => (c.expires ? `bis ${fmtDate(c.expires)}` : 'Kein Ablauf')
export const expiryShort = (c: InviteCode) =>
  c.expires ? `bis ${fmtDate(c.expires, { short: true, year: false })}` : 'ohne Ablauf'

export const weekendOf = (c: InviteCode) => (c.weekendId ? weekendById(c.weekendId) : null)
