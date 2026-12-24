import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Routine } from '@domain/routine/routine'
import { useServices } from '../hooks/services'
import { useRetryableAsync } from '../hooks/use-async'
import { LoadError } from '../components/LoadError'
import { RoutineStatusBadge } from '../components/RoutineInfo'
import { CardSkeleton, Loading } from '../components/Skeleton'
import { BusyButton } from '../components/BusyButton'
import { formatDate } from '../components/format'

/** "15/12/26", con la fecha local del usuario (no la de UTC). */
const deletedOn = (deletedAt: string) => formatDate(new Date(deletedAt).toLocaleDateString('sv-SE'))

const without = (set: ReadonlySet<string>, id: string) => new Set([...set].filter((x) => x !== id))

/**
 * Papelera de rutinas: las eliminadas, de la más reciente a la más vieja, y "Restaurar" en cada una.
 * Restaurar la devuelve como estaba (planificada o finalizada); nunca queda activa.
 */
export function DeletedRoutinesPage() {
  const { routines } = useServices()
  const { state, reload } = useRetryableAsync(routines.listDeletedRoutines)
  const [restored, setRestored] = useState<ReadonlySet<string>>(new Set())
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set())
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  // A dónde va el foco cuando la tarjeta que lo tenía sale de la lista.
  const focusNext = useRef<HTMLElement | null>(null)

  // Layout effect: el foco se mueve en el mismo commit que saca la tarjeta, nunca queda un instante en body.
  useLayoutEffect(() => {
    const target = focusNext.current
    focusNext.current = null
    target?.focus()
  }, [restored])

  async function restore(routineId: string, event: MouseEvent<HTMLButtonElement>) {
    const row = event.currentTarget.closest('li')
    setPending((prev) => new Set(prev).add(routineId))
    setFailed((prev) => without(prev, routineId))
    try {
      await routines.restoreRoutine(routineId)
    } catch {
      setFailed((prev) => new Set(prev).add(routineId))
      return
    } finally {
      setPending((prev) => without(prev, routineId))
    }
    // Si el foco estaba en la tarjeta que se va, pasa a la siguiente (o a la anterior), y sin tarjetas al título.
    if (row?.contains(document.activeElement)) {
      const neighbor = row.nextElementSibling ?? row.previousElementSibling
      focusNext.current = neighbor?.querySelector<HTMLElement>('button') ?? heading.current
    }
    setRestored((prev) => new Set(prev).add(routineId))
    setNotice('Rutina restaurada.')
  }

  const visible = state.status === 'ready' ? state.value.filter((r) => !restored.has(r.id)) : []

  return (
    <main className="page">
      <Link to="/rutinas" className="back-link">
        Volver a mis rutinas
      </Link>
      <h1 ref={heading} tabIndex={-1}>
        Rutinas eliminadas
      </h1>
      <p className="notice" aria-live="polite">
        {notice}
      </p>
      {state.status === 'loading' && (
        <Loading label="Cargando rutinas eliminadas…">
          <div className="items">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </Loading>
      )}
      {state.status === 'error' && <LoadError message="No se pudieron cargar las rutinas eliminadas." onRetry={reload} />}
      {state.status === 'ready' && visible.length === 0 && (
        <div className="empty">
          <p className="status">No tenés rutinas eliminadas.</p>
        </div>
      )}
      {visible.length > 0 && (
        <ul className="items">
          {visible.map((routine) => (
            <DeletedRoutineCard
              key={routine.id}
              routine={routine}
              pending={pending.has(routine.id)}
              failed={failed.has(routine.id)}
              onRestore={(event) => void restore(routine.id, event)}
            />
          ))}
        </ul>
      )}
    </main>
  )
}

interface DeletedRoutineCardProps {
  readonly routine: Routine
  readonly pending: boolean
  readonly failed: boolean
  readonly onRestore: (event: MouseEvent<HTMLButtonElement>) => void
}

function DeletedRoutineCard({ routine, pending, failed, onRestore }: DeletedRoutineCardProps) {
  return (
    <li className="card deleted-routine">
      <div className="card__header">
        <h2 className="card__title">{routine.name}</h2>
        <RoutineStatusBadge routine={routine} />
      </div>
      <dl className="meta">
        <dt>Número</dt>
        <dd>{routine.number}</dd>
        <dt>Eliminada</dt>
        <dd>{routine.deletedAt ? deletedOn(routine.deletedAt) : 'Sin fecha'}</dd>
      </dl>
      {/* El nombre accesible dice cuál restaura; empieza con el texto visible (WCAG 2.5.3). */}
      <BusyButton
        className="btn btn--secondary deleted-routine__restore"
        aria-label={pending ? undefined : `Restaurar ${routine.name}`}
        pending={pending}
        pendingLabel="Restaurando…"
        onClick={onRestore}
      >
        Restaurar
      </BusyButton>
      {failed && (
        <p role="alert" className="error">
          No se pudo restaurar la rutina. Probá de nuevo.
        </p>
      )}
    </li>
  )
}
