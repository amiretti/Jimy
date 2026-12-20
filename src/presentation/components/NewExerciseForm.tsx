import { useId } from 'react'
import { newExerciseDraft, type Exercise } from '@domain/catalog/exercise'
import { useServices } from '../hooks/services'
import { ExerciseFields } from './ExerciseFields'

interface NewExerciseFormProps {
  /** Nombre con el que arranca, como el texto buscado. */
  readonly initialName: string
  /** Para lectores de pantalla, a continuación de "Nuevo ejercicio": "para el día A". */
  readonly context?: string
  /** Texto del botón que crea; por defecto, "Crear y agregar" (el ejercicio entra en el día de la rutina). */
  readonly submitLabel?: string
  readonly onCreated: (exercise: Exercise) => void
  readonly onCancel: () => void
}

/**
 * Alta de un ejercicio propio en el lugar, sin salir de lo que se está cargando. Puede ir dentro del formulario de la
 * rutina, así que no es un `<form>` (no se pueden anidar): es un grupo con sus propios botones, y Enter en sus campos no
 * guarda la rutina. Escape o "Cancelar" lo cierran. Las reglas y la limpieza de los datos son del dominio.
 */
export function NewExerciseForm({ initialName, context, submitLabel = 'Crear y agregar', onCreated, onCancel }: NewExerciseFormProps) {
  const { routines } = useServices()
  const id = useId()

  return (
    <div role="group" aria-labelledby={`${id}-title`} className="new-exercise">
      <p id={`${id}-title`} className="new-exercise__title">
        Nuevo ejercicio{context && ' '}
        {context && <span className="visually-hidden">{context}</span>}
      </p>
      <ExerciseFields
        initial={newExerciseDraft(initialName)}
        nameContext="del ejercicio nuevo"
        submitLabel={submitLabel}
        pendingLabel="Creando…"
        inline
        onSubmit={async (draft) => onCreated(await routines.createExercise(draft))}
        failureMessage={() => 'No se pudo crear el ejercicio. Probá de nuevo.'}
        onCancel={onCancel}
      />
    </div>
  )
}
