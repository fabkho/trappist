import { describe, expect, it } from 'vitest'
import { LOG_ACTIONS, MAIL_LOG_ACTIONS, mailAttempts } from '@/data/admin'
import { orga } from '@/copy/orga'
import { NOTIFICATION_KINDS, NOTIFICATION_LABELS, ORGA_NOTIFICATION_KINDS } from '@/data/notifications'

// What the Orga reads when the sign-in mail has trouble (docs/plans/mail-fallback.md, "Telling the Orga"): the
// Protokoll's two lines, the home's status line and the admins' switch. The database side is
// supabase/tests/mail_trouble_test.sql.

const CAP = {
  attempts: [
    { provider: 'resend', status: 429, reason: 'daily_quota_exceeded' },
    { provider: 'brevo', status: 201, reason: 'sent' },
  ],
}

describe('the Protokoll’s mail lines', () => {
  it('are two known actions with their own sentences', () => {
    expect(MAIL_LOG_ACTIONS).toEqual(['mail_fallback', 'mail_failed'])
    for (const action of MAIL_LOG_ACTIONS) expect(LOG_ACTIONS).toContain(action)
    expect(orga.log.system).toBe('Anmelde-Mail')
  })

  it('a fallback names Resend’s limit only when Resend said so', () => {
    expect(orga.log.actions.mail_fallback('', CAP)).toBe('ging über Brevo raus: Resend-Limit erreicht')
    expect(
      orga.log.actions.mail_fallback('', { attempts: [{ provider: 'resend', status: 503, reason: 'service_unavailable' }] }),
    ).toBe('ging über Brevo raus: Resend hat nicht gesendet')
    expect(orga.log.actions.mail_failed('', {})).toBe('konnte nicht gesendet werden: weder Resend noch Brevo')
  })

  it('the mono line is each provider’s name, status and word', () => {
    expect(orga.log.mailAttempts(CAP)).toBe('Resend 429 daily_quota_exceeded · Brevo 201 sent')
    expect(orga.log.mailAttempts({ attempts: [{ provider: 'brevo', status: null, reason: 'timeout' }] })).toBe('Brevo – timeout')
    expect(orga.log.mailAttempts({})).toBe('')
  })

  it('reads only what the database writes, nothing else from the detail', () => {
    expect(mailAttempts({ attempts: [{ provider: 'mailgun', reason: 'x' }, { provider: 'resend', reason: 5 }, null, 7] })).toEqual([])
    expect(mailAttempts({ attempts: 'nope' })).toEqual([])
    expect(mailAttempts({ attempts: [{ provider: 'resend', status: '429', reason: 'ok_word', email: 'a@b.de' }] })).toEqual([
      { provider: 'resend', status: null, reason: 'ok_word' },
    ])
  })
})

describe('the home line', () => {
  it('says what happened today, only what happened', () => {
    expect(orga.overview.mailToday(3, 0)).toBe('Fallback heute 3×')
    expect(orga.overview.mailToday(0, 1)).toBe('heute 1× nicht gesendet')
    expect(orga.overview.mailToday(2, 1)).toBe('Fallback heute 2× · heute 1× nicht gesendet')
  })
})

describe('the admins’ switch', () => {
  it('is one more notification kind with a label', () => {
    expect(ORGA_NOTIFICATION_KINDS).toEqual(['orgaMail', 'birthdays'])
    expect(NOTIFICATION_KINDS).toContain('orgaMail')
    expect(NOTIFICATION_LABELS.orgaMail).toBe('Probleme mit der Anmelde-Mail')
    expect(NOTIFICATION_KINDS).toContain('birthdays')
    expect(NOTIFICATION_LABELS.birthdays).toBe('Geburtstage der Mitglieder')
  })
})
