import { useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { sortExercisesByName, type Exercise, type OwnExercise } from '@domain/catalog/exercise'
import { ExerciseNotEditableError } from '@application/use-cases/routine-use-cases'
import { useServices } from '../hooks/services'
import { useRetryableAsync } from '../hooks/use-async'
import { LoadError } from '../components/LoadError'
import { CardSkeleton, Loading } from '../components/Skeleton'
import { NewExerciseForm } from '../components/NewExerciseForm'
import { ConfirmAction } from '../components/ConfirmAction'
import { PUBLISH_EXERCISES } from './PublishExercisesPage'

/** Clave del `state` de la navegación con el aviso que se anuncia al llegar (por ejemplo, "Ejercicio modificado."). */
export const EXERCISES_NOTICE = 'notice'

function noticeFrom(state: unknown): string {
  const notice = (state as Record<string, unknown> | null)?.[EXERCISES_NOTICE]
  return typeof notice === 'string' ? notice : ''
}

/**
 * Mis ejercicios: los que creó el usuario, por nombre, con su estado en texto ("Sin publicar" o "Publicado").
 * Cada tarjeta abre el detalle del ejercicio y, si no está publicado, ofrece modificarlo y eliminarlo (lógico, con
 * confirmación: las rutinas y el historial lo siguen mostrando). "Nuevo ejercicio" abre el alta
 * en el lugar; sin ejercicios es la acción principal y queda junto al aviso. Al admin le ofrece, al pie, los ejercicios
 * de todos para publicar.
 */
export function ExercisesPage({ isAdmin = false }: { readonly isAdmin?: boolean }) {
  const { routines } = useServices()
  const { state, reload } = useRetryableAsync(routines.listMyExercises)
  // Los creados acá entran a la lista sin volver a pedirla.
  const [created, setCreated] = useState<readonly OwnExercise[]>([])
  const [creating, setCreating] = useState(false)
  // Los que se eliminan acá salen sin volver a pedir la lista.
  const [deletedIds, setDeletedIds] = useState<readonly string[]>([])
  const title = useRef<HTMLHeadingElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  // El aviso se lee una vez al llegar y se saca del historial, para que recargar o volver no lo repita.
  const [notice, setNotice] = useState(() => noticeFrom(location.state))
  // Solo se saca el aviso: cualquier otro estado de la navegación queda como estaba.
  const hasNotice = noticeFrom(location.state) !== ''
  useEffect(() => {
    if (!hasNotice) return
    const rest = { ...(location.state as Record<string, unknown>) }
    delete rest[EXERCISES_NOTICE]
    navigate(location.pathname, { replace: true, state: Object.keys(rest).length > 0 ? rest : null })
  }, [hasNotice, location.pathname, location.state, navigate])
  const [lastCreatedId, setLastCreatedId] = useState<string>()
  const newButton = useRef<HTMLButtonElement>(null)
  const createdLink = useRef<HTMLAnchorElement>(null)
  const returnFocus = useRef(false)

  const list =
    state.status === 'ready'
      ? sortExercisesByName([...state.value, ...created].filter((exercise) => !deletedIds.includes(exercise.id)))
      : []
  const empty = state.status === 'ready' && list.length === 0

  // El foco va al ejercicio recién creado, en el mismo commit que cierra el alta (nunca queda en body).
  useLayoutEffect(() => createdLink.current?.focus(), [lastCreatedId])

  // Al cancelar, el foco vuelve al botón que abrió el alta.
  useEffect(() => {
    if (creating || !returnFocus.current) return
    returnFocus.current = false
    newButton.current?.focus()
  }, [creating])

  function onCreated(exercise: Exercise) {
    // Uno recién creado siempre queda sin publicar: lo publica el admin.
    setCreated((prev) => [...prev, { ...exercise, published: false }])
    setLastCreatedId(exercise.id)
    setCreating(false)
    setNotice('Ejercicio creado.')
  }

  // La tarjeta (y el foco que tenía) desaparece: el foco va al título y el aviso nombra el ejercicio.
  function onDeleted(exercise: OwnExercise) {
    setDeletedIds((ids) => [...ids, exercise.id])
    setNotice(`«${exercise.name}» eliminado.`)
    title.current?.focus()
  }

  function onCancel() {
    returnFocus.current = true
    setCreating(false)
  }

  const openButton = (className: string) => (
    <button ref={newButton} type="button" className={className} onClick={() => {
        // Se limpia el aviso: si no, el próximo "Ejercicio creado." sería el mismo texto y no se volvería a anunciar.
        setNotice('')
        setCreating(true)
      }}>
      Nuevo ejercicio
    </button>
  )

  return (
    <main className="page">
      <div className="page__header">
        <h1 ref={title} tabIndex={-1}>
          Mis ejercicios
        </h1>
        {state.status === 'ready' && !empty && !creating && openButton('btn btn--secondary')}
      </div>
      {/* La región existe desde el principio y el texto entra cuando termina la carga, para que se anuncie. */}
      <p className="notice" aria-live="polite">
        {state.status === 'loading' ? '' : notice}
      </p>
      {creating && (
        // `.form` da a los campos la altura táctil y el estilo de los demás formularios.
        <div className="form">
          <NewExerciseForm initialName="" submitLabel="Crear ejercicio" onCreated={onCreated} onCancel={onCancel} />
        </div>
      )}
      {state.status === 'loading' && (
        <Loading label="Cargando tus ejercicios…">
          <div className="items">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </Loading>
      )}
      {state.status === 'error' && <LoadError message="No se pudieron cargar tus ejercicios." onRetry={reload} />}
      {empty && (
        <div className="empty">
          <p className="status">Todavía no creaste ejercicios.</p>
          {!creating && openButton('btn btn--primary')}
        </div>
      )}
      {list.length > 0 && (
        <ul className="items">
          {list.map((exercise) => (
            <ExerciseItem
              key={exercise.id}
              exercise={exercise}
              linkRef={exercise.id === lastCreatedId ? createdLink : undefined}
              onDeleted={() => onDeleted(exercise)}
            />
          ))}
        </ul>
      )}
      {isAdmin && (
        <p className="page__footer">
          <Link to={PUBLISH_EXERCISES} className="text-link">
            Ejercicios para publicar
          </Link>
        </p>
      )}
    </main>
  )
}

interface ExerciseItemProps {
  readonly exercise: OwnExercise
  readonly linkRef?: Ref<HTMLAnchorElement>
  readonly onDeleted: () => void
}

function deleteErrorMessage(error: unknown): string {
  return error instanceof ExerciseNotEditableError
    ? 'Este ejercicio ya no se puede eliminar: lo publicaron o ya lo eliminaron.'
    : 'No se pudo eliminar el ejercicio. Probá de nuevo.'
}

/**
 * Tarjeta entera como link al detalle; el estado describe el link, así se oye al recorrerlos. Uno publicado ya no lo
 * modifica ni lo elimina su autor (solo el admin), así que "Modificar" y "Eliminar" van solo en los sin publicar.
 */
function ExerciseItem({ exercise, linkRef, onDeleted }: ExerciseItemProps) {
  const { routines } = useServices()
  const statusId = useId()
  const details = [exercise.muscleGroups.join(', '), exercise.equipment ?? ''].filter((part) => part !== '')
  return (
    <li className="card exercise-card">
      <div className="card__header">
        <h2 className="card__title">
          <Link
            ref={linkRef}
            to={`/ejercicio/${encodeURIComponent(exercise.id)}`}
            className="exercise-card__link"
            aria-describedby={statusId}
          >
            {exercise.name}
          </Link>
        </h2>
        <span id={statusId} className={exercise.published ? 'badge' : 'badge badge--muted'}>
          {exercise.published ? 'Publicado' : 'Sin publicar'}
        </span>
      </div>
      {details.length > 0 && <p className="card__prescription">{details.join(' · ')}</p>}
      {!exercise.published && (
        <div className="exercise-card__actions">
          <Link to={`/ejercicios/${encodeURIComponent(exercise.id)}/editar`} className="btn btn--link exercise-card__action">
            Modificar{' '}<span className="visually-hidden">{exercise.name}</span>
          </Link>
          <ConfirmAction
            label={
              <>
                Eliminar{' '}<span className="visually-hidden">{exercise.name}</span>
              </>
            }
            question={
              <>
                ¿Eliminar «{exercise.name}»? Deja de aparecer en el buscador y en Mis ejercicios. Tus rutinas y tu historial
                lo siguen mostrando.
              </>
            }
            confirmLabel="Sí, eliminar"
            pendingLabel="Eliminando…"
            danger
            onConfirm={() => routines.deleteExercise(exercise.id)}
            onDone={onDeleted}
            errorMessage={deleteErrorMessage}
            className="exercise-card__confirm"
            triggerClassName="btn btn--danger exercise-card__action"
          />
        </div>
      )}
    </li>
  )
}
