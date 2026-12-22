import React from 'react'
import Link from 'next/link'

/** Fill in an address that can receive mail and it appears on both legal pages. */
export const SUPPORT_EMAIL = 'hello@beamsmarketing.com.au'

export type LegalSection = { title: string; text: string[] }

export function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: LegalSection[] }) {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '40px 20px 64px', color: '#334155', fontFamily: 'var(--font-sans), -apple-system, sans-serif', lineHeight: 1.65, fontSize: 15.5 }}>
      <Link href="/login" style={{ color: '#1F857C', fontWeight: 700, textDecoration: 'none' }}>Back to Jobuls</Link>
      <h1 style={{ fontSize: 30, color: '#0B1220', letterSpacing: '-0.03em', margin: '18px 0 4px' }}>{title}</h1>
      <p style={{ margin: 0, color: '#64748B', fontSize: 13.5 }}>Last updated {updated}</p>
      {sections.map(s => (
        <section key={s.title}>
          <h2 style={{ fontSize: 18, color: '#0B1220', margin: '28px 0 8px' }}>{s.title}</h2>
          {s.text.map(t => <p key={t} style={{ margin: '0 0 10px' }}>{t}</p>)}
        </section>
      ))}
      <h2 style={{ fontSize: 18, color: '#0B1220', margin: '28px 0 8px' }}>Contact</h2>
      <p style={{ margin: 0 }}>{SUPPORT_EMAIL ? <>Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</> : 'Contact Jobuls through the person who set up your account.'}</p>
    </main>
  )
}
