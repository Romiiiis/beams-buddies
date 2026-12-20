'use client'

import { useEffect, useRef, useState } from 'react'
import type { SeriesPoint } from '@/lib/report-data'

const TEAL = '#2AA198'
const TEXT = '#0B1220'
const TEXT3 = '#64748B'
const BORDER = '#E8EDF2'
const WHITE = '#FFFFFF'
const FONT = 'var(--font-sans), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'

/** The smooth line chart used on Reports. Points hold a label, a tooltip line and a value. */
export function AreaChart({ series, maxVal, height = 240, isMobile = false, formatValue }: { series: SeriesPoint[]; maxVal: number; height?: number; isMobile?: boolean; formatValue: (v: number) => string }) {
  const [hovered, setHovered] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [svgWidth, setSvgWidth] = useState(600)

  useEffect(() => {
    function measure() {
      if (svgRef.current) setSvgWidth(svgRef.current.getBoundingClientRect().width)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // Leave room on the left for the widest value label so it is never cut off
  const PAD_L = Math.max(isMobile ? 8 : 12, Math.ceil(formatValue(Math.round(maxVal)).length * 5.8) + 12)
  const PAD_R = isMobile ? 8 : 12
  const PAD_T = 28
  const PAD_B = 34
  const chartW = svgWidth - PAD_L - PAD_R
  const chartH = height - PAD_T - PAD_B
  const n = series.length

  function xOf(i: number) {
    return PAD_L + (i / Math.max(n - 1, 1)) * chartW
  }
  function yOf(v: number) {
    const pct = maxVal > 0 ? v / maxVal : 0
    return PAD_T + chartH - pct * chartH
  }

  const points = series.map((s, i) => ({ x: xOf(i), y: yOf(s.total), ...s }))

  function smoothPath(pts: { x: number; y: number }[]) {
    if (pts.length < 2) return ''
    let d = `M ${pts[0].x} ${pts[0].y}`
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1]
      const curr = pts[i]
      const cpx = (prev.x + curr.x) / 2
      d += ` C ${cpx} ${prev.y}, ${cpx} ${curr.y}, ${curr.x} ${curr.y}`
    }
    return d
  }

  const linePath = smoothPath(points)
  const areaPath = linePath ? `${linePath} L ${points[n - 1].x} ${PAD_T + chartH} L ${points[0].x} ${PAD_T + chartH} Z` : ''

  // Skip repeated labels (an empty chart would otherwise read $0, $0, $1, $1, $1)
  const yTicks = [0, 0.25, 0.5, 0.75, 1]
    .map(f => ({ y: PAD_T + chartH - f * chartH, val: Math.round(maxVal * f) }))
    .filter((t, i, arr) => arr.findIndex(x => x.val === t.val) === i)

  // With many points, label every few; the newest point is always labelled
  const every = Math.max(1, Math.ceil(n / (isMobile ? 6 : 14)))

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <svg ref={svgRef} width="100%" height={height} style={{ display: 'block', overflow: 'visible' }} onMouseLeave={() => setHovered(null)}>
        <defs>
          <linearGradient id="reportsAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={TEAL} stopOpacity="0.18" />
            <stop offset="100%" stopColor={TEAL} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((t, i) => (
          <g key={i}>
            <line x1={PAD_L} x2={PAD_L + chartW} y1={t.y} y2={t.y} stroke={i === 0 ? BORDER : '#EEF2F7'} strokeWidth={i === 0 ? 1 : 0.8} strokeDasharray={i === 0 ? '0' : '4 3'} />
            <text x={PAD_L - 6} y={t.y + 3.5} textAnchor="end" fontSize="9" fontWeight="700" fill={TEXT3} fontFamily={FONT}>
              {formatValue(t.val)}
            </text>
          </g>
        ))}

        {points.map((p, i) => (
          <line key={`vl-${i}`} x1={p.x} x2={p.x} y1={PAD_T} y2={PAD_T + chartH} stroke={hovered === i ? '#CBD5E1' : 'transparent'} strokeWidth="1" strokeDasharray="3 2" />
        ))}

        {areaPath && <path d={areaPath} fill="url(#reportsAreaGrad)" />}
        {linePath && <path d={linePath} fill="none" stroke={TEAL} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}

        {points.map((p, i) => (
          <g key={`dot-${i}`}>
            {(n <= 40 || hovered === i) && (
              <circle cx={p.x} cy={p.y} r={hovered === i ? 5 : n > 20 ? 2.5 : 3.5} fill={hovered === i ? TEAL : WHITE} stroke={TEAL} strokeWidth={hovered === i ? 2.5 : 1.8} style={{ transition: 'r 0.15s, fill 0.15s' }} />
            )}
            <rect x={p.x - chartW / n / 2} y={PAD_T} width={chartW / n} height={chartH} fill="transparent" style={{ cursor: 'crosshair' }} onMouseEnter={() => setHovered(i)} />
          </g>
        ))}

        {points.map((p, i) =>
          (n - 1 - i) % every === 0 ? (
            <text key={`xl-${i}`} x={p.x} y={PAD_T + chartH + 20} textAnchor="middle" fontSize="10" fontWeight="700" fill={hovered === i ? TEXT : TEXT3} fontFamily={FONT}>
              {p.label}
            </text>
          ) : null
        )}

        {hovered !== null &&
          (() => {
            const p = points[hovered]
            const tw = 104
            const th = 38
            let tx = p.x - tw / 2
            if (tx < PAD_L) tx = PAD_L
            if (tx + tw > PAD_L + chartW) tx = PAD_L + chartW - tw
            const ty = Math.max(PAD_T - 2, p.y - th - 10)
            return (
              <g style={{ pointerEvents: 'none' }}>
                <rect x={tx} y={ty} width={tw} height={th} rx="8" fill={TEXT} />
                <text x={tx + tw / 2} y={ty + 13} textAnchor="middle" fontSize="9" fontWeight="700" fill="#94A3B8" fontFamily={FONT}>
                  {p.tip}
                </text>
                <text x={tx + tw / 2} y={ty + 27} textAnchor="middle" fontSize="12" fontWeight="900" fill={WHITE} fontFamily={FONT}>
                  {formatValue(p.total)}
                </text>
              </g>
            )
          })()}
      </svg>
    </div>
  )
}
