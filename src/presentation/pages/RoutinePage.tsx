import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { formatPrescription, type Routine, type RoutineDay } from '@domain/routine/routine'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { RoutineMeta, RoutineStatusBadge } from '../components/RoutineInfo'
import { CardSkeleton, Loading, Skeleton } from '../components/Skeleton'
import { BusyButton } from '../components/BusyButton'
import { ROUTINES_NOTICE } from './RoutinesPage'

const BackLink = () => (
  <Link to="/rutinas" className="back-link">
    Volver a mis rutinas
  </Link>
)

/** Detalle de una rutina: sus datos, los días y los ejercicios de cada uno. */
export function RoutinePage() {
  const { routineId = '' } = useParams()
  const { routines } = useServices()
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
      <Link to={`/rutinas/${encodeURIComponent(routine.id)}/editar`} className="btn btn--secondary btn--block">
        Modificar
      </Link>
      <Link to={`/rutinas/nueva?desde=${encodeURIComponent(routine.id)}`} className="btn btn--secondary btn--block">
        Crear una rutina a partir de esta
      </Link>
      {routine.days.map((day) => (
        <DaySection key={day.id} day={day} />
      ))}
      {routine.active ? (
        <p className="form__hint delete-routine">Para eliminarla, primero activá otra rutina.</p>
      ) : (
        <DeleteRoutine routine={routine} />
      )}
    </main>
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

/**
 * Eliminar con confirmación en el lugar: el foco entra a la pregunta en "Cancelar" (la opción segura),
 * Escape o "Cancelar" la cierran y devuelven el foco a "Eliminar rutina".
 */
function DeleteRoutine({ routine }: { readonly routine: Routine }) {
  const { routines } = useServices()
  const navigate = useNavigate()
  const [state, setState] = useState<'closed' | 'confirming' | 'busy' | 'error'>('closed')
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const questionId = useId()
  const open = state !== 'closed'
  const busy = state === 'busy'

  useEffect(() => {
    if (open) cancel.current?.focus()
  }, [open])

  function close() {
    if (busy) return
    setState('closed')
    trigger.current?.focus()
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') close()
  }

  async function confirm() {
    setState('busy')
    try {
      await routines.deleteRoutine(routine.id)
      navigate('/rutinas', { state: { [ROUTINES_NOTICE]: 'Rutina eliminada.' } })
    } catch {
      setState('error')
    }
  }

  return (
    <div className="delete-routine">
      <button
        ref={trigger}
        type="button"
        className="btn btn--danger btn--block"
        aria-expanded={open}
        aria-controls={open ? questionId : undefined}
        onClick={() => (open ? close() : setState('confirming'))}
      >
        Eliminar rutina
      </button>
      {open && (
        <div id={questionId} role="group" aria-labelledby={`${questionId}-pregunta`} className="delete-routine__confirm">
          <p id={`${questionId}-pregunta`} className="delete-routine__question">
            ¿Eliminar «{routine.name}»? Vas a poder restaurarla desde Eliminadas.
          </p>
          <div className="delete-routine__actions">
            <BusyButton
              className="btn btn--danger"
              pending={busy}
              pendingLabel="Eliminando…"
              onClick={confirm}
              onKeyDown={closeOnEscape}
            >
              Sí, eliminar
            </BusyButton>
            <button ref={cancel} type="button" className="btn btn--secondary" onClick={close} onKeyDown={closeOnEscape} disabled={busy}>
              Cancelar
            </button>
          </div>
          {state === 'error' && (
            <p role="alert" className="error">
              No se pudo eliminar la rutina. Probá de nuevo.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

function DaySection({ day }: { readonly day: RoutineDay }) {
  const titleId = `dia-${day.id}`
  return (
    <section className="day" aria-labelledby={titleId}>
      <h2 id={titleId}>Día {day.label}</h2>
      {day.items.length === 0 ? (
        <p className="page__subtitle">Este día no tiene ejercicios.</p>
      ) : (
        <ol className="day__items">
          {day.items.map((item) => (
            <li key={item.id}>
              <span className="day__item-name">{item.name}</span>
              <span className="card__prescription">{formatPrescription(item)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
