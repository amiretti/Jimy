import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { RoutineMeta, RoutineStatusBadge } from '../components/RoutineInfo'
import { CardSkeleton, Loading } from '../components/Skeleton'

const NEW_ROUTINE = '/rutinas/nueva'
const DELETED_ROUTINES = '/rutinas/eliminadas'

/** Clave del `state` de la navegación con el aviso que se anuncia al llegar (por ejemplo, "Rutina eliminada."). */
export const ROUTINES_NOTICE = 'notice'

function noticeFrom(state: unknown): string {
  const notice = (state as Record<string, unknown> | null)?.[ROUTINES_NOTICE]
  return typeof notice === 'string' ? notice : ''
}

/**
 * Mis rutinas: la activa primero y distinguida con texto, no solo con color.
 * "Nueva rutina" va arriba; sin rutinas es la acción principal y queda junto al aviso.
 * Al pie, un link discreto a la papelera ("Eliminadas").
 */
export function RoutinesPage() {
  const { routines } = useServices()
  const state = useAsync(routines.listRoutines)
  const empty = state.status === 'ready' && state.value.length === 0
  const location = useLocation()
  const navigate = useNavigate()
  // El aviso se lee una vez al llegar y se saca del historial, para que recargar o volver no lo repita.
  const [notice] = useState(() => noticeFrom(location.state))
  // Solo se saca el aviso: cualquier otro estado de la navegación queda como estaba.
  const hasNotice = noticeFrom(location.state) !== ''
  useEffect(() => {
    if (!hasNotice) return
    const rest = { ...(location.state as Record<string, unknown>) }
    delete rest[ROUTINES_NOTICE]
    navigate(location.pathname, { replace: true, state: Object.keys(rest).length > 0 ? rest : null })
  }, [hasNotice, location.pathname, location.state, navigate])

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
      {/* La región existe desde el principio y el texto entra cuando termina la carga, para que se anuncie. */}
      <p className="notice" aria-live="polite">
        {state.status === 'loading' ? '' : notice}
      </p>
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
      {/* La papelera queda al pie y discreta: es una acción ocasional. */}
      <p className="page__footer">
        <Link to={DELETED_ROUTINES} className="text-link">
          Eliminadas
        </Link>
      </p>
    </main>
  )
}
