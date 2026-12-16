import { routineStatus, type Routine, type RoutineStatus } from './routine'
import { isIsoDate, validateRoutineFields, type DraftItem, type RoutineDraftErrors, type RoutineFields } from './routine-draft'

/**
 * Rutina existente mientras se modifica en el lugar: sus días e ítems guardados llevan `id`, las notas y los datos
 * que el editor no muestra viajan tal cual. El estado no cambia al modificar (activar es otra acción) y decide qué
 * fechas cuentan: una planificada no tiene, una activa solo inicio, una finalizada inicio y fin.
 */
export interface RoutineEdit extends RoutineFields {
  readonly status: RoutineStatus
  /** Fecha de inicio (YYYY-MM-DD); vacía si la rutina no la tiene. */
  readonly startedOn: string
  /** Fecha de fin (YYYY-MM-DD); vacía si la rutina no la tiene. */
  readonly endedOn: string
}

const byPosition = (a: { position: number }, b: { position: number }) => a.position - b.position

/** Borrador para modificar una rutina: los mismos días e ítems, en su orden, con todo lo que hay que conservar. */
export function draftForEdit(routine: Routine): RoutineEdit {
  return {
    status: routineStatus(routine),
    name: routine.name,
    trainer: routine.trainer ?? '',
    goal: routine.goal ?? '',
    notes: routine.notes ?? '',
    startedOn: routine.startedOn ?? '',
    endedOn: routine.endedOn ?? '',
    days: [...routine.days].sort(byPosition).map((day) => ({
      id: day.id,
      label: day.label,
      items: [...day.items].sort(byPosition).map(
        ({ id, kind, exerciseId, name, supersetGroup, sets, reps, durationS, load, warmup, perSide, variants, notes }): DraftItem => ({
          id,
          kind,
          exerciseId,
          name,
          supersetGroup,
          sets,
          reps,
          durationS,
          load,
          warmup,
          perSide,
          variants,
          notes,
        }),
      ),
    })),
  }
}

/**
 * Reglas para guardar una rutina modificada: las mismas que al crearla y los invariantes de fechas de #3 según su
 * estado. Una activa tiene fecha de inicio y no tiene fin; una finalizada tiene las dos y el fin no es anterior al
 * inicio. Una planificada no tiene fechas, así que no se miran.
 */
export function validateRoutineEdit(edit: RoutineEdit): RoutineDraftErrors {
  const needsStart = edit.status !== 'planned'
  const needsEnd = edit.status === 'ended'
  return {
    ...validateRoutineFields(edit),
    ...(needsStart && !isIsoDate(edit.startedOn) && { startedOn: 'required' as const }),
    ...(needsEnd && endedOnError(edit.startedOn, edit.endedOn)),
  }
}

function endedOnError(startedOn: string, endedOn: string): Pick<RoutineDraftErrors, 'endedOn'> {
  if (!isIsoDate(endedOn)) return { endedOn: 'required' }
  // Fechas ISO: el orden alfabético es el cronológico.
  return isIsoDate(startedOn) && endedOn < startedOn ? { endedOn: 'before-start' } : {}
}
