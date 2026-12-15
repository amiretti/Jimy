import { Link } from 'react-router-dom'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { RoutineMeta, RoutineStatusBadge } from '../components/RoutineInfo'
import { CardSkeleton, Loading } from '../components/Skeleton'

const NEW_ROUTINE = '/rutinas/nueva'

/**
 * Mis rutinas: la activa primero y distinguida con texto, no solo con color.
 * "Nueva rutina" va arriba; sin rutinas es la acción principal y queda junto al aviso.
 */
export function RoutinesPage() {
  const { routines } = useServices()
  const state = useAsync(routines.listRoutines)
  const empty = state.status === 'ready' && state.value.length === 0

  return (
    <main className="page">
      <div className="page__header">
        <h1>Mis rutinas</h1>
        {state.status !== 'loading' && !empty && (
          <Link to={NEW_ROUTINE} className="btn btn--secondary btn--link">
            Nueva rutina
          </Link>
        )}
      </div>
      {state.status === 'loading' && (
        <Loading label="Cargando rutinas…">
          <div className="items">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </Loading>
      )}
      {state.status === 'error' && (
        <p role="alert" className="error">
          No se pudieron cargar las rutinas.
        </p>
      )}
      {empty && (
        <div className="empty">
          <p className="status">Todavía no tenés rutinas.</p>
          <Link to={NEW_ROUTINE} className="btn btn--primary btn--link">
            Nueva rutina
          </Link>
        </div>
      )}
      {state.status === 'ready' && state.value.length > 0 && (
        <ul className="items">
          {state.value.map((routine) => (
            <li key={routine.id} className={`card routine-card${routine.active ? ' routine-card--active' : ''}`}>
              <div className="card__header">
                <h2 className="card__title">
                  <Link to={`/rutinas/${routine.id}`} className="routine-card__link">
                    {routine.name}
                  </Link>
                </h2>
                <RoutineStatusBadge routine={routine} />
              </div>
              <RoutineMeta routine={routine} />
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
