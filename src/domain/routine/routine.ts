/** Rango indicado por el profe. Es guía de progresión, no un límite estricto. */
export interface Range {
  readonly min: number
  readonly max: number
}

export type LoadType = 'kg' | 'band' | 'bodyweight' | 'time' | 'none'

export interface LoadPrescription {
  readonly type: LoadType
  readonly min?: number
  readonly max?: number
  /** Texto libre: color de banda ("violeta") o "sin" para peso corporal. */
  readonly label?: string
}

export type RoutineItemKind = 'exercise' | 'note'

export interface RoutineItem {
  readonly id: string
  readonly position: number
  /** `note` = elongo, foam, etc.: se muestra pero no se registra. */
  readonly kind: RoutineItemKind
  readonly exerciseId?: string
  readonly name: string
  /** Mismo número = superserie. */
  readonly supersetGroup?: number
  readonly sets?: Range
  readonly reps?: Range
  readonly durationS?: Range
  readonly load: LoadPrescription
  /** Series de aproximación, por ejemplo el "1×10 /". */
  readonly warmup?: { readonly sets: number; readonly reps: number }
  /** Se registra un solo valor, entendido como lo hecho en cada lado. */
  readonly perSide: boolean
  readonly variants?: number
  readonly notes?: string
}

export interface RoutineDay {
  readonly id: string
  readonly label: string
  readonly position: number
  readonly items: readonly RoutineItem[]
}

export interface Routine {
  readonly id: string
  /** Secuencial por usuario y nunca reutilizado; da el nombre por defecto "Rutina #N". */
  readonly number: number
  readonly name: string
  /** Cuándo se empezó a entrenar (YYYY-MM-DD). Sin fecha: planificada. */
  readonly startedOn?: string
  /** Cuándo se cambió por otra (YYYY-MM-DD). */
  readonly endedOn?: string
  readonly trainer?: string
  readonly goal?: string
  readonly notes?: string
  readonly active: boolean
  readonly days: readonly RoutineDay[]
  /** Cuándo se eliminó (timestamp ISO); solo lo tienen las rutinas de Eliminadas. */
  readonly deletedAt?: string
}

/** Nombre de la copia al duplicar una rutina. */
export const duplicateName = (name: string) => `Copia de ${name}`

export type RoutineStatus = 'planned' | 'active' | 'ended'

/** Planificada si nunca se empezó; finalizada si se entrenó y se cambió por otra. */
export function routineStatus(routine: Pick<Routine, 'active' | 'startedOn'>): RoutineStatus {
  if (routine.active) return 'active'
  return routine.startedOn ? 'ended' : 'planned'
}

const STATUS_ORDER: Record<RoutineStatus, number> = { active: 0, planned: 1, ended: 2 }

/**
 * Orden del listado: la activa, después las planificadas y al final las finalizadas.
 * Dentro de cada grupo, de la más nueva a la más vieja (fecha de fin y, si empata, número).
 */
export function sortRoutines<T extends Pick<Routine, 'active' | 'startedOn' | 'endedOn' | 'number'>>(
  routines: readonly T[],
): T[] {
  return [...routines].sort(
    (a, b) =>
      STATUS_ORDER[routineStatus(a)] - STATUS_ORDER[routineStatus(b)] ||
      (b.endedOn ?? '').localeCompare(a.endedOn ?? '') ||
      b.number - a.number,
  )
}

/**
 * Orden de Eliminadas: de la eliminada más recientemente a la más vieja.
 * Se compara el momento real (no el texto), así no importa el huso con el que venga cada fecha.
 */
export function sortDeletedRoutines<T extends Pick<Routine, 'deletedAt' | 'number'>>(routines: readonly T[]): T[] {
  const at = (r: T) => (r.deletedAt ? Date.parse(r.deletedAt) : 0)
  return [...routines].sort((a, b) => at(b) - at(a) || b.number - a.number)
}

/** Sugiere el día que sigue al último entrenado (A → B → C → A). */
export function suggestNextDay(days: readonly RoutineDay[], lastDayId?: string): RoutineDay | undefined {
  const ordered = [...days].sort((a, b) => a.position - b.position)
  if (ordered.length === 0) return undefined
  const lastIndex = ordered.findIndex((d) => d.id === lastDayId)
  return ordered[(lastIndex + 1) % ordered.length]
}

export type PrescriptionPartKind = 'warmup' | 'sets' | 'reps' | 'duration' | 'load'

export interface PrescriptionPart {
  readonly kind: PrescriptionPartKind
  readonly value: string
}

/** La prescripción por partes ("3", "6-8 c/lado", "30-60 kg"), para mostrarla rotulada. Una nota no tiene. */
export function prescriptionParts(item: RoutineItem): PrescriptionPart[] {
  if (item.kind === 'note') return []
  const parts: PrescriptionPart[] = []
  if (item.warmup) parts.push({ kind: 'warmup', value: `${item.warmup.sets}×${item.warmup.reps}` })
  if (item.sets) parts.push({ kind: 'sets', value: formatRange(item.sets) })
  if (item.reps) parts.push({ kind: 'reps', value: formatRange(item.reps) + (item.perSide ? ' c/lado' : '') })
  if (item.durationS) parts.push({ kind: 'duration', value: `${formatRange(item.durationS)} s` })
  const load = formatLoad(item.load)
  if (load) parts.push({ kind: 'load', value: load })
  return parts
}

/** Formatea la prescripción como en el papel del profe: "4×10-13×25-65 kg". */
export function formatPrescription(item: RoutineItem): string {
  if (item.kind === 'note') return item.notes ?? ''
  const parts = prescriptionParts(item)
  const main = parts
    .filter((p) => p.kind !== 'warmup')
    .map((p) => p.value)
    .join('×')
  const warmup = parts.find((p) => p.kind === 'warmup')
  return warmup ? `${warmup.value} / ${main}` : main
}

function formatRange({ min, max }: Range): string {
  return min === max ? `${min}` : `${min}-${max}`
}

function formatLoad(load: LoadPrescription): string {
  switch (load.type) {
    case 'kg':
      if (load.min === undefined && load.max === undefined) return ''
      return `${load.label ?? load.min ?? ''}${load.max !== undefined ? `-${load.max}` : ''} kg`
    case 'band':
      return `banda ${load.label ?? ''}`.trim()
    case 'bodyweight':
      return load.label ?? 'peso corporal'
    default:
      return ''
  }
}
