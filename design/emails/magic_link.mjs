// The sign-in code: Supabase's "Magic Link" and "Confirm signup" templates, one body for both
// (config.toml; README, "Auth and database settings"). The member types the six digits into the app;
// there is no link, so there is no {{ .ConfirmationURL }} and no button. The subject, „Dein Anmelde-Code
// für Bookretreats“, lives in config.toml and the dashboard, not here.

/**
 * Where the generated files go, relative to the repo root. The second is a copy for the hosted
 * project's config (deploy/supabase): the Supabase CLI refuses a template outside its workdir, so
 * the two copies are written from here and CI checks that they are identical (tokens.yml).
 */
export const output = [
  'supabase/templates/magic_link.html',
  'deploy/supabase/templates/magic_link.html',
  // The same mail as a module for the Send Email Hook (supabase/functions/send-auth-email): a deployed
  // function cannot read the repo's HTML, so it imports it. Written by emails.mjs (a `.ts` output).
  'supabase/functions/send-auth-email/magic_link.ts',
]

/** The subject, the one place it is typed for the hook; config.toml and the dashboard carry it for the SMTP path. */
export const subject = 'Dein Anmelde-Code für Bookretreats'

/** Supabase fills `{{ .Token }}`; the app never uses links, so none may sneak in. */
export const requires = ['{{ .Token }}']
export const forbids = ['{{ .ConfirmationURL }}', '<a ']

/** Sample values for `web`'s preview script: what Supabase would fill in for each variable. */
export const sample = { '{{ .Token }}': '482913' }

export function build(kit) {
  const { eyebrow, paragraph, code, space, px } = kit
  const below = `margin-top:${px(space('md'))}`
  return kit.render({
    title: subject,
    preheader: 'Dein Code: {{ .Token }}',
    content: [
      eyebrow('Dein Anmelde-Code'),
      paragraph('Gib diesen Code in der App ein:', { style: `margin-bottom:${px(space('md'))}` }),
      code('{{ .Token }}'),
      paragraph('Der Code gilt eine Stunde und kann einmal verwendet werden.', { step: 'caption', style: below }),
    ].join('\n'),
    footer: 'Wenn du das nicht warst, kannst du diese E-Mail ignorieren.',
  })
}
