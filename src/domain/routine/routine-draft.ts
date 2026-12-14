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
  /** Series de aproximación. */
  readonly warmup?: { readonly sets: number; readonly reps: number }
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
 * Reglas para guardar una rutina: nombre, al menos un día con un ejercicio, una letra por día sin repetir
 * y los invariantes de fechas de #3
 * (una rutina activa tiene fecha de inicio y no tiene fin; una rutina nueva nunca tiene fecha de fin).
 */
export function validateRoutineDraft(draft: RoutineDraft): RoutineDraftErrors {
  return {
    ...(draft.name.trim() === '' && { name: 'required' as const }),
    ...(!draft.days.some((day) => day.items.length > 0) && { days: 'needs-exercise' as const }),
    ...(draft.active && !isIsoDate(draft.startedOn) && { startedOn: 'required' as const }),
    ...dayLabelErrors(draft.days),
  }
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
