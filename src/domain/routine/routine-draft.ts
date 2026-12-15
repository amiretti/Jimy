import type { Exercise } from '../catalog/exercise'
import type { LoadPrescription, Range, Routine } from './routine'

/** Ejercicio del catálogo en una rutina que se está creando, con su prescripción. */
export interface DraftItem {
  readonly exerciseId: string
  readonly name: string
  readonly sets?: Range
  readonly reps?: Range
  readonly durationS?: Range
  readonly load: LoadPrescription
  /** Series de aproximación. Puede quedar a medio cargar mientras se edita: para guardarla necesita las dos. */
  readonly warmup?: { readonly sets?: number; readonly reps?: number }
  readonly notes?: string
}

export interface DraftDay {
  readonly label: string
  readonly items: readonly DraftItem[]
}

/** Rutina antes de guardarla. Los días y los ejercicios respetan su orden. */
export interface RoutineDraft {
  readonly name: string
  readonly trainer: string
  readonly goal: string
  readonly notes: string
  readonly days: readonly DraftDay[]
  /** Si al guardar queda como la activa; si no, queda planificada. */
  readonly active: boolean
  /** Fecha de inicio (YYYY-MM-DD); solo cuenta si queda activa. */
  readonly startedOn: string
}

export type RoutineDraftErrors = {
  readonly name?: 'required'
  readonly days?: 'needs-exercise'
  readonly startedOn?: 'required'
  /** Errores de la letra de cada día, por posición. */
  readonly dayLabels?: Readonly<Record<number, 'required' | 'duplicate'>>
  /** Errores de la prescripción de cada ejercicio: por posición del día y, dentro, por posición del ejercicio. */
  readonly items?: Readonly<Record<number, Readonly<Record<number, PrescriptionErrors>>>>
}

/**
 * Errores de un campo de la prescripción: un valor negativo, con decimales donde se cuentan enteros,
 * el mínimo mayor que el máximo o una aproximación con solo las series o solo las reps.
 */
export type PrescriptionError = 'negative' | 'not-integer' | 'inverted' | 'incomplete'

/** Un rango de series, reps o segundos: se cuentan en enteros. */
type CountRangeError = Exclude<PrescriptionError, 'incomplete'>

export type PrescriptionErrors = {
  readonly sets?: CountRangeError
  readonly reps?: CountRangeError
  readonly durationS?: CountRangeError
  /** Kilos mínimos y máximos: pueden tener decimales, como 12.5 kg. */
  readonly load?: Exclude<CountRangeError, 'not-integer'>
  readonly warmup?: Exclude<PrescriptionError, 'inverted'>
}

/** Letras de los días: A, B, C… */
const dayLabel = (index: number) => String.fromCharCode(65 + index)

/** Nombre por defecto: el número que sigue para el usuario. */
export const defaultRoutineName = (number: number) => `Rutina #${number}`

/** Rutina en blanco: nombre por defecto, días A, B y C, planificada y con hoy como inicio si se activa. */
export function newRoutineDraft(nextNumber: number, today: string): RoutineDraft {
  return {
    name: defaultRoutineName(nextNumber),
    trainer: '',
    goal: '',
    notes: '',
    days: [0, 1, 2].map((i) => ({ label: dayLabel(i), items: [] })),
    active: false,
    startedOn: today,
  }
}

/** Rutina nueva a partir de una existente: mismos datos, días y ejercicios, pero con nombre nuevo y sin fechas. */
export function draftFromRoutine(source: Routine, nextNumber: number, today: string): RoutineDraft {
  return {
    ...newRoutineDraft(nextNumber, today),
    trainer: source.trainer ?? '',
    goal: source.goal ?? '',
    notes: source.notes ?? '',
    days: [...source.days]
      .sort((a, b) => a.position - b.position)
      .map((day) => ({
        label: day.label,
        items: [...day.items]
          .sort((a, b) => a.position - b.position)
          // Solo los ejercicios del catálogo: las notas ("elongar") no forman parte del editor.
          .flatMap((item) =>
            item.kind === 'exercise' && item.exerciseId
              ? [
                  {
                    exerciseId: item.exerciseId,
                    name: item.name,
                    sets: item.sets,
                    reps: item.reps,
                    durationS: item.durationS,
                    load: item.load,
                    warmup: item.warmup,
                    notes: item.notes,
                  },
                ]
              : [],
          ),
      })),
  }
}

/** Agrega un día con la primera letra libre, así no se repite después de quitar uno. */
export function addDay(days: readonly DraftDay[]): DraftDay[] {
  const used = new Set(days.map((day) => day.label))
  let index = 0
  while (used.has(dayLabel(index))) index++
  return [...days, { label: dayLabel(index), items: [] }]
}

/** Ejercicio del catálogo recién agregado a un día: con su carga por defecto y sin prescripción todavía. */
export function draftItemFromExercise(exercise: Exercise): DraftItem {
  return { exerciseId: exercise.id, name: exercise.name, load: { type: exercise.defaultLoadType } }
}

export function removeDay(days: readonly DraftDay[], index: number): DraftDay[] {
  return days.filter((_, i) => i !== index)
}

const isIsoDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/**
 * Reglas para guardar una rutina: nombre, al menos un día con un ejercicio, una letra por día sin repetir,
 * rangos de la prescripción sin negativos ni el mínimo por encima del máximo y los invariantes de fechas de #3
 * (una rutina activa tiene fecha de inicio y no tiene fin; una rutina nueva nunca tiene fecha de fin).
 */
export function validateRoutineDraft(draft: RoutineDraft): RoutineDraftErrors {
  return {
    ...(draft.name.trim() === '' && { name: 'required' as const }),
    ...(!draft.days.some((day) => day.items.length > 0) && { days: 'needs-exercise' as const }),
    ...(draft.active && !isIsoDate(draft.startedOn) && { startedOn: 'required' as const }),
    ...dayLabelErrors(draft.days),
    ...itemErrors(draft.days),
  }
}

const isNegative = (value: number | undefined) => value !== undefined && value < 0
const isFraction = (value: number | undefined) => value !== undefined && !Number.isInteger(value)

/** Kilos: ningún valor negativo y, con los dos, el mínimo no supera al máximo. Cero vale. */
function loadError(min: number | undefined, max: number | undefined) {
  if (isNegative(min) || isNegative(max)) return 'negative'
  if (min !== undefined && max !== undefined && min > max) return 'inverted'
  return undefined
}

/** Series, reps o segundos: como los kilos, pero en números enteros. */
function countRangeError(range: Range | undefined): CountRangeError | undefined {
  if (!range) return undefined
  if (isNegative(range.min) || isNegative(range.max)) return 'negative'
  if (isFraction(range.min) || isFraction(range.max)) return 'not-integer'
  return loadError(range.min, range.max)
}

/** Aproximación: series y reps enteras, sin negativos y las dos cargadas. */
function warmupError(warmup: DraftItem['warmup']): PrescriptionErrors['warmup'] {
  if (!warmup) return undefined
  if (isNegative(warmup.sets) || isNegative(warmup.reps)) return 'negative'
  if (isFraction(warmup.sets) || isFraction(warmup.reps)) return 'not-integer'
  if (warmup.sets === undefined || warmup.reps === undefined) return 'incomplete'
  return undefined
}

function prescriptionErrors(item: DraftItem): PrescriptionErrors {
  const errors: PrescriptionErrors = {
    sets: countRangeError(item.sets),
    reps: countRangeError(item.reps),
    durationS: countRangeError(item.durationS),
    load: loadError(item.load.min, item.load.max),
    warmup: warmupError(item.warmup),
  }
  return Object.fromEntries(Object.entries(errors).filter(([, error]) => error !== undefined))
}

/** Solo los ejercicios con algún error, así un borrador válido no trae `items`. */
function itemErrors(days: readonly DraftDay[]): Pick<RoutineDraftErrors, 'items'> {
  const errors: Record<number, Record<number, PrescriptionErrors>> = {}
  days.forEach((day, dayIndex) =>
    day.items.forEach((item, itemIndex) => {
      const found = prescriptionErrors(item)
      if (Object.keys(found).length > 0) errors[dayIndex] = { ...errors[dayIndex], [itemIndex]: found }
    }),
  )
  return Object.keys(errors).length > 0 ? { items: errors } : {}
}

/** Cada día necesita una letra que no repita la de un día anterior (sin distinguir mayúsculas). */
function dayLabelErrors(days: readonly DraftDay[]): Pick<RoutineDraftErrors, 'dayLabels'> {
  const seen = new Set<string>()
  const errors: Record<number, 'required' | 'duplicate'> = {}
  days.forEach((day, index) => {
    const label = day.label.trim().toLocaleUpperCase('es')
    if (label === '') errors[index] = 'required'
    else if (seen.has(label)) errors[index] = 'duplicate'
    seen.add(label)
  })
  return Object.keys(errors).length > 0 ? { dayLabels: errors } : {}
}

export const hasErrors = (errors: RoutineDraftErrors) => Object.keys(errors).length > 0
