// The phone card's and sheet's number, spelled out. German phone numbers are this app's domain, so it
// stays here when the chat's thread logic moved to the UI base (`#layers/ui/app/utils/chat/timeline`).

/**
 * A shared number as it is read out (the card): a German mobile number
 * `+4915123456789` → `+49 151 2345 6789` (country code, the three-digit network
 * code `15x`/`16x`/`17x`, the rest in fours). Area codes elsewhere have no fixed
 * length, so any other number only gets the space after its country code
 * (`+49 30 …` is not guessed): `+49301234567` → `+49 301234567`; a number
 * from outside Germany, Austria and Switzerland keeps its E.164 form. Calling
 * and copying always use the E.164 form itself.
 */
export function formatPhone(e164: string): string {
  const mobile = /^\+49(1[567]\d)(\d+)$/.exec(e164)
  if (mobile) return ['+49', mobile[1]!, ...(mobile[2]!.match(/.{1,4}/g) ?? [])].join(' ')
  const known = /^\+(49|43|41)(\d+)$/.exec(e164)
  return known ? `+${known[1]} ${known[2]}` : e164
}
