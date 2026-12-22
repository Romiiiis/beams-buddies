// The one place the product's name and web addresses live. Safe to import from pages and API routes.
//
// The addresses still say jobyra.app on purpose: they only change once the new domain is bought and working.
// To move them, set the two environment variables in Vercel. No code change is needed.

export const BRAND_NAME = 'Jobuls'

/** Where the app runs. Used in links inside emails, booking links and sign-in callbacks. */
export const APP_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'https://jobyra.app').replace(/\/$/, '')

/** The domain emails are sent from. It must be verified in Resend before it is changed. */
export const SEND_DOMAIN = process.env.NEXT_PUBLIC_SEND_DOMAIN || 'mail.jobyra.app'

export const BRAND_COLOURS = {
  teal: '#1F857C', // logo and app icon
  black: '#000000', // logo lettering, and the logo's dark background
  tealOnDark: '#3DBFB2', // the hat, on black only
} as const
