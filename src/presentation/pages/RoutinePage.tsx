import { useCallback } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatPrescription, type RoutineDay } from '@domain/routine/routine'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { RoutineMeta, RoutineStatusBadge } from '../components/RoutineInfo'
import { CardSkeleton, Loading, Skeleton } from '../components/Skeleton'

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

  const routine = state.value
  return (
    <main className="page">
      <BackLink />
      <h1>
        {routine.name} <RoutineStatusBadge routine={routine} />
      </h1>
      <RoutineMeta routine={routine} detail />
      <Link to={`/rutinas/${encodeURIComponent(routine.id)}/editar`} className="btn btn--secondary btn--block">
        Modificar
      </Link>
      <Link to={`/rutinas/nueva?desde=${encodeURIComponent(routine.id)}`} className="btn btn--secondary btn--block">
        Crear una rutina a partir de esta
      </Link>
      {routine.days.map((day) => (
        <DaySection key={day.id} day={day} />
      ))}
    </main>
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
