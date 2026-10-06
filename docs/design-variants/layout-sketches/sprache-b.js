// Libellus' tab bar for the b-*.html sketches: every `<div class="tabbar">` with its
// <span>KARTE</span>… (the current one `.on`) becomes a glass capsule of 72 px tabs,
// 26 px icons (the app's own line icons), the current one in ink with a bolder stroke
// and the accent's dot under it; no labels. Static sketch helper, no app code.
const ICONS = {
  KARTE: '<path d="M9 4 3.5 6.2v13.3L9 17.3l6 2.5 5.5-2.3V4.2L15 6.5 9 4Z"/><path d="M9 4v13.3M15 6.5v13.3"/>',
  FRIENDS:
    '<circle cx="9" cy="8.4" r="3.2"/><path d="M3.2 19.6c.9-3.3 3.1-5 5.8-5s4.9 1.7 5.8 5"/><circle cx="16.6" cy="9.4" r="2.6"/><path d="M15.9 14.6c2.3-.1 4.1 1.5 4.9 4.4"/>',
  PROFIL: '<circle cx="12" cy="8.2" r="3.7"/><path d="M4.8 20c1.3-3.6 3.9-5.4 7.2-5.4s5.9 1.8 7.2 5.4"/>',
  ORGA: '<path d="M8.6 4.4H7a2 2 0 0 0-2 2v12.2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V6.4a2 2 0 0 0-2-2h-1.6"/><rect x="8.6" y="3" width="6.8" height="3.2" rx="1.2"/><path d="m9 13.4 2.1 2.1 4-4.2"/>',
}
for (const bar of document.querySelectorAll('.tabbar')) {
  bar.innerHTML = [...bar.querySelectorAll('span')]
    .map((span) => {
      const on = span.classList.contains('on')
      const unread = span.classList.contains('unread')
      return `<a class="tab${on ? ' on' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${on ? 1.9 : 1.5}" stroke-linecap="round" stroke-linejoin="round">${ICONS[span.textContent.trim()] ?? ''}</svg>${unread ? '<i class="badge"></i>' : ''}<b class="tabdot"></b></a>`
    })
    .join('')
}
