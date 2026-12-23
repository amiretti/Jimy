import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { Routine } from '@domain/routine/routine'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { RoutineMeta, RoutineStatusBadge } from '../components/RoutineInfo'
import { CardSkeleton, Loading, Skeleton } from '../components/Skeleton'
import { DeleteRoutine } from '../components/DeleteRoutine'
import { RoutineDays, withDay } from '../components/RoutineDays'
import { BusyButton } from '../components/BusyButton'
import { ROUTINES_NOTICE } from './RoutinesPage'

const BackLink = () => (
  <Link to="/rutinas" className="back-link">
    Volver a mis rutinas
  </Link>
)

/** Detalle de una rutina: sus datos y, día por día en pestañas, sus ejercicios. */
export function RoutinePage() {
  const { routineId = '' } = useParams()
  const { routines } = useServices()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const state = useAsync(useCallback(() => routines.getRoutine(routineId), [routines, routineId]))
  // La rutina tal como quedó al activarla, para no volver a pedirla.
  const [activated, setActivated] = useState<Routine | null>(null)

  if (state.status === 'loading') {
    return (
      <main className="page">
        <Loading label="Cargando rutina…">
          <Skeleton width="60%" height="2rem" />
          <CardSkeleton />
          <CardSkeleton />
        </Loading>
      </main>
    )
  }

  if (state.status === 'error' || !state.value) {
    return (
      <main className="page">
        <BackLink />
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

  const routine = activated?.id === state.value.id ? activated : state.value
  return (
    <main className="page">
      <BackLink />
      <h1>
        {routine.name} <RoutineStatusBadge routine={routine} />
      </h1>
      <RoutineMeta routine={routine} detail />
      {!routine.active && <ActivateRoutine routineId={routine.id} onActivated={setActivated} />}
      <p className="visually-hidden" aria-live="polite">
        {activated?.id === routine.id ? 'Rutina activada.' : ''}
      </p>
      <div className="routine-actions">
        <Link to={withDay(`/rutinas/${encodeURIComponent(routine.id)}/editar`, params)} className="btn btn--secondary btn--link">
          Modificar
        </Link>
        <DuplicateRoutine routine={routine} />
      </div>
      <RoutineDays days={routine.days} />
      {routine.active ? (
        <p className="form__hint delete-routine">Para eliminarla, primero activá otra rutina.</p>
      ) : (
        <DeleteRoutine
          routine={routine}
          onDeleted={() => navigate('/rutinas', { state: { [ROUTINES_NOTICE]: 'Rutina eliminada.' } })}
        />
      )}
    </main>
  )
}

/**
 * Duplicar: crea «Copia de X», planificada, con todo lo de esta, y abre su editor para ajustarla. Así se carga una rutina
 * nueva del profe a partir de la actual.
 */
function DuplicateRoutine({ routine }: { readonly routine: Routine }) {
  const { routines } = useServices()
  const navigate = useNavigate()
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')

  async function duplicate() {
    setState('busy')
    try {
      const copy = await routines.duplicateRoutine(routine)
      navigate(`/rutinas/${encodeURIComponent(copy.id)}/editar`)
    } catch {
      setState('error')
    }
  }

  return (
    <>
      <BusyButton className="btn btn--secondary" pending={state === 'busy'} pendingLabel="Duplicando…" onClick={duplicate}>
        Duplicar
      </BusyButton>
      {state === 'error' && (
        <p role="alert" className="error routine-actions__error">
          No se pudo duplicar la rutina. Probá de nuevo.
        </p>
      )}
    </>
  )
}

/** Activar esta rutina: la que estaba activa termina hoy y esta empieza hoy si no tenía fecha de inicio. */
function ActivateRoutine({ routineId, onActivated }: { readonly routineId: string; readonly onActivated: (r: Routine) => void }) {
  const { routines } = useServices()
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle')

  async function activate() {
    setState('busy')
    try {
      const routine = await routines.activateRoutine(routineId)
      // Si no existe o vuelve sin activar, no quedó activada: se avisa y se puede reintentar.
      if (!routine?.active) throw new Error('La rutina no quedó activa')
      onActivated(routine)
    } catch {
      setState('error')
    }
  }

  return (
    <div className="activate-routine">
      <button type="button" className="btn btn--primary btn--block" onClick={activate} disabled={state === 'busy'}>
        Activar esta rutina
      </button>
      <p className="form__hint">Si tenés otra rutina activa, termina hoy.</p>
      {state === 'error' && (
        <p role="alert" className="error">
          No se pudo activar la rutina. Probá de nuevo.
        </p>
      )}
    </div>
  )
}
