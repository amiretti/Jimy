import type { Exercise } from '../catalog/exercise'
import type { LoadPrescription, Range, Routine, RoutineItemKind } from './routine'

/**
 * Ítem de una rutina que se está creando o modificando: un ejercicio del catálogo con su prescripción o,
 * al modificar, una nota del profe ("elongar"), que no tiene ejercicio y cuyo texto es `name`.
 */
export interface DraftItem {
  /** Solo los ítems que ya están guardados; uno nuevo no tiene. */
  readonly id?: string
  /** Sin `kind` es un ejercicio: así se arma una rutina nueva. */
  readonly kind?: RoutineItemKind
  /** Siempre en un ejercicio; una nota no tiene. */
  readonly exerciseId?: string
  readonly name: string
  readonly sets?: Range
  readonly reps?: Range
  readonly durationS?: Range
  readonly load: LoadPrescription
  /** Series de aproximación. Puede quedar a medio cargar mientras se edita: para guardarla necesita las dos. */
  readonly warmup?: { readonly sets?: number; readonly reps?: number }
  readonly notes?: string
  /** Datos que el editor no muestra: al modificar una rutina se conservan tal como estaban. */
  readonly supersetGroup?: number
  readonly perSide?: boolean
  readonly variants?: number
}

export interface DraftDay {
  /** Solo los días que ya están guardados; uno nuevo no tiene. */
  readonly id?: string
  readonly label: string
  readonly items: readonly DraftItem[]
}

/** Lo que se carga de una rutina, nueva o modificada. Los días y los ejercicios respetan su orden. */
export interface RoutineFields {
  readonly name: string
  readonly trainer: string
  readonly goal: string
  readonly notes: string
  readonly days: readonly DraftDay[]
}

/** Rutina nueva antes de guardarla. */
export interface RoutineDraft extends RoutineFields {
  /** Si al guardar queda como la activa; si no, queda planificada. */
  readonly active: boolean
  /** Fecha de inicio (YYYY-MM-DD); solo cuenta si queda activa. */
  readonly startedOn: string
}

export type RoutineDraftErrors = {
  readonly name?: 'required'
  readonly days?: 'needs-exercise'
  readonly startedOn?: 'required'
  /** Solo al modificar una rutina finalizada. */
  readonly endedOn?: 'required' | 'before-start'
  /** Errores de la letra de cada día, por posición. */
  readonly dayLabels?: Readonly<Record<number, 'required' | 'duplicate'>>
  /** Errores de la prescripción de cada ejercicio: por posición del día y, dentro, por posición del ejercicio. */
  readonly items?: Readonly<Record<number, Readonly<Record<number, PrescriptionErrors>>>>
  /** Notas del profe sin texto, por posición del día y, dentro, por posición del ítem. */
  readonly noteTexts?: Readonly<Record<number, Readonly<Record<number, 'required'>>>>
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

/** Copia de la lista con el elemento de `index` un lugar antes o después; en los bordes queda igual. */
function moveAt<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta
  const moved = [...list]
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return moved
  ;[moved[index], moved[target]] = [moved[target]!, moved[index]!]
  return moved
}

/** Sube (-1) o baja (1) un día. */
export function moveDay(days: readonly DraftDay[], index: number, delta: -1 | 1): DraftDay[] {
  return moveAt(days, index, delta)
}

/** Sube (-1) o baja (1) un ítem dentro de su día y devuelve el día con el nuevo orden. */
export function moveItem(day: DraftDay, index: number, delta: -1 | 1): DraftDay {
  return { ...day, items: moveAt(day.items, index, delta) }
}

/** Las notas se muestran pero no tienen prescripción ni cuentan como ejercicio. */
export const isNote = (item: DraftItem) => item.kind === 'note'

export const isIsoDate = (value: string) => {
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
    ...validateRoutineFields(draft),
    ...(draft.active && !isIsoDate(draft.startedOn) && { startedOn: 'required' as const }),
  }
}

/** Reglas comunes a crear y modificar una rutina: todo menos las fechas. Una nota necesita su texto. */
export function validateRoutineFields(fields: RoutineFields): RoutineDraftErrors {
  return {
    ...(fields.name.trim() === '' && { name: 'required' as const }),
    ...(!fields.days.some((day) => day.items.some((item) => !isNote(item))) && { days: 'needs-exercise' as const }),
    ...dayLabelErrors(fields.days),
    ...itemErrors(fields.days),
    ...noteTextErrors(fields.days),
  }
}

/** Solo las notas en blanco, así un borrador válido no trae `noteTexts`. */
function noteTextErrors(days: readonly DraftDay[]): Pick<RoutineDraftErrors, 'noteTexts'> {
  const errors: Record<number, Record<number, 'required'>> = {}
  days.forEach((day, dayIndex) =>
    day.items.forEach((item, itemIndex) => {
      if (isNote(item) && item.name.trim() === '') errors[dayIndex] = { ...errors[dayIndex], [itemIndex]: 'required' }
    }),
  )
  return Object.keys(errors).length > 0 ? { noteTexts: errors } : {}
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
      if (isNote(item)) return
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

/** Sirve para los errores de cualquier borrador (rutina, ejercicio): uno válido no trae ningún campo. */
export const hasErrors = (errors: object) => Object.keys(errors).length > 0
