import type { LoadType } from '@domain/routine/routine'
import type { SetLog } from '@domain/session/session'

const kg = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })

/** "40 kg × 8", "violeta × 10", "30 s". */
export function formatSet(set: Pick<SetLog, 'reps' | 'load' | 'loadLabel' | 'durationS'>): string {
  if (set.durationS) return `${set.durationS} s`
  const load = set.load !== undefined && set.load > 0 ? `${kg.format(set.load)} kg` : set.loadLabel
  return [load, set.reps !== undefined ? `${set.reps}` : undefined].filter(Boolean).join(' × ')
}

export function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-')
  return `${d}/${m}/${y?.slice(2)}`
}

/** "1 día", "3 días". */
export const daysLabel = (count: number) => `${count} ${count === 1 ? 'día' : 'días'}`

/** "1 ejercicio", "8 ejercicios". */
export const exercisesLabel = (count: number) => `${count} ${count === 1 ? 'ejercicio' : 'ejercicios'}`

/** Nombres de los tipos de carga, en el orden en que se ofrecen. */
export const LOAD_TYPE_LABELS = {
  kg: 'Kilos',
  band: 'Banda',
  bodyweight: 'Peso corporal',
  time: 'Tiempo',
  none: 'Sin carga',
} as const satisfies Record<LoadType, string>
