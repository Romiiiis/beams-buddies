// The outline icons used in promotional emails. Email apps cannot show SVG, so app/api/promo/icon turns these
// into PNGs in whatever colour the business uses.
export const PROMO_ICON_NAMES = ['snowflake', 'coins', 'calendar', 'shield', 'people', 'thumbs', 'check', 'wrench', 'clipboard', 'home', 'clock', 'phone'] as const
export type PromoIconName = (typeof PROMO_ICON_NAMES)[number]

const flake = [0, 60, 120].map(a => `<g transform="rotate(${a} 12 12)"><path d="M12 2.5v19"/><path d="m9.2 5 2.8 2.6L14.8 5"/><path d="m9.2 19 2.8-2.6 2.8 2.6"/></g>`).join('')

const BODY: Record<PromoIconName, string> = {
  snowflake: flake,
  coins: '<ellipse cx="9" cy="6.5" rx="6" ry="2.8"/><path d="M3 6.5v4.2c0 1.5 2.7 2.8 6 2.8s6-1.3 6-2.8V6.5"/><path d="M3 10.7v4c0 1.5 2.7 2.8 6 2.8"/><ellipse cx="16" cy="15" rx="5.5" ry="2.6"/><path d="M10.5 15v3.4c0 1.4 2.5 2.6 5.5 2.6s5.5-1.2 5.5-2.6V15"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M8 2.5v4M16 2.5v4M3 10h18"/><path d="m9 15.2 2.2 2.2 4-4.2"/>',
  shield: '<path d="M12 2.8 20 6v5.8c0 5-3.4 8.2-8 9.4-4.6-1.2-8-4.4-8-9.4V6z"/><path d="m8.6 12 2.4 2.4 4.4-4.6"/>',
  people: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 20c0-3.4 2.8-6 6.2-6s6.2 2.6 6.2 6"/><circle cx="17.2" cy="9" r="2.6"/><path d="M17.2 14c2.5 0 4.4 1.9 4.4 4.6"/>',
  thumbs: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
  check: '<path d="M20 6 9 17l-5-5" stroke-width="2.6"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h6"/>',
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  clock: '<circle cx="12" cy="12" r="9.5"/><path d="M12 6.5V12l3.8 2"/>',
  phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
}

export function promoIconSvg(name: PromoIconName, hex: string) {
  const fill = name === 'phone'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="${fill ? hex : 'none'}" stroke="${fill ? 'none' : hex}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${BODY[name]}</svg>`
}
