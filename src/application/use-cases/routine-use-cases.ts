import { duplicateName, sortDeletedRoutines, sortRoutines, type Routine } from '@domain/routine/routine'
import {
  hasErrors,
  newRoutineDraft,
  validateRoutineDraft,
  type RoutineDraft,
  type RoutineDraftErrors,
} from '@domain/routine/routine-draft'
import { draftForEdit, validateRoutineEdit, type RoutineEdit } from '@domain/routine/routine-edit'
import {
  normalizeExerciseDraft,
  sortExercisesByName,
  validateExerciseDraft,
  type Exercise,
  type ExerciseDraft,
  type ExerciseDraftErrors,
  type OwnExercise,
} from '@domain/catalog/exercise'
import type { ExerciseCatalog, RoutineRepository } from '../ports/ports'

export interface RoutineDeps {
  readonly routines: RoutineRepository
  readonly catalog: ExerciseCatalog
  /** Fecha local del usuario (YYYY-MM-DD). */
  readonly today: () => string
}

/** La rutina no cumple las reglas para guardarse; `errors` dice qué campo falla. */
export class InvalidRoutineDraftError extends Error {
  constructor(readonly errors: RoutineDraftErrors) {
    super('La rutina tiene datos inválidos.')
    this.name = 'InvalidRoutineDraftError'
  }
}

/** El ejercicio no cumple las reglas para crearse o modificarse; `errors` dice qué campo falla. */
export class InvalidExerciseDraftError extends Error {
  constructor(readonly errors: ExerciseDraftErrors) {
    super('El ejercicio tiene datos inválidos.')
    this.name = 'InvalidExerciseDraftError'
  }
}

/** El ejercicio ya no lo puede modificar ni eliminar el usuario: está publicado (solo el admin), eliminado o no es suyo. */
export class ExerciseNotEditableError extends Error {
  constructor() {
    super('El ejercicio no se puede modificar.')
    this.name = 'ExerciseNotEditableError'
  }
}

/** El ejercicio ya no se puede publicar: ya está publicado, se eliminó o no existe. */
export class ExerciseNotPublishableError extends Error {
  constructor() {
    super('El ejercicio no se puede publicar.')
    this.name = 'ExerciseNotPublishableError'
  }
}

/** Casos de uso de la gestión de rutinas (épica #3). */
export function createRoutineUseCases({ routines, catalog, today }: RoutineDeps) {
  return {
    listRoutines: async () => sortRoutines(await routines.list()),
    getRoutine: (routineId: string) => routines.get(routineId),

    /** Rutina nueva en blanco, o a partir de otra si se indica y existe. */
    newRoutineDraft: async (): Promise<RoutineDraft> => newRoutineDraft(await routines.nextNumber(), today()),

    /**
     * Duplica una rutina como «Copia de X», planificada, con sus datos, días e ítems tal cual (nombres del profe, notas,
     * superseries, por lado, variantes): así se carga una rutina nueva del profe, que después se ajusta y se activa.
     */
    duplicateRoutine: (routine: Pick<Routine, 'id' | 'name'>): Promise<Routine> =>
      routines.duplicate(routine.id, duplicateName(routine.name)),

    /** Valida con las reglas del dominio antes de guardar; devuelve el id de la rutina creada. */
    createRoutine: async (draft: RoutineDraft): Promise<string> => {
      const errors = validateRoutineDraft(draft)
      if (hasErrors(errors)) throw new InvalidRoutineDraftError(errors)
      return routines.create(draft)
    },

    /** Activa una rutina (la activa anterior termina hoy) y devuelve cómo quedó. */
    activateRoutine: async (routineId: string) => {
      await routines.activate(routineId)
      return routines.get(routineId)
    },

    /** Borrador para modificar una rutina existente; `null` si no existe. */
    editRoutineDraft: async (routineId: string): Promise<RoutineEdit | null> => {
      const routine = await routines.get(routineId)
      return routine ? draftForEdit(routine) : null
    },

    /** Valida con las reglas del dominio y guarda los cambios en la misma rutina. */
    updateRoutine: async (routineId: string, edit: RoutineEdit): Promise<void> => {
      const errors = validateRoutineEdit(edit)
      if (hasErrors(errors)) throw new InvalidRoutineDraftError(errors)
      await routines.update(routineId, edit)
    },

    /** Elimina una rutina sin borrar su historial; la base rechaza la activa. */
    deleteRoutine: (routineId: string) => routines.delete(routineId),
    restoreRoutine: (routineId: string) => routines.restore(routineId),
    /** Eliminadas, de la eliminada más recientemente a la más vieja. */
    listDeletedRoutines: async () => sortDeletedRoutines(await routines.listDeleted()),

    searchExercises: async (query: string) => {
      const term = query.trim()
      return term === '' ? [] : catalog.search(term)
    },

    /** Crea un ejercicio propio desde el editor de rutinas: limpia los datos, los valida y lo devuelve creado. */
    createExercise: async (draft: ExerciseDraft): Promise<Exercise> => {
      const exercise = normalizeExerciseDraft(draft)
      const errors = validateExerciseDraft(exercise)
      if (hasErrors(errors)) throw new InvalidExerciseDraftError(errors)
      return catalog.create(exercise)
    },

    /** Mis ejercicios (los propios, sin los eliminados), por nombre. */
    listMyExercises: async () => sortExercisesByName(await catalog.listMine()),

    /** Uno de mis ejercicios, para modificarlo; `null` si no existe o no es mío. */
    getMyExercise: (exerciseId: string) => catalog.getMine(exerciseId),

    /**
     * Modifica un ejercicio propio con las mismas reglas que el alta. El historial y el buscador lo leen por id, así que
     * el cambio se ve en todos lados; los ítems de las rutinas conservan su propio nombre.
     */
    updateExercise: async (exerciseId: string, draft: ExerciseDraft): Promise<OwnExercise> => {
      const exercise = normalizeExerciseDraft(draft)
      const errors = validateExerciseDraft(exercise)
      if (hasErrors(errors)) throw new InvalidExerciseDraftError(errors)
      const updated = await catalog.update(exerciseId, exercise)
      if (!updated) throw new ExerciseNotEditableError()
      return updated
    },

    /** Elimina (lógico) un ejercicio propio sin publicar: las rutinas y el historial que lo usan lo siguen mostrando. */
    deleteExercise: async (exerciseId: string): Promise<void> => {
      if (!(await catalog.delete(exerciseId))) throw new ExerciseNotEditableError()
    },

    /** Los ejercicios propios de todos los usuarios que el admin puede publicar, por nombre. */
    listExercisesToPublish: async () => sortExercisesByName(await catalog.listToPublish()),

    /** Publica un ejercicio en el catálogo de todos (solo el admin; no se despublica desde la app). */
    publishExercise: async (exerciseId: string): Promise<void> => {
      if (!(await catalog.publish(exerciseId))) throw new ExerciseNotPublishableError()
    },
  }
}

export type RoutineUseCases = ReturnType<typeof createRoutineUseCases>
