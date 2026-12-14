import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { formatPrescription } from '@domain/routine/routine'
import { addDay, removeDay, type DraftDay, type DraftItem, type RoutineDraft, type RoutineDraftErrors } from '@domain/routine/routine-draft'
import { InvalidRoutineDraftError } from '@application/use-cases/routine-use-cases'
import { BusyButton } from './BusyButton'

const ERROR_MESSAGES = {
  name: 'Poné un nombre a la rutina.',
  days: 'Agregá al menos un ejercicio en algún día.',
  startedOn: 'Elegí la fecha de inicio.',
} as const satisfies Record<keyof RoutineDraftErrors, string>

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

  // Después de cada intento fallido, el foco va al primer campo con error (ya con su mensaje en pantalla).
  useEffect(() => {
    const first = errors.name ? nameRef : errors.days ? daysRef : errors.startedOn ? startedOnRef : null
    first?.current?.focus()
  }, [errors])

  const update = (changes: Partial<RoutineDraft>) => setDraft((current) => ({ ...current, ...changes }))
  const updateDay = (index: number, day: DraftDay) => update({ days: draft.days.map((d, i) => (i === index ? day : d)) })

  /** Props de accesibilidad de un campo: inválido y descrito por su mensaje. */
  const invalid = (field: keyof RoutineDraftErrors) =>
    errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${id}-${field}-error` } : {}
  const fieldError = (field: keyof RoutineDraftErrors) =>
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
      if (err instanceof InvalidRoutineDraftError) setErrors(err.errors)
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
              // Los días no tienen id hasta guardarse: la posición los identifica.
              key={index}
              day={day}
              position={index + 1}
              onChange={(changed) => updateDay(index, changed)}
              onRemove={() => update({ days: removeDay(draft.days, index) })}
            />
          ))}
        </ol>
        <button type="button" className="btn btn--secondary draft-days__add" onClick={() => update({ days: addDay(draft.days) })}>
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
  readonly onChange: (day: DraftDay) => void
  readonly onRemove: () => void
}

/** Un día del borrador: su nombre, quitarlo y sus ejercicios. */
function DraftDayFields({ day, position, onChange, onRemove }: DraftDayFieldsProps) {
  const inputId = useId()
  const name = day.label.trim() || `${position}`
  return (
    <li className="draft-day">
      <div className="draft-day__header">
        <label htmlFor={inputId} className="draft-day__label">
          Día {position}
        </label>
        <input id={inputId} value={day.label} onChange={(e) => onChange({ ...day, label: e.target.value })} />
        <button type="button" className="btn btn--ghost draft-day__remove" aria-label={`Quitar el día ${name}`} onClick={onRemove}>
          Quitar
        </button>
      </div>
      {day.items.length === 0 ? (
        <p className="form__hint">Todavía no tiene ejercicios.</p>
      ) : (
        <ol className="day__items" aria-label={`Ejercicios del día ${name}`}>
          {day.items.map((item, i) => (
            <li key={`${item.exerciseId}-${i}`}>
              <span className="day__item-name">{item.name}</span>
              <span className="card__prescription">{prescription(item)}</span>
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}

/** La prescripción de un ejercicio del borrador, con el mismo formato que en el detalle de la rutina. */
const prescription = (item: DraftItem) =>
  formatPrescription({ ...item, id: item.exerciseId, position: 0, kind: 'exercise', perSide: false })
