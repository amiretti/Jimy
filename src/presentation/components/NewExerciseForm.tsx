import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { LoadType } from '@domain/routine/routine'
import { EXERCISE_NAME_MAX_LENGTH, type Exercise, type ExerciseDraftErrors } from '@domain/catalog/exercise'
import { InvalidExerciseDraftError } from '@application/use-cases/routine-use-cases'
import { useServices } from '../hooks/services'
import { BusyButton } from './BusyButton'
import { LOAD_TYPE_LABELS } from './format'

const NAME_ERRORS = {
  required: 'Poné un nombre.',
  'too-long': `Usá hasta ${EXERCISE_NAME_MAX_LENGTH} caracteres.`,
} satisfies Record<NonNullable<ExerciseDraftErrors['name']>, string>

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
  const [name, setName] = useState(initialName)
  const [muscleGroups, setMuscleGroups] = useState('')
  const [equipment, setEquipment] = useState('')
  const [loadType, setLoadType] = useState<LoadType>('kg')
  const [pending, setPending] = useState(false)
  const [nameError, setNameError] = useState<ExerciseDraftErrors['name']>()
  const [failed, setFailed] = useState(false)
  // Intentos rechazados por el nombre: en cada uno (y al abrir) el foco va al nombre, ya con su error a la vista.
  const [nameAttempts, setNameAttempts] = useState(0)
  const nameRef = useRef<HTMLInputElement>(null)
  const id = useId()

  useEffect(() => nameRef.current?.focus(), [nameAttempts])

  const create = async () => {
    setFailed(false)
    setPending(true)
    try {
      const exercise = await routines.createExercise({
        name,
        muscleGroups: muscleGroups.split(','),
        equipment,
        defaultLoadType: loadType,
      })
      onCreated(exercise)
    } catch (err) {
      setPending(false)
      if (err instanceof InvalidExerciseDraftError && err.errors.name) {
        setNameError(err.errors.name)
        setNameAttempts((n) => n + 1)
      } else {
        setFailed(true)
      }
    }
  }

  // Va en cada control del grupo, como en la confirmación de eliminar una rutina.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Enter en un campo de texto enviaría el formulario de la rutina; se cancela siempre, como en el buscador.
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
    if (e.key === 'Escape' && !pending) {
      e.preventDefault()
      onCancel()
    }
  }

  return (
    <div role="group" aria-labelledby={`${id}-title`} className="new-exercise">
      <p id={`${id}-title`} className="new-exercise__title">
        Nuevo ejercicio{context && ' '}
        {context && <span className="visually-hidden">{context}</span>}
      </p>
      <div className="form__row">
        <label htmlFor={`${id}-name`}>
          Nombre <span className="visually-hidden">del ejercicio nuevo</span>
        </label>
        <input
          ref={nameRef}
          id={`${id}-name`}
          value={name}
          required
          autoComplete="off"
          onKeyDown={onKeyDown}
          onChange={(e) => {
            setName(e.target.value)
            setNameError(undefined)
          }}
          {...(nameError && { 'aria-invalid': true, 'aria-describedby': `${id}-name-error` })}
        />
        {nameError && (
          <p id={`${id}-name-error`} className="field-error">
            {NAME_ERRORS[nameError]}
          </p>
        )}
      </div>
      <div className="form__row">
        <label htmlFor={`${id}-groups`}>
          Grupos musculares <span className="form__optional">(opcional)</span>
        </label>
        <input
          id={`${id}-groups`}
          value={muscleGroups}
          autoComplete="off"
          aria-describedby={`${id}-groups-hint`}
          onKeyDown={onKeyDown}
          onChange={(e) => setMuscleGroups(e.target.value)}
        />
        <p id={`${id}-groups-hint`} className="form__hint">
          Separalos con comas: pecho, tríceps.
        </p>
      </div>
      <div className="form__row">
        <label htmlFor={`${id}-equipment`}>
          Equipamiento <span className="form__optional">(opcional)</span>
        </label>
        <input
          id={`${id}-equipment`}
          value={equipment}
          autoComplete="off"
          onKeyDown={onKeyDown}
          onChange={(e) => setEquipment(e.target.value)}
        />
      </div>
      <div className="form__row">
        <label htmlFor={`${id}-load`}>Tipo de carga</label>
        <select id={`${id}-load`} value={loadType} onKeyDown={onKeyDown} onChange={(e) => setLoadType(e.target.value as LoadType)}>
          {Object.entries(LOAD_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      {failed && (
        <p role="alert" className="field-error">
          No se pudo crear el ejercicio. Probá de nuevo.
        </p>
      )}
      <div className="new-exercise__actions">
        <BusyButton className="btn btn--secondary" pending={pending} pendingLabel="Creando…" onClick={create} onKeyDown={onKeyDown}>
          {submitLabel}
        </BusyButton>
        <button type="button" className="btn btn--ghost" disabled={pending} onClick={onCancel} onKeyDown={onKeyDown}>
          Cancelar
        </button>
      </div>
    </div>
  )
}
