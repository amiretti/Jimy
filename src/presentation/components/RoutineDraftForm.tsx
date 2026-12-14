import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  addDay,
  draftItemFromExercise,
  removeDay,
  type DraftDay,
  type RoutineDraft,
  type RoutineDraftErrors,
} from '@domain/routine/routine-draft'
import { InvalidRoutineDraftError } from '@application/use-cases/routine-use-cases'
import { BusyButton } from './BusyButton'
import { DraftItemEditor } from './DraftItemEditor'
import { ExerciseSearch } from './ExerciseSearch'

type FieldError = Exclude<keyof RoutineDraftErrors, 'dayLabels'>
type DayLabelError = NonNullable<RoutineDraftErrors['dayLabels']>[number]

const ERROR_MESSAGES = {
  name: 'Poné un nombre a la rutina.',
  days: 'Agregá al menos un ejercicio en algún día.',
  startedOn: 'Elegí la fecha de inicio.',
} as const satisfies Record<FieldError, string>

const DAY_LABEL_MESSAGES = {
  required: 'Poné la letra del día.',
  duplicate: 'Esa letra ya la usa otro día.',
} as const satisfies Record<DayLabelError, string>

const SAVE_FAILED = 'No se pudo guardar. Probá de nuevo.'

interface RoutineDraftFormProps {
  readonly initial: RoutineDraft
  /** Guarda la rutina; si las reglas no se cumplen, rechaza con `InvalidRoutineDraftError`. */
  readonly onSave: (draft: RoutineDraft) => Promise<void>
}

/** Formulario de una rutina nueva: datos, días, si queda activa y desde cuándo. Los errores van junto a su campo. */
export function RoutineDraftForm({ initial, onSave }: RoutineDraftFormProps) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState<RoutineDraftErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const id = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  const daysRef = useRef<HTMLFieldSetElement>(null)
  const startedOnRef = useRef<HTMLInputElement>(null)
  const dayLabelRefs = useRef<(HTMLInputElement | null)[]>([])
  // Los días no tienen id hasta guardarse: cada uno lleva una clave propia para que, al quitar uno,
  // lo que se está escribiendo en los demás (búsqueda, editores abiertos) no pase a otro día.
  const nextDayKey = useRef(initial.days.length)
  const [dayKeys, setDayKeys] = useState(() => initial.days.map((_, i) => i))
  // El foco se mueve solo después de un intento de guardar, no cuando cambian los errores por otra causa.
  const focusFirstError = useRef(false)

  // Después de cada intento fallido, el foco va al primer campo con error (ya con su mensaje en pantalla).
  useEffect(() => {
    if (!focusFirstError.current) return
    focusFirstError.current = false
    const firstDay = errors.dayLabels && Math.min(...Object.keys(errors.dayLabels).map(Number))
    const first = errors.name
      ? nameRef.current
      : firstDay !== undefined
        ? dayLabelRefs.current[firstDay]
        : errors.days
          ? daysRef.current
          : errors.startedOn
            ? startedOnRef.current
            : null
    first?.focus()
  }, [errors])

  const update = (changes: Partial<RoutineDraft>) => setDraft((current) => ({ ...current, ...changes }))
  const updateDay = (index: number, day: DraftDay) => update({ days: draft.days.map((d, i) => (i === index ? day : d)) })

  /** Props de accesibilidad de un campo: inválido y descrito por su mensaje. */
  const invalid = (field: FieldError) =>
    errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${id}-${field}-error` } : {}
  const fieldError = (field: FieldError) =>
    errors[field] && (
      <p id={`${id}-${field}-error`} className="field-error">
        {ERROR_MESSAGES[field]}
      </p>
    )

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setFormError(null)
    try {
      await onSave(draft)
      setErrors({})
    } catch (err) {
      if (err instanceof InvalidRoutineDraftError) {
        focusFirstError.current = true
        setErrors(err.errors)
      }
      else {
        setErrors({})
        setFormError(SAVE_FAILED)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="form__row">
        <label htmlFor={`${id}-name`}>Nombre</label>
        <input
          ref={nameRef}
          id={`${id}-name`}
          value={draft.name}
          autoComplete="off"
          onChange={(e) => update({ name: e.target.value })}
          {...invalid('name')}
        />
        {fieldError('name')}
      </div>
      <div className="form__row">
        <label htmlFor={`${id}-trainer`}>Profe</label>
        <input id={`${id}-trainer`} value={draft.trainer} onChange={(e) => update({ trainer: e.target.value })} />
      </div>
      <div className="form__row">
        <label htmlFor={`${id}-goal`}>
          Objetivo <span className="form__optional">(opcional)</span>
        </label>
        <input id={`${id}-goal`} value={draft.goal} onChange={(e) => update({ goal: e.target.value })} />
      </div>
      <div className="form__row">
        <label htmlFor={`${id}-notes`}>
          Notas <span className="form__optional">(opcional)</span>
        </label>
        <textarea id={`${id}-notes`} rows={3} value={draft.notes} onChange={(e) => update({ notes: e.target.value })} />
      </div>

      {/* tabIndex -1: recibe el foco cuando falta un ejercicio, para leer la leyenda y el error */}
      <fieldset
        ref={daysRef}
        className="draft-days"
        tabIndex={-1}
        aria-describedby={errors.days ? `${id}-days-error` : undefined}
      >
        <legend>Días</legend>
        {fieldError('days')}
        <ol className="draft-days__list">
          {draft.days.map((day, index) => (
            <DraftDayFields
              key={dayKeys[index]}
              day={day}
              position={index + 1}
              labelError={errors.dayLabels?.[index]}
              labelRef={(input) => {
                dayLabelRefs.current[index] = input
              }}
              onChange={(changed) => updateDay(index, changed)}
              onRemove={() => {
                update({ days: removeDay(draft.days, index) })
                setDayKeys((keys) => keys.filter((_, i) => i !== index))
                // Los errores de letra van por posición: al quitar un día dejarían de corresponder.
                setErrors((current) => ({ ...current, dayLabels: undefined }))
              }}
            />
          ))}
        </ol>
        <button
          type="button"
          className="btn btn--secondary draft-days__add"
          onClick={() => {
            update({ days: addDay(draft.days) })
            setDayKeys((keys) => [...keys, nextDayKey.current++])
          }}
        >
          Agregar día
        </button>
      </fieldset>

      <div className="form__row">
        <label className="check">
          <input type="checkbox" checked={draft.active} onChange={(e) => update({ active: e.target.checked })} />
          Queda como la rutina activa
        </label>
        {draft.active ? (
          <div className="form__row">
            <label htmlFor={`${id}-startedOn`}>Fecha de inicio</label>
            <input
              ref={startedOnRef}
              id={`${id}-startedOn`}
              type="date"
              value={draft.startedOn}
              onChange={(e) => update({ startedOn: e.target.value })}
              {...invalid('startedOn')}
            />
            {fieldError('startedOn')}
          </div>
        ) : (
          <p className="form__hint">Queda como planificada.</p>
        )}
      </div>

      <BusyButton type="submit" className="btn btn--primary btn--block" pending={saving} pendingLabel="Guardando…">
        Guardar rutina
      </BusyButton>
      {formError && (
        <p role="alert" className="error">
          {formError}
        </p>
      )}
    </form>
  )
}

interface DraftDayFieldsProps {
  readonly day: DraftDay
  readonly position: number
  readonly labelError?: DayLabelError
  readonly labelRef: (input: HTMLInputElement | null) => void
  readonly onChange: (day: DraftDay) => void
  readonly onRemove: () => void
}

/** Un día del borrador: su nombre, quitarlo, sus ejercicios con su prescripción y el buscador para agregar más. */
function DraftDayFields({ day, position, labelError, labelRef, onChange, onRemove }: DraftDayFieldsProps) {
  const inputId = useId()
  const errorId = `${inputId}-error`
  const name = day.label.trim() || `${position}`
  return (
    <li className="draft-day">
      <div className="draft-day__header">
        <label htmlFor={inputId} className="draft-day__label">
          Día {position}
        </label>
        <input
          ref={labelRef}
          id={inputId}
          value={day.label}
          onChange={(e) => onChange({ ...day, label: e.target.value })}
          {...(labelError && { 'aria-invalid': true, 'aria-describedby': errorId })}
        />
        <button type="button" className="btn btn--ghost draft-day__remove" aria-label={`Quitar el día ${name}`} onClick={onRemove}>
          Quitar
        </button>
      </div>
      {labelError && (
        <p id={errorId} className="field-error">
          {DAY_LABEL_MESSAGES[labelError]}
        </p>
      )}
      {day.items.length === 0 ? (
        <p className="form__hint">Todavía no tiene ejercicios.</p>
      ) : (
        <ol className="draft-items" aria-label={`Ejercicios del día ${name}`}>
          {day.items.map((item, i) => (
            <DraftItemEditor
              // Los ejercicios no tienen id hasta guardarse; el editor igual muestra lo que trae si otro ocupa su lugar.
              key={`${item.exerciseId}-${i}`}
              item={item}
              dayName={name}
              onChange={(changed) => onChange({ ...day, items: day.items.map((it, j) => (j === i ? changed : it)) })}
              onRemove={() => onChange({ ...day, items: day.items.filter((_, j) => j !== i) })}
            />
          ))}
        </ol>
      )}
      <ExerciseSearch
        dayName={name}
        onAdd={(exercise) => onChange({ ...day, items: [...day.items, draftItemFromExercise(exercise)] })}
      />
    </li>
  )
}
