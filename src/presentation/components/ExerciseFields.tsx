import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { LoadType } from '@domain/routine/routine'
import { EXERCISE_NAME_MAX_LENGTH, type ExerciseDraft, type ExerciseDraftErrors } from '@domain/catalog/exercise'
import { InvalidExerciseDraftError } from '@application/use-cases/routine-use-cases'
import { BusyButton } from './BusyButton'
import { LOAD_TYPE_LABELS } from './format'

const NAME_ERRORS = {
  required: 'Poné un nombre.',
  'too-long': `Usá hasta ${EXERCISE_NAME_MAX_LENGTH} caracteres.`,
} satisfies Record<NonNullable<ExerciseDraftErrors['name']>, string>

interface ExerciseFieldsProps {
  /** Datos con los que arranca: en blanco para el alta, los del ejercicio para modificarlo. */
  readonly initial: ExerciseDraft
  /** Para lectores de pantalla, a continuación de "Nombre": "del ejercicio nuevo". */
  readonly nameContext?: string
  readonly submitLabel: string
  readonly pendingLabel: string
  /**
   * Dentro de otra pantalla (el alta en el lugar): enfoca el nombre al abrir, Escape cancela y el botón no es la acción
   * principal. En una página propia, el foco no salta y guardar es la acción principal.
   */
  readonly inline?: boolean
  /** Guarda lo cargado; si falla, los errores del nombre van junto al campo y el resto se avisa con `failureMessage`. */
  readonly onSubmit: (draft: ExerciseDraft) => Promise<void>
  /** Aviso de un error que no es de un campo. */
  readonly failureMessage: (error: unknown) => string
  readonly onCancel: () => void
}

/**
 * Campos de un ejercicio propio con sus botones, para crearlo o modificarlo. No es un `<form>` (puede ir dentro del de
 * la rutina, y no se pueden anidar): es un grupo de controles con botones de tipo button, y Enter en sus campos no
 * envía nada. Las reglas y la limpieza de los datos son del dominio.
 */
export function ExerciseFields({
  initial,
  nameContext,
  submitLabel,
  pendingLabel,
  inline = false,
  onSubmit,
  failureMessage,
  onCancel,
}: ExerciseFieldsProps) {
  const [name, setName] = useState(initial.name)
  const [muscleGroups, setMuscleGroups] = useState(initial.muscleGroups.join(', '))
  const [equipment, setEquipment] = useState(initial.equipment)
  const [loadType, setLoadType] = useState<LoadType>(initial.defaultLoadType)
  const [pending, setPending] = useState(false)
  const [nameError, setNameError] = useState<ExerciseDraftErrors['name']>()
  const [failure, setFailure] = useState('')
  // Intentos rechazados por el nombre: en cada uno (y al abrir, si va en el lugar) el foco va al nombre, ya con su error.
  const [nameAttempts, setNameAttempts] = useState(0)
  const nameRef = useRef<HTMLInputElement>(null)
  const id = useId()

  useEffect(() => {
    if (inline || nameAttempts > 0) nameRef.current?.focus()
  }, [inline, nameAttempts])

  const submit = async () => {
    setFailure('')
    setPending(true)
    try {
      await onSubmit({ name, muscleGroups: muscleGroups.split(','), equipment, defaultLoadType: loadType })
    } catch (err) {
      setPending(false)
      if (err instanceof InvalidExerciseDraftError && err.errors.name) {
        setNameError(err.errors.name)
        setNameAttempts((n) => n + 1)
      } else {
        setFailure(failureMessage(err))
      }
    }
  }

  // Va en cada control del grupo, como en la confirmación de eliminar una rutina.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Enter en un campo de texto enviaría el formulario de la rutina; se cancela siempre, como en el buscador.
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
    if (inline && e.key === 'Escape' && !pending) {
      e.preventDefault()
      onCancel()
    }
  }

  return (
    <>
      <div className="form__row">
        <label htmlFor={`${id}-name`}>
          Nombre{nameContext && ' '}
          {nameContext && <span className="visually-hidden">{nameContext}</span>}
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
      {failure && (
        <p role="alert" className="field-error">
          {failure}
        </p>
      )}
      <div className="new-exercise__actions">
        <BusyButton
          className={inline ? 'btn btn--secondary' : 'btn btn--primary'}
          pending={pending}
          pendingLabel={pendingLabel}
          onClick={submit}
          onKeyDown={onKeyDown}
        >
          {submitLabel}
        </BusyButton>
        <button type="button" className="btn btn--ghost" disabled={pending} onClick={onCancel} onKeyDown={onKeyDown}>
          Cancelar
        </button>
      </div>
    </>
  )
}
