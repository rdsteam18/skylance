const paths = {
  hunter:
    '<path fill="#FFCF72" d="M3 8l11 5 4-6 9 3-5 2-4 6-2 9-4-8-6-3 6 .5zm12 6 4-1-2-1z"/><path fill="white" d="M2 3l13 7-2 2-6-3zM11 5l5 3 4-4zM20 17l6-5 5 1-6 2-5 7-3 5z"/>',
  sword: '<path d="M6 27 25 8l3-5-5 2L4 25m1-9 10 10M26 27 7 8 4 3l5 2 19 20m-1-9L17 26"/>',
  shield: '<path d="m16 3 11 4v8q-1 8-11 14Q6 23 5 15V7zM16 8v15M10 13h12"/>',
  dodge: '<path d="m13 4 10 3-9 8 9 3-13 10 6-9-8-2zM3 9h6M1 13h5m19 0h5m-5 9h3"/>',
  jump: '<path d="M16 28V5M6 15 16 5l10 10M6 25v-5m20 5v-5"/>',
  drone:
    '<path d="m9 9 14 14M9 23 23 9"/><circle cx="7" cy="7" r="4"/><circle cx="25" cy="7" r="4"/><circle cx="7" cy="25" r="4"/><circle cx="25" cy="25" r="4"/><circle cx="16" cy="16" r="4"/>',
  map: '<path d="M3 7l8-3 10 3 8-3v21l-8 3-10-3-8 3zM11 4v21M21 7v21"/>',
  camera: '<path d="M3 9h7l2-4h8l2 4h7v17H3z"/><circle cx="16" cy="17" r="5.5"/>',
  settings:
    '<circle cx="16" cy="16" r="5"/><path d="M13 3h6l1 4 3 1 4-1 3 5-3 3v3l3 3-3 5-4-1-3 1-1 4h-6l-1-4-3-1-4 1-3-5 3-3v-3l-3-3 3-5 4 1 3-1Z"/>',
  gem: '<path d="M16 2 28 16 16 30 4 16Z"/><path fill="currentColor" stroke="none" d="M16 9 22 16 16 23 10 16Z"/>',
  pack: '<rect x="6" y="8" width="20" height="21" rx="6"/><path d="M12 8V4h8v4M6 18h20M16 16v5M3 15v8m26-8v8"/>',
  horse: '<path d="M9 28h18l-4-10 1-9-5-6-2 5-6-3-1 7-7 8 4 4 8-5z"/><path d="M14 13v1"/>',
  train:
    '<rect x="6" y="3" width="20" height="21" rx="5"/><path d="M7 14h18M16 6v8M11 24l-5 5m15-5 5 5M10 19h2m8 0h2"/>',
  car: '<path d="M4 25v-9l4-3 3-6h10l3 6 4 3v9zM8 13h16M8 19h3m10 0h3M8 25v3m16-3v3"/>',
  home: '<path d="m3 15 13-11 13 11M7 13v15h7v-8h4v8h7V13"/>',
  flag: '<path d="M7 29V4l19 4v12L7 16"/>',
  pin: '<path d="M16 29S6 18 6 12a10 10 0 1120 0c0 6-10 17-10 17Z"/><circle cx="16" cy="12" r="3.5"/>',
  close: '<path d="M6 6l20 20M6 26 26 6"/>',
  speak: '<path d="M6 6h20v16H15l-7 6v-6H6zM11 14h1m4 0h1m4 0h1"/>',
  left: '<path d="M23 5 11 16l12 11"/>',
  right: '<path d="m9 5 12 11L9 27"/>',
  interact: '<path d="M7 16V7h18v18H7v-4M15 12l5 5-5 5m4-5H2"/>',
  slash: '<path d="M7 25C18 26 26 17 28 3 20 13 14 17 7 20M4 17l10 11M8 23l-5 5"/>',
}
export function icon(name) {
  return (
    '<svg viewBox="0 0 32 32" fill="none" stroke="' +
    (name === 'hunter' ? 'none' : 'currentColor') +
    '" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.15" aria-hidden="true">' +
    paths[name] +
    '</svg>'
  )
}
export const portrait = `<svg viewBox="0 0 90 90" class="portrait">
<defs><linearGradient id="coat" x2=".4" y2="1"><stop stop-color="#fffefa"/><stop offset=".8" stop-color="#ffedcb"/><stop offset="1" stop-color="#cf996a"/></linearGradient></defs>
<circle cx="45" cy="49" r="37" fill="#245460" stroke="#fbd788" stroke-width="2"/>
<path fill="#153448" d="M18 73q24-30 54 0-27 24-54 0"/>
<g stroke="#3a2731" stroke-width="2.4" fill="url(#coat)">
<path d="M27 44C17 33 9 6 18 3s19 25 19 36M48 36C48 20 55-2 64 2s2 31-5 42"/>
<path fill="#f6a68b" stroke="none" d="M29 36Q14 7 20 9t13 27M52 36Q58 4 62 9t-5 30"/>
<path fill="#eb522b" d="M25 66q15 12 37-2l4 10-13 7-27-5-12 1 7-7-5-6z"/>
<path d="M22 49q4-21 27-20 18 0 19 22l5 5-5 1 2 5-8-1Q43 81 19 61h-5l5-5-4-2Z"/>
<path d="M21 42q20-12 45 0" stroke="#6e3928" stroke-width="7"/>
<g fill="#19425a" stroke="#d89239" stroke-width="4"><circle cx="34" cy="36" r="8"/><circle cx="54" cy="35" r="8"/></g>
<path stroke="white" d="m30 36 4-4m15 3 4-4"/>
<g fill="#302131" stroke="none"><ellipse cx="33" cy="52" rx="3.4" ry="5"/><ellipse cx="56" cy="51" rx="3.4" ry="5"/><circle cx="34" cy="50" r="1.3" fill="white"/><circle cx="57" cy="49" r="1.3" fill="white"/><path d="M41 55h7l-3 4z"/></g>
<path d="M39 60q3 4 6-2 3 5 6 1" fill="none" stroke-width="1.6"/>
<path stroke="#ec957e" d="M24 57h5m31-1h5"/>
</g></svg>`
