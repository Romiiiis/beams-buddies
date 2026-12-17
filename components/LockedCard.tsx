import React from 'react'
import { lockedMessage, type FeatureKey } from '@/lib/entitlements'

// Shown in place of a page or section the business's plan does not include.
// Display only: anything that costs money is also checked on the server.
export function LockedCard({ feature, title }: { feature: FeatureKey; title?: string }) {
  return (
    <div style={{ maxWidth: 460, margin: '72px auto', padding: '0 20px', textAlign: 'center', fontFamily: 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' }}>
      <div style={{ background: '#FFFFFF', border: '1px solid #E8EDF2', borderRadius: 16, padding: '32px 24px' }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: '#0B1220', letterSpacing: '-0.01em' }}>{title ?? 'Not on your plan'}</div>
        <p style={{ margin: '10px 0 0', fontSize: 14, color: '#64748B', lineHeight: 1.55 }}>{lockedMessage(feature)}</p>
      </div>
    </div>
  )
}
