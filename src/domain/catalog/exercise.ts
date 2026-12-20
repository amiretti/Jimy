import type { LoadType } from '../routine/routine'

/**
 * Ejercicio del catálogo: los publicados se comparten entre usuarios y los administra el admin; uno propio lo ve solo
 * su autor hasta que el admin lo publica.
 */
export interface Exercise {
  readonly id: string
  readonly name: string
  readonly slug: string
  readonly aliases: readonly string[]
  readonly muscleGroups: readonly string[]
  readonly equipment?: string
  readonly defaultLoadType: LoadType
  readonly instructions?: string
}

/**
 * Ejercicio creado por el usuario, con su estado: sin publicar lo ve solo su autor; publicado (lo decide el admin) está
 * en el catálogo de todos. El estado es propio de este listado: en el buscador o en una rutina no hace falta.
 */
export type OwnExercise = Exercise & { readonly published: boolean }

/** Orden alfabético en español: sin distinguir mayúsculas ni tildes, y la ñ después de la n. */
export function sortExercisesByName<T extends Pick<Exercise, 'name'>>(exercises: readonly T[]): T[] {
  return [...exercises].sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

/** Slug normalizado: minúsculas, sin tildes ni signos. Es único en el catálogo. */
export function toSlug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/** Largo máximo del nombre de un ejercicio, sin contar los espacios de los bordes. */
export const EXERCISE_NAME_MAX_LENGTH = 80

/** Ejercicio propio antes de crearlo o modificarlo: lo que carga el usuario en el formulario. */
export interface ExerciseDraft {
  readonly name: string
  readonly muscleGroups: readonly string[]
  /** Vacío si no usa equipamiento o no se indica. */
  readonly equipment: string
  readonly defaultLoadType: LoadType
}

export type ExerciseDraftErrors = {
  readonly name?: 'required' | 'too-long'
}

/** Ejercicio en blanco; el nombre puede venir del texto buscado. La carga por defecto es en kilos. */
export function newExerciseDraft(name = ''): ExerciseDraft {
  return { name, muscleGroups: [], equipment: '', defaultLoadType: 'kg' }
}

/** Borrador para modificar un ejercicio existente: sus datos editables (el slug no cambia). */
export function exerciseDraftFrom(exercise: Exercise): ExerciseDraft {
  return {
    name: exercise.name,
    muscleGroups: [...exercise.muscleGroups],
    equipment: exercise.equipment ?? '',
    defaultLoadType: exercise.defaultLoadType,
  }
}

/** Reglas para crear o modificar un ejercicio: nombre obligatorio y de largo acotado. */
export function validateExerciseDraft(draft: ExerciseDraft): ExerciseDraftErrors {
  const name = draft.name.trim()
  if (name === '') return { name: 'required' }
  if (name.length > EXERCISE_NAME_MAX_LENGTH) return { name: 'too-long' }
  return {}
}

/**
 * Lo que se guarda: nombre y equipamiento sin espacios en los bordes y los grupos musculares sin vacíos ni repetidos
 * (sin distinguir mayúsculas; queda el primero, como se escribió).
 */
export function normalizeExerciseDraft(draft: ExerciseDraft): ExerciseDraft {
  const seen = new Set<string>()
  const muscleGroups = draft.muscleGroups
    .map((group) => group.trim())
    .filter((group) => {
      const key = group.toLocaleLowerCase('es')
      if (group === '' || seen.has(key)) return false
      seen.add(key)
      return true
    })
  return { ...draft, name: draft.name.trim(), equipment: draft.equipment.trim(), muscleGroups }
}
