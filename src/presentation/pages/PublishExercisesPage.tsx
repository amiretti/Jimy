import { useRef, useState } from 'react'
import type { Exercise } from '@domain/catalog/exercise'
import { ExerciseNotPublishableError } from '@application/use-cases/routine-use-cases'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { CardSkeleton, Loading } from '../components/Skeleton'
import { ConfirmAction } from '../components/ConfirmAction'

export const PUBLISH_EXERCISES = '/ejercicios/publicar'

const TITLE = 'Ejercicios para publicar'

/**
 * Ejercicios para publicar (solo el admin): los propios sin publicar de todos los usuarios. Publicar pide confirmación,
 * porque no se deshace desde la app: el ejercicio pasa al catálogo de todos y su autor ya no lo modifica ni lo elimina.
 * Mostrarla depende del rol que dice la sesión; quien decide si se puede publicar es la RLS de la base.
 */
export function PublishExercisesPage({ isAdmin }: { readonly isAdmin: boolean }) {
  if (!isAdmin) {
    return (
      <main className="page">
        <h1>{TITLE}</h1>
        <p className="status">Esta sección es solo para el admin.</p>
      </main>
    )
  }
  return <PendingExercises />
}

function PendingExercises() {
  const { routines } = useServices()
  const state = useAsync(routines.listExercisesToPublish)
  // Los que se publican acá salen sin volver a pedir la lista.
  const [publishedIds, setPublishedIds] = useState<readonly string[]>([])
  const [notice, setNotice] = useState('')
  const title = useRef<HTMLHeadingElement>(null)

  const list = state.status === 'ready' ? state.value.filter((exercise) => !publishedIds.includes(exercise.id)) : []

  // La tarjeta (y el foco que tenía) desaparece: el foco va al título y el aviso nombra el ejercicio.
  function onPublished(exercise: Exercise) {
    setPublishedIds((ids) => [...ids, exercise.id])
    setNotice(`«${exercise.name}» publicado.`)
    title.current?.focus()
  }

  return (
    <main className="page">
      <h1 ref={title} tabIndex={-1}>
        {TITLE}
      </h1>
      <p className="notice" aria-live="polite">
        {notice}
      </p>
      {state.status === 'loading' && (
        <Loading label="Cargando los ejercicios para publicar…">
          <div className="items">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        </Loading>
      )}
      {state.status === 'error' && (
        <p role="alert" className="error">
          No se pudieron cargar los ejercicios para publicar.
        </p>
      )}
      {state.status === 'ready' && list.length === 0 && <p className="status">No hay ejercicios para publicar.</p>}
      {list.length > 0 && (
        <ul className="items">
          {list.map((exercise) => (
            <PendingItem key={exercise.id} exercise={exercise} onPublished={() => onPublished(exercise)} />
          ))}
        </ul>
      )}
    </main>
  )
}

function publishErrorMessage(error: unknown): string {
  return error instanceof ExerciseNotPublishableError
    ? 'Este ejercicio ya no se puede publicar: ya lo publicaron o lo eliminaron.'
    : 'No se pudo publicar el ejercicio. Probá de nuevo.'
}

function PendingItem({ exercise, onPublished }: { readonly exercise: Exercise; readonly onPublished: () => void }) {
  const { routines } = useServices()
  const details = [exercise.muscleGroups.join(', '), exercise.equipment ?? ''].filter((part) => part !== '')
  return (
    <li className="card exercise-card">
      <div className="card__header">
        <h2 className="card__title">{exercise.name}</h2>
      </div>
      {details.length > 0 && <p className="card__prescription">{details.join(' · ')}</p>}
      <div className="exercise-card__actions">
        <ConfirmAction
          label={
            <>
              Publicar{' '}<span className="visually-hidden">{exercise.name}</span>
            </>
          }
          question={
            <>¿Publicar «{exercise.name}»? Lo van a ver todos y su autor ya no lo va a poder modificar ni eliminar.</>
          }
          confirmLabel="Sí, publicar"
          pendingLabel="Publicando…"
          onConfirm={() => routines.publishExercise(exercise.id)}
          onDone={onPublished}
          errorMessage={publishErrorMessage}
          className="exercise-card__confirm"
          triggerClassName="btn btn--secondary exercise-card__action"
        />
      </div>
    </li>
  )
}
