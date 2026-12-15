import { useCallback } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { RoutineDraft } from '@domain/routine/routine-draft'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { RoutineDraftForm } from '../components/RoutineDraftForm'
import { CardSkeleton, Loading, Skeleton } from '../components/Skeleton'

/**
 * Nueva rutina: arranca con el nombre que sigue y los días A, B y C, o a partir de otra con `?desde=<id>`.
 * Al guardar abre su detalle.
 */
export function NewRoutinePage() {
  const { routines } = useServices()
  const navigate = useNavigate()
  // Sin `desde`, o con `desde` vacío, se arranca en blanco.
  const fromRoutineId = useSearchParams()[0].get('desde') || undefined
  const state = useAsync(useCallback(() => routines.newRoutineDraft(fromRoutineId), [routines, fromRoutineId]))

  const save = async (draft: RoutineDraft) => {
    const routineId = await routines.createRoutine(draft)
    navigate(`/rutinas/${routineId}`)
  }

  return (
    <main className="page">
      <Link to="/rutinas" className="back-link">
        Volver a mis rutinas
      </Link>
      <h1>Nueva rutina</h1>
      {state.status === 'loading' && (
        <Loading label="Preparando la rutina…">
          <Skeleton height="var(--touch-min)" />
          <Skeleton height="var(--touch-min)" />
          <CardSkeleton />
        </Loading>
      )}
      {state.status === 'error' && (
        <p role="alert" className="error">
          No se pudo preparar la rutina.
        </p>
      )}
      {state.status === 'ready' && <RoutineDraftForm initial={state.value} onSave={save} />}
    </main>
  )
}
