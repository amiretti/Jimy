import { sortRoutines } from '@domain/routine/routine'
import type { RoutineRepository } from '../ports/ports'

export interface RoutineDeps {
  readonly routines: RoutineRepository
}

/** Casos de uso de la gestión de rutinas (épica #3). */
export function createRoutineUseCases({ routines }: RoutineDeps) {
  return {
    listRoutines: async () => sortRoutines(await routines.list()),
    getRoutine: (routineId: string) => routines.get(routineId),
  }
}

export type RoutineUseCases = ReturnType<typeof createRoutineUseCases>
