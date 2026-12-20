import { kitFor } from '@/lib/promo-kits'
import { getLineItemPlaceholder } from '@/lib/industry-config'
import { EXAMPLES } from '@/lib/checklists'
import type { SampleTrade } from '@/lib/email-theme'

// How the automatic emails read for each industry: what the repeat visit is called, how often it usually happens,
// why it matters, and how the review request opens. Air conditioning keeps the original wording exactly.

export type AutomationProfile = {
  word: string // "service", "treatment", "clean", "safety check" ...
  months: number // the usual time between visits
  why: string // the sentence about why a regular visit matters
  hope: string // how the review request opens
}

const WHY = {
  run: 'Regular servicing keeps everything running efficiently and helps avoid unexpected breakdowns.',
  safety: 'Regular checks keep your home safe and catch problems before they become costly.',
  pest: 'Regular treatments stop pests coming back and protect your home.',
  clean: 'A regular clean keeps everything fresh and stops dirt building up.',
  care: 'Regular care keeps it looking its best and avoids bigger problems later.',
  water: 'Regular maintenance keeps water flowing properly and avoids damage.',
  security: 'Regular checks make sure your security works when you need it.',
  roof: 'A regular inspection finds leaks and storm damage before they get costly.',
  car: 'A regular detail protects the paint and keeps the car looking new.',
  septic: 'Regular pump-outs keep the system working and avoid costly failures.',
  gutter: 'Clear gutters protect your roof and stop overflows.',
  pickup: 'A regular pickup stops clutter building up.',
} as const

const HOPE = {
  run: 'We hope everything is working exactly as it should.',
  look: 'We hope you love how it looks.',
  clean: 'We hope everything is sparkling and just how you wanted it.',
  work: 'We hope you are happy with the finished work.',
  safe: 'We hope everything is working safely and exactly as it should.',
  move: 'We hope everything arrived safely and is just where you want it.',
} as const

const p = (word: string, months: number, why: keyof typeof WHY, hope: keyof typeof HOPE): AutomationProfile => ({ word, months, why: WHY[why], hope: HOPE[hope] })

const PROFILES: Record<string, AutomationProfile> = {
  hvac: p('service', 12, 'run', 'run'),
  plumbing: p('check', 12, 'water', 'run'),
  electrical: p('safety check', 12, 'safety', 'safe'),
  solar: p('health check', 12, 'run', 'run'),
  gas_fitting: p('safety check', 12, 'safety', 'safe'),
  refrigeration: p('service', 6, 'run', 'run'),
  painting: p('check-up', 24, 'care', 'look'),
  carpentry: p('check-up', 12, 'care', 'work'),
  tiling: p('check-up', 24, 'care', 'look'),
  roofing: p('inspection', 12, 'roof', 'work'),
  landscaping: p('maintenance visit', 3, 'care', 'look'),
  cleaning: p('clean', 3, 'clean', 'clean'),
  pest_control: p('treatment', 6, 'pest', 'work'),
  security: p('service', 12, 'security', 'safe'),
  concreting: p('check-up', 24, 'care', 'work'),
  fencing: p('check-up', 24, 'care', 'work'),
  glazing: p('check-up', 24, 'care', 'work'),
  general_trade: p('maintenance visit', 12, 'care', 'work'),
  pool_service: p('service', 3, 'water', 'run'),
  tree_care: p('inspection', 12, 'care', 'work'),
  pressure_washing: p('clean', 12, 'clean', 'look'),
  antenna_tv: p('signal check', 24, 'run', 'run'),
  appliance_repair: p('service', 12, 'run', 'run'),
  auto_detailing: p('detail', 6, 'car', 'look'),
  bricklaying: p('inspection', 24, 'care', 'work'),
  cabinet_making: p('check-up', 24, 'care', 'look'),
  carpet_cleaning: p('clean', 12, 'clean', 'clean'),
  commercial_cleaning: p('deep clean', 3, 'clean', 'clean'),
  demolition: p('site check', 12, 'care', 'work'),
  drain_cleaning: p('drain clean', 12, 'water', 'work'),
  excavation: p('check', 12, 'care', 'work'),
  flooring: p('check-up', 24, 'care', 'look'),
  garage_doors: p('service', 12, 'run', 'run'),
  gutter_cleaning: p('clean', 6, 'gutter', 'work'),
  insulation: p('inspection', 36, 'care', 'work'),
  irrigation: p('service', 12, 'water', 'run'),
  lawn_mowing: p('mow', 1, 'care', 'look'),
  locksmith: p('security check', 24, 'security', 'safe'),
  paving: p('check-up', 24, 'care', 'look'),
  plastering: p('check-up', 24, 'care', 'look'),
  property_maintenance: p('inspection', 6, 'care', 'work'),
  removals: p('check-in', 36, 'care', 'move'),
  renovations: p('check-up', 12, 'care', 'work'),
  rubbish_removal: p('pickup', 6, 'pickup', 'work'),
  septic_services: p('pump-out', 36, 'septic', 'run'),
  waterproofing: p('inspection', 12, 'roof', 'work'),
  welding: p('check-up', 24, 'care', 'work'),
  window_cleaning: p('clean', 3, 'clean', 'look'),
}

/** The wording and usual timing for an industry. Unknown or empty falls back to the air conditioning wording. */
export const automationProfile = (industry?: string | null): AutomationProfile => PROFILES[industry || ''] || PROFILES.hvac

/** Every industry that has its own profile (used by the check script and the Settings hint). */
export const AUTOMATION_PROFILE_IDS = Object.keys(PROFILES)

/** The choices for "repeat every" on a job, with the job's current value always included. */
export function intervalOptions(current?: number | string | null): { value: string; label: string }[] {
  const base = [1, 2, 3, 6, 12, 18, 24, 36, 60]
  const cur = Number(current)
  const all = cur > 0 && !base.includes(cur) ? [...base, cur].sort((a, b) => a - b) : base
  return all.map(m => ({ value: String(m), label: m === 1 ? 'Every month' : `Every ${m} months` }))
}

const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The example shown in the "What do they need?" box on a new lead, in the business's own trade. */
export function leadExample(industry?: string | null): string {
  if (!industry || industry === 'hvac') return 'e.g. Split system not cooling, wants a quote for a replacement'
  return `e.g. Needs a ${kitFor(industry).rep}, wants a quote`
}

/** What a customer of each trade typically has, for the example emails on the Marketing tab. */
const SAMPLE_THING: Record<string, string> = {
  plumbing: 'hot water system', electrical: 'switchboard', solar: 'solar panels', gas_fitting: 'gas heater',
  refrigeration: 'commercial fridge', painting: 'interior walls', carpentry: 'timber deck', tiling: 'floor tiles',
  roofing: 'metal roof', landscaping: 'lawn and garden', cleaning: 'home', pest_control: 'home', security: 'alarm system',
  concreting: 'driveway', fencing: 'fence', glazing: 'windows', general_trade: 'property', pool_service: 'pool',
  tree_care: 'trees', pressure_washing: 'driveway', antenna_tv: 'antenna', appliance_repair: 'washing machine',
  auto_detailing: 'car', bricklaying: 'garden wall', cabinet_making: 'kitchen cabinets', carpet_cleaning: 'carpets',
  commercial_cleaning: 'office', demolition: 'site', drain_cleaning: 'drains', excavation: 'site', flooring: 'timber floor',
  garage_doors: 'garage door', gutter_cleaning: 'gutters', insulation: 'ceiling insulation', irrigation: 'sprinkler system',
  lawn_mowing: 'lawn', locksmith: 'door locks', paving: 'patio', plastering: 'plasterboard', property_maintenance: 'rental property',
  removals: 'move', renovations: 'renovation', rubbish_removal: 'household rubbish', septic_services: 'septic tank',
  waterproofing: 'bathroom', welding: 'gate', window_cleaning: 'windows',
}

/** null for air conditioning (and unknown trades), which keep the original split system example. */
export function emailSample(industry?: string | null): SampleTrade | null {
  const thing = SAMPLE_THING[industry || '']
  if (!thing) return null
  const { word, why, hope } = automationProfile(industry)
  return { thing, line: getLineItemPlaceholder(industry).replace(/^e\.g\.\s*/, ''), word, why, hope }
}

/** The starting checklists offered, in the business's own trade. Air conditioning keeps its detailed pair. */
export function examplesFor(industry?: string | null): typeof EXAMPLES {
  if (!industry || industry === 'hvac') return EXAMPLES
  const kit = kitFor(industry)
  return [
    {
      name: capFirst(kit.svc),
      requires_signature: false,
      items: [
        { text: 'Photo before you start', type: 'photo' },
        ...kit.checks.map(text => ({ text, type: 'check' as const })),
        { text: 'Anything to tell the customer', type: 'text' },
      ],
    },
    EXAMPLES[EXAMPLES.length - 1],
  ]
}

/** The example name for a new checklist template. */
export function checklistExample(industry?: string | null): string {
  if (!industry || industry === 'hvac') return 'e.g. Air conditioner service'
  return `e.g. ${capFirst(kitFor(industry).svc)}`
}
