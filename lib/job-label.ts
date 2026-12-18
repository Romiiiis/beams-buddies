import { getEquipmentLabel } from '@/lib/industry-config'

export type JobOption = { id: string; customer_id: string; equipment_type: string | null; brand: string | null; model: string | null; install_location: string | null }

/** How a job is named in lists: the make and model, or the kind of equipment, plus where it is. */
export function jobLabel(j: Pick<JobOption, 'equipment_type' | 'brand' | 'model' | 'install_location'>) {
  const what = [j.brand, j.model].filter(Boolean).join(' ') || getEquipmentLabel(j.equipment_type) || 'Job'
  return j.install_location ? `${what} · ${j.install_location}` : what
}
