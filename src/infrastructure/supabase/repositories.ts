import type { SupabaseClient, User } from '@supabase/supabase-js'
import type {
  AuthPort,
  AuthUser,
  BodyWeightRepository,
  ExerciseCatalog,
  PerformanceRepository,
  RoutineRepository,
  SessionRepository,
} from '@application/ports/ports'
import { unwrap } from './client'
import {
  toExercise,
  toOwnExercise,
  toPerformance,
  toRoutine,
  toRoutinePayload,
  toRoutineUpdatePayload,
  toSession,
  toSetLog,
  type ExerciseRow,
  type OwnExerciseRow,
  type RoutineRow,
  type SessionRow,
  type SetLogRow,
} from './mappers'

const ROUTINE_SELECT =
  'id, number, name, started_on, ended_on, trainer, goal, notes, active, deleted_at, routine_days ( id, label, position, routine_items ( * ) )'

const OWN_EXERCISE_SELECT = 'id, name, slug, aliases, muscle_groups, equipment, default_load_type, instructions, published_at'

/** Los ids de la base son UUID: un id con otro formato no puede existir. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const toAuthUser = (user: User | null | undefined): AuthUser | null =>
  user
    ? {
        id: user.id,
        email: user.email,
        name: user.user_metadata?.full_name as string | undefined,
        avatarUrl: user.user_metadata?.avatar_url as string | undefined,
        // app_metadata la pone el dashboard; user_metadata la edita el propio usuario, así que no sirve para el rol.
        isAdmin: user.app_metadata?.role === 'admin',
      }
    : null

export function createSupabaseAuth(db: SupabaseClient): AuthPort {
  return {
    async currentUser() {
      const { data } = await db.auth.getUser()
      return toAuthUser(data.user)
    },
    async signInWithGoogle() {
      const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } })
      if (error) throw new Error(error.message)
    },
    async signOut() {
      await db.auth.signOut()
    },
    onChange(listener) {
      const { data } = db.auth.onAuthStateChange((_event, session) => listener(toAuthUser(session?.user)))
      return () => data.subscription.unsubscribe()
    },
  }
}

export function createSupabaseRoutines(db: SupabaseClient): RoutineRepository {
  /**
   * Rutinas con sus días e ítems, sin los archivados al modificarlas (conservan el historial pero ya no se muestran).
   * El filtro va sobre los recursos embebidos, no sobre la rutina: sin `!inner`, una rutina sin días visibles se trae igual.
   */
  const selectRoutines = () =>
    db
      .from('routines')
      .select(ROUTINE_SELECT)
      .is('routine_days.archived_at', null)
      .is('routine_days.routine_items.archived_at', null)
  async function byId(id: string) {
    return toRoutine(unwrap(await selectRoutines().eq('id', id).single<RoutineRow>()))
  }
  return {
    async getActive() {
      const row = unwrap(await selectRoutines().eq('active', true).maybeSingle<RoutineRow>())
      return row ? toRoutine(row) : null
    },
    async list() {
      const rows = unwrap(await selectRoutines().is('deleted_at', null).returns<RoutineRow[]>())
      return rows.map(toRoutine)
    },
    async get(routineId) {
      // Un id mal formado (por ejemplo, tipeado en la URL) haría fallar la consulta: es una rutina que no existe.
      if (!UUID.test(routineId)) return null
      const row = unwrap(await selectRoutines().eq('id', routineId).is('deleted_at', null).maybeSingle<RoutineRow>())
      return row ? toRoutine(row) : null
    },
    async duplicate(routineId, name) {
      const id = unwrap(await db.rpc('duplicate_routine', { p_routine_id: routineId, p_name: name })) as string
      return byId(id)
    },
    async activate(routineId) {
      // La fecha local del usuario: en el servidor, current_date es UTC.
      const today = new Date().toLocaleDateString('sv-SE')
      unwrap(await db.rpc('activate_routine', { p_routine_id: routineId, p_on: today }))
    },
    async seedInitial() {
      unwrap(await db.rpc('seed_initial_routine'))
    },
    async nextNumber() {
      return unwrap(await db.rpc('next_routine_number')) as number
    },
    async create(draft) {
      const id = unwrap(
        await db.rpc('create_routine', {
          p_routine: toRoutinePayload(draft),
          p_active: draft.active,
          // Solo cuenta si queda activa; una planificada puede tener el campo vacío, que no es una fecha válida.
          p_started_on: draft.active ? draft.startedOn : null,
        }),
      )
      return id as string
    },
    async update(routineId, edit) {
      unwrap(await db.rpc('update_routine', { p_routine_id: routineId, p_routine: toRoutineUpdatePayload(edit) }))
    },
    async delete(routineId) {
      unwrap(await db.rpc('delete_routine', { p_routine_id: routineId }))
    },
    async restore(routineId) {
      unwrap(await db.rpc('restore_routine', { p_routine_id: routineId }))
    },
    async listDeleted() {
      const rows = unwrap(await selectRoutines().not('deleted_at', 'is', null).returns<RoutineRow[]>())
      return rows.map(toRoutine)
    },
  }
}

export function createSupabaseSessions(db: SupabaseClient): SessionRepository {
  return {
    async start(routineDayId) {
      return toSession(unwrap(await db.from('sessions').insert({ routine_day_id: routineDayId }).select().single<SessionRow>()))
    },
    async findOpen() {
      const row = unwrap(
        await db
          .from('sessions')
          .select()
          .is('finished_at', null)
          .gte('started_at', new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString())
          .order('started_at', { ascending: false })
          .limit(1)
          .maybeSingle<SessionRow>(),
      )
      return row ? toSession(row) : null
    },
    async lastDayId() {
      const row = unwrap(
        await db.from('sessions').select('routine_day_id').order('started_at', { ascending: false }).limit(1).maybeSingle<{ routine_day_id: string }>(),
      )
      return row?.routine_day_id
    },
    async finish(sessionId) {
      unwrap(await db.from('sessions').update({ finished_at: new Date().toISOString() }).eq('id', sessionId))
    },
    async logSet(set) {
      const row = unwrap(
        await db
          .from('set_logs')
          .insert({
            session_id: set.sessionId,
            exercise_id: set.exerciseId,
            set_number: set.setNumber,
            kind: set.kind,
            reps: set.reps ?? null,
            load: set.load ?? null,
            load_label: set.loadLabel ?? null,
            duration_s: set.durationS ?? null,
          })
          .select()
          .single<SetLogRow>(),
      )
      return toSetLog(row)
    },
    async removeSet(setId) {
      unwrap(await db.from('set_logs').delete().eq('id', setId))
    },
    async setLogs(sessionId) {
      const rows = unwrap(await db.from('set_logs').select().eq('session_id', sessionId).order('logged_at').returns<SetLogRow[]>())
      return rows.map(toSetLog)
    },
    async setItemStatus(sessionId, routineItemId, status) {
      unwrap(
        await db
          .from('session_items')
          .upsert({ session_id: sessionId, routine_item_id: routineItemId, status, resolved_at: new Date().toISOString() }),
      )
    },
    async itemStatuses(sessionId) {
      const rows = unwrap(
        await db
          .from('session_items')
          .select('routine_item_id, status')
          .eq('session_id', sessionId)
          .returns<{ routine_item_id: string; status: 'done' | 'skipped' | null }[]>(),
      )
      return rows.map((r) => ({ routineItemId: r.routine_item_id, status: r.status }))
    },
    async clearItemStatus(sessionId, routineItemId) {
      unwrap(await db.from('session_items').delete().eq('session_id', sessionId).eq('routine_item_id', routineItemId))
    },
  }
}

type PerformanceRow = { exercise_id?: string; session_date: string; sets: SetLogRow[] }

export function createSupabasePerformance(db: SupabaseClient): PerformanceRepository {
  return {
    async lastPerformances(exerciseIds, excludeSessionId) {
      if (exerciseIds.length === 0) return []
      const rows = unwrap(
        await db.rpc('last_performances', { exercise_ids: exerciseIds, exclude_session: excludeSessionId ?? null }),
      ) as PerformanceRow[]
      return rows.map((r) => toPerformance(r.exercise_id ?? '', r.session_date, r.sets))
    },
    async history(exerciseId, limit = 50) {
      const rows = unwrap(await db.rpc('exercise_history', { p_exercise_id: exerciseId, max_sessions: limit })) as PerformanceRow[]
      return rows.map((r) => toPerformance(exerciseId, r.session_date, r.sets))
    },
  }
}

export function createSupabaseBodyWeights(db: SupabaseClient): BodyWeightRepository {
  return {
    async upsert(entry) {
      unwrap(await db.from('body_weights').upsert({ date: entry.date, weight_kg: entry.weightKg, note: entry.note ?? null }))
    },
    async list(fromDate) {
      let query = db.from('body_weights').select('date, weight_kg, note').order('date')
      if (fromDate) query = query.gte('date', fromDate)
      const rows = unwrap(await query.returns<{ date: string; weight_kg: number; note: string | null }[]>())
      return rows.map((r) => ({ date: r.date, weightKg: Number(r.weight_kg), note: r.note ?? undefined }))
    },
  }
}

export function createSupabaseCatalog(db: SupabaseClient): ExerciseCatalog {
  // Las políticas dejan leer los publicados y los propios (al admin, todos): el autor se filtra en la consulta.
  // Se pide primero el usuario y después se arma la consulta: el builder es thenable, devolverlo de una función async
  // lo ejecutaría.
  async function currentUserId() {
    const { data } = await db.auth.getUser()
    if (!data.user) throw new Error('No hay una sesión iniciada.')
    return data.user.id
  }
  const selectMine = (userId: string) =>
    db.from('exercises').select(OWN_EXERCISE_SELECT).eq('created_by', userId).is('deleted_at', null)
  return {
    async search(query, limit = 20) {
      const rows = unwrap(await db.rpc('search_exercises', { q: query, max_results: limit })) as ExerciseRow[]
      return rows.map(toExercise)
    },
    async create(draft) {
      // La base genera el slug, lo marca como propio y sin publicar, y devuelve la fila creada: una segunda lectura
      // podría fallar después de crearlo, y reintentar lo duplicaría.
      const row = unwrap(
        await db.rpc('create_exercise', {
          p_exercise: {
            name: draft.name,
            muscle_groups: draft.muscleGroups,
            equipment: draft.equipment || null,
            default_load_type: draft.defaultLoadType,
          },
        }),
      ) as ExerciseRow
      return toExercise(row)
    },
    async listMine() {
      const rows = unwrap(await selectMine(await currentUserId()).returns<OwnExerciseRow[]>())
      return rows.map(toOwnExercise)
    },
    async getMine(exerciseId) {
      // Un id mal formado (por ejemplo, tipeado en la URL) haría fallar la consulta: es un ejercicio que no existe.
      if (!UUID.test(exerciseId)) return null
      const userId = await currentUserId()
      const row = unwrap(await selectMine(userId).eq('id', exerciseId).maybeSingle<OwnExerciseRow>())
      return row ? toOwnExercise(row) : null
    },
    async update(exerciseId, draft) {
      if (!UUID.test(exerciseId)) return null
      // El slug no se manda: identifica al ejercicio y conserva su sufijo de propio. Las políticas solo dejan modificar
      // uno propio sin publicar (al admin, cualquiera); si no, el update no ve la fila y no cambia nada: sin filas, sin
      // error. maybeSingle lo devuelve como null, en vez del PGRST116 de single, que no se distingue de otros errores.
      const row = unwrap(
        await db
          .from('exercises')
          .update({
            name: draft.name,
            muscle_groups: draft.muscleGroups,
            equipment: draft.equipment || null,
            default_load_type: draft.defaultLoadType,
          })
          .eq('id', exerciseId)
          // Uno eliminado (en otra pestaña, mientras se editaba) no se modifica: ya no está en Mis ejercicios.
          .is('deleted_at', null)
          .select(OWN_EXERCISE_SELECT)
          .maybeSingle<OwnExerciseRow>(),
      )
      return row ? toOwnExercise(row) : null
    },
    async delete(exerciseId) {
      if (!UUID.test(exerciseId)) return false
      // Borrado lógico: la fila queda, así las rutinas y el historial que la usan la siguen leyendo. Como en update, las
      // políticas solo dejan tocar uno propio sin publicar; si no, ninguna fila cambia y maybeSingle da null.
      const row = unwrap(
        await db
          .from('exercises')
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', exerciseId)
          // Uno ya eliminado (en otra pestaña) conserva la fecha en que se eliminó.
          .is('deleted_at', null)
          .select('id')
          .maybeSingle<{ id: string }>(),
      )
      return row !== null
    },
    async listToPublish() {
      // Sin filtro por autor: al admin las políticas le dejan leer los de todos (a otro usuario, solo los suyos).
      const rows = unwrap(
        await db.from('exercises').select(OWN_EXERCISE_SELECT).is('published_at', null).is('deleted_at', null).returns<OwnExerciseRow[]>(),
      )
      return rows.map(toExercise)
    },
    async publish(exerciseId) {
      if (!UUID.test(exerciseId)) return false
      // Solo el admin puede completar published_at: al autor la política se lo rechaza con un error y a otro usuario no le
      // deja ver la fila (ninguna cambia). Uno ya publicado conserva su fecha y uno eliminado no se publica.
      const row = unwrap(
        await db
          .from('exercises')
          .update({ published_at: new Date().toISOString() })
          .eq('id', exerciseId)
          .is('published_at', null)
          .is('deleted_at', null)
          .select('id')
          .maybeSingle<{ id: string }>(),
      )
      return row !== null
    },
  }
}
