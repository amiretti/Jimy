import { useCallback, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { exerciseDraftFrom, type ExerciseDraft } from '@domain/catalog/exercise'
import { ExerciseNotEditableError } from '@application/use-cases/routine-use-cases'
import { useServices } from '../hooks/services'
import { useAsync } from '../hooks/use-async'
import { ExerciseFields } from '../components/ExerciseFields'
import { Loading, Skeleton } from '../components/Skeleton'
import { EXERCISES_NOTICE } from './ExercisesPage'

const EXERCISES = '/ejercicios'
const PUBLISHED = 'Este ejercicio ya está publicado: solo lo puede modificar el admin.'
// Al guardar no se sabe por qué no hubo fila: pudo publicarse o eliminarse mientras se editaba.
const NO_LONGER_EDITABLE = 'Este ejercicio ya no se puede modificar: lo publicaron o lo eliminaron mientras lo editabas.'

/**
 * Modificar un ejercicio propio sin publicar: nombre, grupos musculares, equipamiento y tipo de carga. El historial lo
 * lee por id, así que el cambio se ve en todos lados. Uno publicado ya no lo modifica su autor (solo el admin): se
 * explica en vez del formulario. Al guardar vuelve a Mis ejercicios, que lo anuncia.
 */
export function ExerciseEditPage() {
  const { exerciseId = '' } = useParams()
  const { routines } = useServices()
  const navigate = useNavigate()
  const state = useAsync(useCallback(() => routines.getMyExercise(exerciseId), [routines, exerciseId]))

  const save = async (draft: ExerciseDraft) => {
    await routines.updateExercise(exerciseId, draft)
    navigate(EXERCISES, { state: { [EXERCISES_NOTICE]: 'Ejercicio modificado.' } })
  }

  if (state.status === 'loading') {
    return (
      <main className="page">
        <Loading label="Cargando ejercicio…">
          <Skeleton width="60%" height="2rem" />
          <Skeleton height="var(--touch-min)" />
          <Skeleton height="var(--touch-min)" />
          <Skeleton height="var(--touch-min)" />
        </Loading>
      </main>
    )
  }

  const page = (content: ReactNode) => (
    <main className="page">
      <Link to={EXERCISES} className="back-link">
        Volver a mis ejercicios
      </Link>
      <h1>Modificar ejercicio</h1>
      {content}
    </main>
  )

  if (state.status === 'error') {
    return page(
      <p role="alert" className="error">
        No se pudo cargar el ejercicio.
      </p>,
    )
  }
  if (!state.value) return page(<p className="status">No encontramos ese ejercicio.</p>)
  if (state.value.published) return page(<p className="status">{PUBLISHED}</p>)

  return page(
    <div className="form">
      <ExerciseFields
        initial={exerciseDraftFrom(state.value)}
        submitLabel="Guardar cambios"
        pendingLabel="Guardando…"
        onSubmit={save}
        failureMessage={(err) =>
          err instanceof ExerciseNotEditableError ? NO_LONGER_EDITABLE : 'No se pudieron guardar los cambios. Probá de nuevo.'
        }
        onCancel={() => navigate(EXERCISES)}
      />
    </div>,
  )
}
