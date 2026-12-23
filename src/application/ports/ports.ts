import type { Routine } from '@domain/routine/routine'
import type { RoutineDraft } from '@domain/routine/routine-draft'
import type { RoutineEdit } from '@domain/routine/routine-edit'
import type { LastPerformance, Session, SetLog } from '@domain/session/session'
import type { ItemResolution, ItemStatus } from '@domain/session/progress'
import type { BodyWeight } from '@domain/body-weight/body-weight'
import type { Exercise, ExerciseDraft, OwnExercise } from '@domain/catalog/exercise'

/** Puertos: Application define qué necesita; Infrastructure (Supabase) lo implementa. */

export interface AuthUser {
  readonly id: string
  readonly email?: string
  readonly name?: string
  readonly avatarUrl?: string
  /**
   * Si tiene el rol admin (`app_metadata.role`). Sirve solo para mostrar u ocultar lo del admin: quien decide qué puede
   * hacer es la RLS de la base.
   */
  readonly isAdmin?: boolean
}

export interface AuthPort {
  currentUser(): Promise<AuthUser | null>
  signInWithGoogle(): Promise<void>
  signOut(): Promise<void>
  onChange(listener: (user: AuthUser | null) => void): () => void
}

export interface RoutineRepository {
  getActive(): Promise<Routine | null>
  /** Rutinas del usuario, sin las eliminadas. */
  list(): Promise<Routine[]>
  /** Detalle de una rutina; `null` si no existe o está eliminada. */
  get(routineId: string): Promise<Routine | null>
  /** Copia una rutina propia (datos, días e ítems, sin los archivados) en una nueva con ese nombre, planificada. */
  duplicate(routineId: string, name: string): Promise<Routine>
  /** Activa la rutina y archiva la anterior. */
  activate(routineId: string): Promise<void>
  /** Primera carga: crea la rutina inicial del profe (seed) para el usuario logueado. */
  seedInitial(): Promise<void>
  /** Número que va a recibir la próxima rutina del usuario (cuenta las eliminadas). */
  nextNumber(): Promise<number>
  /** Crea la rutina con sus días y ejercicios de una sola vez y devuelve su id. Si queda activa, archiva la anterior. */
  create(draft: RoutineDraft): Promise<string>
  /**
   * Reemplaza los datos, días e ítems de la rutina en el lugar: lo que tiene id se conserva y lo que falta se archiva
   * si tiene historial o se borra si no. No cambia cuál es la activa.
   */
  update(routineId: string, edit: RoutineEdit): Promise<void>
  /** Eliminación lógica: la rutina deja de listarse pero conserva sesiones, series y avance. La activa no se puede eliminar. */
  delete(routineId: string): Promise<void>
  /** Saca la rutina de Eliminadas y la deja como estaba (planificada o finalizada, nunca activa). */
  restore(routineId: string): Promise<void>
  /** Rutinas eliminadas del usuario, con su fecha de eliminación. */
  listDeleted(): Promise<Routine[]>
}

export interface SessionRepository {
  start(routineDayId: string): Promise<Session>
  findOpen(): Promise<Session | null>
  lastDayId(): Promise<string | undefined>
  finish(sessionId: string): Promise<void>
  logSet(set: Omit<SetLog, 'id' | 'loggedAt'>): Promise<SetLog>
  removeSet(setId: string): Promise<void>
  setLogs(sessionId: string): Promise<SetLog[]>
  /** `null` = destildado explícito (pisa el tilde automático). */
  setItemStatus(sessionId: string, routineItemId: string, status: ItemStatus | null): Promise<void>
  itemStatuses(sessionId: string): Promise<(Omit<ItemResolution, 'status'> & { status: ItemStatus | null })[]>
  /** Quita la resolución manual del ítem: vuelve a mandar el tilde automático. */
  clearItemStatus(sessionId: string, routineItemId: string): Promise<void>
}

export interface PerformanceRepository {
  /** Última sesión de cada ejercicio, de cualquier rutina, excluyendo la sesión actual. */
  lastPerformances(exerciseIds: readonly string[], excludeSessionId?: string): Promise<LastPerformance[]>
  /** Historial de un ejercicio, de la sesión más nueva a la más vieja. */
  history(exerciseId: string, limit?: number): Promise<LastPerformance[]>
}

export interface BodyWeightRepository {
  upsert(entry: BodyWeight): Promise<void>
  list(fromDate?: string): Promise<BodyWeight[]>
}

export interface ExerciseCatalog {
  /** Búsqueda difusa (pg_trgm) sobre nombre y alias. */
  search(query: string, limit?: number): Promise<Exercise[]>
  /** Crea un ejercicio propio del usuario logueado, sin publicar, y lo devuelve. */
  create(draft: ExerciseDraft): Promise<Exercise>
  /** Los que creó el usuario logueado, sin los eliminados, publicados o no. */
  listMine(): Promise<OwnExercise[]>
  /** Uno de los que creó el usuario logueado, sin eliminar; `null` si no existe o no es suyo. */
  getMine(exerciseId: string): Promise<OwnExercise | null>
  /**
   * Cambia los datos editables (no el slug) y devuelve cómo quedó; `null` si no se pudo modificar porque no existe o
   * ya no lo puede modificar (publicado o ajeno: solo el admin).
   */
  update(exerciseId: string, draft: ExerciseDraft): Promise<OwnExercise | null>
  /**
   * Borrado lógico (completa `deleted_at`): deja de verse en el buscador y en Mis ejercicios, pero el historial y las
   * rutinas lo siguen mostrando. `false` si no se pudo eliminar: no existe, ya estaba eliminado o ya no lo puede
   * eliminar (publicado o ajeno: solo el admin).
   */
  delete(exerciseId: string): Promise<boolean>
  /** Los propios sin publicar ni eliminar de todos los usuarios, para que el admin los publique. */
  listToPublish(): Promise<Exercise[]>
  /**
   * Publica un ejercicio (completa `published_at`): lo ven todos y su autor ya no lo modifica ni lo elimina. `false` si
   * no se pudo publicar: no existe, ya estaba publicado o eliminado. Solo el admin publica: a cualquier otro, la base se
   * lo rechaza.
   */
  publish(exerciseId: string): Promise<boolean>
}
