import { Geist, Poppins } from 'next/font/google'

// Font for the sign-in and password pages (chosen login design: option 10, Geist)
export const authFont = Geist({ subsets: ['latin'], variable: '--font-auth', display: 'swap' })

// The name in heavy lettering on the log in page, under the 3D helmet's rules: plain letters, nothing overlapping
export const wordmarkFont = Poppins({ subsets: ['latin'], weight: '800', display: 'swap' })
