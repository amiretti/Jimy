import { useEffect, useId, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { Link } from 'react-router-dom'
import { sortExercisesByName, type Exercise, type OwnExercise } from '@domain/catalog/exercise'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { CardSkeleton, Loading } from '../components/Skeleton'
import { NewExerciseForm } from '../components/NewExerciseForm'

/**
 * Mis ejercicios: los que creó el usuario, por nombre, con su estado en texto ("Sin publicar" o "Publicado").
 * Cada tarjeta abre el detalle del ejercicio. "Nuevo ejercicio" abre el alta en el lugar; sin ejercicios es la acción
 * principal y queda junto al aviso.
 */
export function ExercisesPage() {
  const { routines } = useServices()
  const state = useAsync(routines.listMyExercises)
  // Los creados acá entran a la lista sin volver a pedirla.
  const [created, setCreated] = useState<readonly OwnExercise[]>([])
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState('')
  const [lastCreatedId, setLastCreatedId] = useState<string>()
  const newButton = useRef<HTMLButtonElement>(null)
  const createdLink = useRef<HTMLAnchorElement>(null)
  const returnFocus = useRef(false)

  const list = state.status === 'ready' ? sortExercisesByName([...state.value, ...created]) : []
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
        <h1>Mis ejercicios</h1>
        {state.status === 'ready' && !empty && !creating && openButton('btn btn--secondary')}
      </div>
      <p className="notice" aria-live="polite">
        {notice}
      </p>
      {creating && <NewExerciseForm initialName="" submitLabel="Crear ejercicio" onCreated={onCreated} onCancel={onCancel} />}
      {state.status === 'loading' && (
        <Loading label="Cargando tus ejercicios…">
          <div className="items">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </Loading>
      )}
      {state.status === 'error' && (
        <p role="alert" className="error">
          No se pudieron cargar tus ejercicios.
        </p>
      )}
      {empty && (
        <div className="empty">
          <p className="status">Todavía no creaste ejercicios.</p>
          {!creating && openButton('btn btn--primary')}
        </div>
      )}
      {list.length > 0 && (
        <ul className="items">
          {list.map((exercise) => (
            <ExerciseItem key={exercise.id} exercise={exercise} linkRef={exercise.id === lastCreatedId ? createdLink : undefined} />
          ))}
        </ul>
      )}
    </main>
  )
}

interface ExerciseItemProps {
  readonly exercise: OwnExercise
  readonly linkRef?: Ref<HTMLAnchorElement>
}

/** Tarjeta entera como link al detalle; el estado describe el link, así se oye al recorrerlos. */
function ExerciseItem({ exercise, linkRef }: ExerciseItemProps) {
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
    </li>
  )
}
