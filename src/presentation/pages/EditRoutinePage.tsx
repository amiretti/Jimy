import { useCallback } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { RoutineEdit } from '@domain/routine/routine-edit'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { RoutineDraftForm } from '../components/RoutineDraftForm'
import { CardSkeleton, Loading, Skeleton } from '../components/Skeleton'
import { withDay } from '../components/RoutineDays'

/** Modificar una rutina en el lugar: los mismos días y ejercicios, con sus notas y las fechas de su estado. Al guardar vuelve a su detalle, en el día que se estaba mirando. */
export function EditRoutinePage() {
  const { routineId = '' } = useParams()
  const { routines } = useServices()
  const navigate = useNavigate()
  const state = useAsync(useCallback(() => routines.editRoutineDraft(routineId), [routines, routineId]))
  const [params] = useSearchParams()
  const detail = withDay(`/rutinas/${encodeURIComponent(routineId)}`, params)

  const save = async (edit: RoutineEdit) => {
    await routines.updateRoutine(routineId, edit)
    navigate(detail)
  }

  if (state.status === 'loading') {
    return (
      <main className="page">
        <Loading label="Cargando rutina…">
          <Skeleton width="60%" height="2rem" />
          <Skeleton height="var(--touch-min)" />
          <CardSkeleton />
        </Loading>
      </main>
    )
  }

  if (state.status === 'error' || !state.value) {
    return (
      <main className="page">
        <Link to="/rutinas" className="back-link">
          Volver a mis rutinas
        </Link>
        {state.status === 'error' ? (
          <p role="alert" className="error">
            No se pudo cargar la rutina.
          </p>
        ) : (
          <p className="status">No encontramos esa rutina.</p>
        )}
      </main>
    )
  }

  return (
    <main className="page">
      <Link to={detail} className="back-link">
        Volver a la rutina
      </Link>
      <h1>Modificar rutina</h1>
      <RoutineDraftForm initial={state.value} onSave={save} submitLabel="Guardar cambios" />
    </main>
  )
}
