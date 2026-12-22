'use client'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'

const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const BG = '#FAFAFA'

function CenterState({ text }: { text: string }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        background: BG,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        fontFamily: 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <div
        style={{
          background: '#fff',
          border: `1px solid ${BORDER}`,
          borderRadius: '12px',
          padding: '28px 32px',
          fontSize: '14px',
          color: TEXT3,
          textAlign: 'center',
          minWidth: '220px',
        }}
      >
        {text}
      </div>
    </div>
  )
}

/** A normal web address in one standard form, or '' for anything else (javascript: and other schemes). */
function webAddress(value: unknown) {
  try {
    const u = new URL(String(value || '').trim())
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : ''
  } catch {
    return ''
  }
}

function TrackReviewContent() {
  const searchParams = useSearchParams()
  const [dead, setDead] = useState(false)

  useEffect(() => {
    async function track() {
      const jobId = searchParams.get('job')
      const platform = searchParams.get('platform')
      const url = searchParams.get('url')

      // The database looks up the customer and business from the job itself,
      // so a crafted link can't record clicks against another business.
      // It answers with that business's own review links.
      let links: unknown[] = []
      if (jobId && platform) {
        const { data } = await supabase.rpc('record_review_click', { p_job_id: jobId, p_platform: platform })
        if (Array.isArray(data)) links = data
      }

      // Only ever go to one of those links, so this page cannot be used to send someone anywhere else
      let target = webAddress(url)
      if (!target && url) {
        try { target = webAddress(decodeURIComponent(url)) } catch {}
      }
      if (target && links.some(link => webAddress(link) === target)) window.location.href = target
      else setDead(true)
    }

    track()
  }, [searchParams])

  return <CenterState text={dead ? 'This link is no longer working. Please contact the business.' : 'Redirecting…'} />
}

export default function TrackReviewPage() {
  return (
    <Suspense fallback={<CenterState text="Loading…" />}>
      <TrackReviewContent />
    </Suspense>
  )
}