import type { LoadType, Routine, RoutineItem, Range } from '@domain/routine/routine'
import type { LastPerformance, Session, SetLog } from '@domain/session/session'
import type { Exercise, OwnExercise } from '@domain/catalog/exercise'
import type { DraftDay, DraftItem, RoutineDraft } from '@domain/routine/routine-draft'
import type { RoutineEdit } from '@domain/routine/routine-edit'

/** Filas tal como vienen de Postgres (snake_case). Solo Infrastructure las conoce. */
export interface RoutineItemRow {
  id: string
  position: number
  kind: 'exercise' | 'note'
  exercise_id: string | null
  name: string
  superset_group: number | null
  sets_min: number | null
  sets_max: number | null
  reps_min: number | null
  reps_max: number | null
  duration_min_s: number | null
  duration_max_s: number | null
  load_type: LoadType
  load_min: number | null
  load_max: number | null
  load_label: string | null
  warmup_sets: number | null
  warmup_reps: number | null
  per_side: boolean
  variants: number | null
  notes: string | null
}

export interface RoutineRow {
  id: string
  number: number
  name: string
  started_on: string | null
  ended_on: string | null
  trainer: string | null
  goal: string | null
  notes: string | null
  active: boolean
  /** Opcional en el tipo para no exigirlo en cada fila de prueba; el select de rutinas siempre lo trae. */
  deleted_at?: string | null
  routine_days: { id: string; label: string; position: number; routine_items: RoutineItemRow[] }[]
}

export interface SetLogRow {
  id: string
  session_id: string
  exercise_id: string
  set_number: number
  kind: 'warmup' | 'work'
  reps: number | null
  load: number | null
  load_label: string | null
  duration_s: number | null
  logged_at: string
}

export interface SessionRow {
  id: string
  routine_day_id: string
  started_at: string
  finished_at: string | null
}

export interface ExerciseRow {
  id: string
  name: string
  slug: string
  aliases: string[]
  muscle_groups: string[]
  equipment: string | null
  default_load_type: LoadType
  instructions: string | null
}

/** Ejercicio propio: además, si está publicado (`published_at` es null mientras no lo publica el admin). */
export type OwnExerciseRow = ExerciseRow & { published_at: string | null }

const range = (min: number | null, max: number | null): Range | undefined =>
  min === null && max === null ? undefined : { min: min ?? max ?? 0, max: max ?? min ?? 0 }

const opt = <T>(value: T | null): T | undefined => value ?? undefined

export function toRoutineItem(row: RoutineItemRow): RoutineItem {
  return {
    id: row.id,
    position: row.position,
    kind: row.kind,
    exerciseId: opt(row.exercise_id),
    name: row.name,
    supersetGroup: opt(row.superset_group),
    sets: range(row.sets_min, row.sets_max),
    reps: range(row.reps_min, row.reps_max),
    durationS: range(row.duration_min_s, row.duration_max_s),
    load: {
      type: row.load_type,
      min: opt(row.load_min === null ? null : Number(row.load_min)),
      max: opt(row.load_max === null ? null : Number(row.load_max)),
      label: opt(row.load_label),
    },
    warmup: row.warmup_sets && row.warmup_reps ? { sets: row.warmup_sets, reps: row.warmup_reps } : undefined,
    perSide: row.per_side,
    variants: opt(row.variants),
    notes: opt(row.notes),
  }
}

export function toRoutine(row: RoutineRow): Routine {
  return {
    id: row.id,
    number: row.number,
    name: row.name,
    startedOn: opt(row.started_on),
    endedOn: opt(row.ended_on),
    trainer: opt(row.trainer),
    goal: opt(row.goal),
    notes: opt(row.notes),
    active: row.active,
    deletedAt: opt(row.deleted_at ?? null),
    days: [...row.routine_days]
      .sort((a, b) => a.position - b.position)
      .map((d) => ({
        id: d.id,
        label: d.label,
        position: d.position,
        items: [...d.routine_items].sort((a, b) => a.position - b.position).map(toRoutineItem),
      })),
  }
}

/** Payload de `create_routine`: los días y los ejercicios van en el orden del borrador. */
export function toRoutinePayload(draft: RoutineDraft) {
  return {
    name: draft.name,
    trainer: draft.trainer,
    goal: draft.goal,
    notes: draft.notes,
    days: draft.days.map((day) => ({ label: day.label, items: day.items.map(toRoutineItemPayload) })),
  }
}

const toRoutineItemPayload = (item: DraftItem) => ({
  exercise_id: item.exerciseId,
  sets_min: item.sets?.min ?? null,
  sets_max: item.sets?.max ?? null,
  reps_min: item.reps?.min ?? null,
  reps_max: item.reps?.max ?? null,
  duration_min_s: item.durationS?.min ?? null,
  duration_max_s: item.durationS?.max ?? null,
  load_type: item.load.type,
  load_min: item.load.min ?? null,
  load_max: item.load.max ?? null,
  load_label: item.load.label ?? null,
  warmup_sets: item.warmup?.sets ?? null,
  warmup_reps: item.warmup?.reps ?? null,
  notes: item.notes ?? null,
})

/**
 * Payload de `update_routine`: reemplaza la rutina entera, así que va todo, con null donde no hay dato. Los días y los
 * ítems guardados llevan su id; los nuevos, null. Las fechas siguen al estado: una planificada no tiene, una activa no
 * tiene fin.
 */
export function toRoutineUpdatePayload(edit: RoutineEdit) {
  return {
    name: edit.name,
    trainer: edit.trainer,
    goal: edit.goal,
    notes: edit.notes,
    started_on: edit.status === 'planned' ? null : edit.startedOn,
    ended_on: edit.status === 'ended' ? edit.endedOn : null,
    days: edit.days.map((day: DraftDay) => ({
      id: day.id ?? null,
      label: day.label,
      items: day.items.map((item) => ({
        id: item.id ?? null,
        kind: item.kind ?? 'exercise',
        // La base conserva el nombre del profe de un ejercicio que sigue; el de una nota es su texto.
        name: item.name,
        ...toRoutineItemPayload(item),
        exercise_id: item.exerciseId ?? null,
        superset_group: item.supersetGroup ?? null,
        per_side: item.perSide ?? false,
        variants: item.variants ?? null,
      })),
    })),
  }
}

export function toSetLog(row: SetLogRow): SetLog {
  return {
    id: row.id,
    sessionId: row.session_id,
    exerciseId: row.exercise_id,
    setNumber: row.set_number,
    kind: row.kind,
    reps: opt(row.reps),
    load: row.load === null ? undefined : Number(row.load),
    loadLabel: opt(row.load_label),
    durationS: opt(row.duration_s),
    loggedAt: row.logged_at,
  }
}

export function toSession(row: SessionRow): Session {
  return { id: row.id, routineDayId: row.routine_day_id, startedAt: row.started_at, finishedAt: opt(row.finished_at) }
}

export function toPerformance(exerciseId: string, date: string, sets: SetLogRow[]): LastPerformance {
  return { exerciseId, date: date.slice(0, 10), sets: sets.map(toSetLog) }
}

export function toExercise(row: ExerciseRow): Exercise {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    aliases: row.aliases,
    muscleGroups: row.muscle_groups,
    equipment: opt(row.equipment),
    defaultLoadType: row.default_load_type,
    instructions: opt(row.instructions),
  }
}

export function toOwnExercise(row: OwnExerciseRow): OwnExercise {
  return { ...toExercise(row), published: row.published_at !== null }
}
