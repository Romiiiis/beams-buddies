// The Jobuls logo. The hat is the "o", so never put the name in text beside the full logo.
//   colour:   on white or pale backgrounds
//   reversed: on black
//   white:    on teal or a photo
//   black:    one colour, for printing

type Tone = 'colour' | 'reversed' | 'white' | 'black'
type Props = { height?: number; tone?: Tone; style?: React.CSSProperties }

const file = (kind: 'logo' | 'mark', tone: Tone) => `/brand/jobuls-${kind}${tone === 'colour' ? '' : `-${tone}`}.svg`

/** The full name. Keep it at least 24px tall, or use JobulsMark instead. */
export function JobulsLogo({ height = 32, tone = 'colour', style }: Props) {
  return <img src={file('logo', tone)} alt="Jobuls" width={Math.round(height * 2.4325)} height={height} style={{ display: 'block', flexShrink: 0, ...style }} />
}

/** The hard hat face on its own, for narrow spaces such as the collapsed sidebar. */
export function JobulsMark({ height = 28, tone = 'colour', style }: Props) {
  return <img src={file('mark', tone)} alt="Jobuls" width={Math.round(height * 1.1238)} height={height} style={{ display: 'block', flexShrink: 0, ...style }} />
}
