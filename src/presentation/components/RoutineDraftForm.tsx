import { useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  addDay,
  draftItemFromExercise,
  moveDay,
  moveItem,
  removeDay,
  hasErrors,
  isNote,
  validateRoutineDraft,
  type DraftDay,
  type DraftItem,
  type PrescriptionErrors,
  type RoutineDraft,
  type RoutineDraftErrors,
} from '@domain/routine/routine-draft'
import { validateRoutineEdit, type RoutineEdit } from '@domain/routine/routine-edit'
import { InvalidRoutineDraftError } from '@application/use-cases/routine-use-cases'
import { BusyButton } from './BusyButton'
import { DraftItemEditor, DraftNoteRow, MoveButtons } from './DraftItemEditor'
import { ExerciseSearch } from './ExerciseSearch'

/** Lo que carga el formulario: una rutina nueva o una existente que se modifica. */
export type RoutineFormValue = RoutineDraft | RoutineEdit

/** Solo una rutina que se modifica tiene estado; ese estado decide qué fechas se muestran. */
const isEdit = (value: RoutineFormValue): value is RoutineEdit => 'status' in value
const validate = (value: RoutineFormValue) => (isEdit(value) ? validateRoutineEdit(value) : validateRoutineDraft(value))

type FieldError = Exclude<keyof RoutineDraftErrors, 'dayLabels' | 'items' | 'noteTexts'>
type DayLabelError = NonNullable<RoutineDraftErrors['dayLabels']>[number]

// La fecha de fin solo existe al modificar una rutina finalizada: una rutina nueva nunca la tiene.
const ERROR_MESSAGES = {
  name: { required: 'Poné un nombre a la rutina.' },
  days: { 'needs-exercise': 'Agregá al menos un ejercicio en algún día.' },
  startedOn: { required: 'Elegí la fecha de inicio.' },
  endedOn: { required: 'Poné la fecha de fin.', 'before-start': 'La fecha de fin no puede ser anterior a la de inicio.' },
} as const satisfies { readonly [K in FieldError]-?: Record<NonNullable<RoutineDraftErrors[K]>, string> }

const DAY_LABEL_MESSAGES = {
  required: 'Poné la letra del día.',
  duplicate: 'Esa letra ya la usa otro día.',
} as const satisfies Record<DayLabelError, string>

const SAVE_FAILED = 'No se pudo guardar. Probá de nuevo.'

const NO_ERRORS: RoutineDraftErrors = {}

/** Nombre de un día: su letra o, si todavía no tiene, su posición. */
const dayName = (day: DraftDay, index: number) => day.label.trim() || `${index + 1}`

/** Las claves de una lista siguen a sus elementos al lugar donde los dejó el dominio al reordenarlos. */
const followKeys = <T, K>(before: readonly T[], after: readonly T[], keys: readonly K[]): K[] =>
  after.map((element) => keys[before.indexOf(element)]!)

interface RoutineDraftFormProps<T extends RoutineFormValue> {
  readonly initial: T
  /** Guarda la rutina; si las reglas no se cumplen, rechaza con `InvalidRoutineDraftError`. */
  readonly onSave: (draft: T) => Promise<void>
  /** Texto del botón de guardar. */
  readonly submitLabel?: string
}

/**
 * Formulario de una rutina: datos y días. Una nueva elige si queda activa y desde cuándo; una que se modifica muestra
 * las fechas de su estado y sus notas del profe. Los errores van junto a su campo.
 */
export function RoutineDraftForm<T extends RoutineFormValue>({ initial, onSave, submitLabel = 'Guardar rutina' }: RoutineDraftFormProps<T>) {
  const [draft, setDraft] = useState(initial)
  const [saving, setSaving] = useState(false)
  // Hasta el primer intento de guardar no se muestran errores; desde ahí se recalculan con cada cambio,
  // así un error se va apenas se corrige y ninguno queda viejo después de quitar, cambiar o mover algo.
  const [saveAttempts, setSaveAttempts] = useState(0)
  const errors = useMemo(() => (saveAttempts > 0 ? validate(draft) : NO_ERRORS), [saveAttempts, draft])
  const [formError, setFormError] = useState<string | null>(null)
  const id = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  const daysRef = useRef<HTMLFieldSetElement>(null)
  const startedOnRef = useRef<HTMLInputElement>(null)
  const endedOnRef = useRef<HTMLInputElement>(null)
  const dayLabelRefs = useRef<(HTMLInputElement | null)[]>([])
  // Los días no tienen id hasta guardarse: cada uno lleva una clave propia para que, al quitar uno,
  // lo que se está escribiendo en los demás (búsqueda, editores abiertos) no pase a otro día.
  const nextDayKey = useRef(initial.days.length)
  const [dayKeys, setDayKeys] = useState(() => initial.days.map((_, i) => i))
  // Lo que se anuncia a lectores de pantalla al mover un día o un ejercicio.
  const [announcement, setAnnouncement] = useState('')
  // Después de cada intento fallido, el foco va al primer campo con error (ya con su mensaje en pantalla).
  // Solo al guardar: mientras se edita, los errores cambian pero el foco se queda donde está.
  // En el mismo commit que muestra los errores, así el foco no llega tarde a algo que ya cambió.
  useLayoutEffect(() => {
    if (saveAttempts === 0) return
    const firstDay = errors.dayLabels && Math.min(...Object.keys(errors.dayLabels).map(Number))
    // Los ejercicios con error ya se abrieron: el primer campo inválido de la prescripción está en pantalla.
    const firstItemField = (errors.items || errors.noteTexts) && daysRef.current?.querySelector<HTMLElement>('.draft-items [aria-invalid="true"]')
    const first = errors.name
      ? nameRef.current
      : firstDay !== undefined
        ? dayLabelRefs.current[firstDay]
        : firstItemField
          ? firstItemField
          : errors.days
            ? daysRef.current
            : errors.startedOn
              ? startedOnRef.current
              : errors.endedOn
                ? endedOnRef.current
                : null
    first?.focus()
    // Solo depende del intento: los errores se leen del render de ese intento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saveAttempts])

  // El tipo de lo que se carga (nueva o modificada) no cambia: los cambios solo tocan sus propios campos.
  const update = (changes: Partial<RoutineFormValue>) => setDraft((current) => ({ ...current, ...changes }) as T)
  const value: RoutineFormValue = draft
  const updateDay = (index: number, day: DraftDay) => update({ days: draft.days.map((d, i) => (i === index ? day : d)) })
  const moveDayAt = (index: number, delta: -1 | 1) => {
    const moved = moveDay(draft.days, index, delta)
    update({ days: moved })
    setDayKeys((keys) => followKeys(draft.days, moved, keys))
    setAnnouncement(`Día ${dayName(draft.days[index]!, index)} movido a la posición ${index + delta + 1}`)
  }

  /** Props de accesibilidad de un campo: inválido y descrito por su mensaje. */
  const invalid = (field: FieldError) =>
    errors[field] ? { 'aria-invalid': true, 'aria-describedby': `${id}-${field}-error` } : {}
  const fieldError = (field: FieldError) => {
    const error = errors[field]
    return (
      error && (
        <p id={`${id}-${field}-error`} className="field-error">
          {(ERROR_MESSAGES[field] as Readonly<Record<string, string>>)[error]}
        </p>
      )
    )
  }
  const dateField = (field: 'startedOn' | 'endedOn', label: string, date: string) => (
    <div className="form__row">
      <label htmlFor={`${id}-${field}`}>{label}</label>
      <input
        ref={field === 'startedOn' ? startedOnRef : endedOnRef}
        id={`${id}-${field}`}
        type="date"
        value={date}
        onChange={(e) => update(field === 'startedOn' ? { startedOn: e.target.value } : { endedOn: e.target.value })}
        {...invalid(field)}
      />
      {fieldError(field)}
    </div>
  )

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setFormError(null)
    try {
      await onSave(draft)
    } catch (err) {
      // Las reglas son las del dominio: los errores se muestran recalculándolas sobre el borrador.
      // Si el rechazo no se reproduce acá (una regla que el formulario no conoce), se avisa igual.
      if (err instanceof InvalidRoutineDraftError && hasErrors(validate(draft))) setSaveAttempts((n) => n + 1)
      else setFormError(SAVE_FAILED)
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
              isLast={index === draft.days.length - 1}
              labelError={errors.dayLabels?.[index]}
              itemErrors={errors.items?.[index]}
              noteErrors={errors.noteTexts?.[index]}
              canAddNotes={isEdit(value)}
              saveAttempts={saveAttempts}
              labelRef={(input) => {
                dayLabelRefs.current[index] = input
              }}
              onChange={(changed) => updateDay(index, changed)}
              onMove={(delta) => moveDayAt(index, delta)}
              onAnnounce={setAnnouncement}
              onRemove={() => {
                update({ days: removeDay(draft.days, index) })
                setDayKeys((keys) => keys.filter((_, i) => i !== index))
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
        <p className="visually-hidden" aria-live="polite">
          {announcement}
        </p>
      </fieldset>

      {isEdit(value) ? (
        // Al modificar, el estado no cambia: una planificada no tiene fechas, una activa solo inicio y una finalizada las dos.
        value.status === 'planned' ? (
          <p className="form__hint">Está planificada: la fecha de inicio se pone al activarla.</p>
        ) : (
          <>
            {dateField('startedOn', 'Fecha de inicio', value.startedOn)}
            {value.status === 'ended' && dateField('endedOn', 'Fecha de fin', value.endedOn)}
          </>
        )
      ) : (
        <div className="form__row">
          <label className="check">
            <input type="checkbox" checked={value.active} onChange={(e) => update({ active: e.target.checked })} />
            Queda como la rutina activa
          </label>
          {value.active ? (
            dateField('startedOn', 'Fecha de inicio', value.startedOn)
          ) : (
            <p className="form__hint">Queda como planificada.</p>
          )}
        </div>
      )}

      <BusyButton type="submit" className="btn btn--primary btn--block" pending={saving} pendingLabel="Guardando…">
        {submitLabel}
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
  /** Si es el último día: no se puede bajar. */
  readonly isLast: boolean
  readonly labelError?: DayLabelError
  /** Errores de la prescripción de sus ejercicios, por posición. */
  readonly itemErrors?: Readonly<Record<number, PrescriptionErrors>>
  /** Notas sin texto, por posición. */
  readonly noteErrors?: Readonly<Record<number, 'required'>>
  /** Si se le pueden agregar notas del profe: solo al modificar una rutina. */
  readonly canAddNotes: boolean
  /** Intentos de guardar: en cada uno se abren los ejercicios con errores. */
  readonly saveAttempts: number
  readonly labelRef: (input: HTMLInputElement | null) => void
  readonly onChange: (day: DraftDay) => void
  /** Sube (-1) o baja (1) el día. */
  readonly onMove: (delta: -1 | 1) => void
  /** Avisa a lectores de pantalla que se movió uno de sus ejercicios. */
  readonly onAnnounce: (message: string) => void
  readonly onRemove: () => void
}

/**
 * Un día del borrador: su nombre, moverlo, quitarlo, sus ejercicios con su prescripción (que también se mueven
 * y se quitan) y el buscador para agregar más.
 */
function DraftDayFields({
  day,
  position,
  isLast,
  labelError,
  itemErrors,
  noteErrors,
  canAddNotes,
  saveAttempts,
  labelRef,
  onChange,
  onMove,
  onAnnounce,
  onRemove,
}: DraftDayFieldsProps) {
  const inputId = useId()
  const errorId = `${inputId}-error`
  const name = dayName(day, position - 1)
  // Como los días, cada ejercicio lleva una clave propia (los nuevos no tienen id): así, al moverlo o al quitar
  // otro, su editor sigue siendo el mismo, abierto o cerrado y con lo que se está escribiendo.
  const nextItemKey = useRef(day.items.length)
  const [itemKeys, setItemKeys] = useState(() => day.items.map((_, i) => i))
  // La nota recién agregada recibe el foco, para escribirla.
  const [newNoteKey, setNewNoteKey] = useState<number | null>(null)
  const addItem = (item: DraftItem) => {
    const key = nextItemKey.current++
    setItemKeys((keys) => [...keys, key])
    onChange({ ...day, items: [...day.items, item] })
    return key
  }
  const removeItem = (index: number) => {
    setItemKeys((keys) => keys.filter((_, i) => i !== index))
    onChange({ ...day, items: day.items.filter((_, i) => i !== index) })
  }
  const moveItemAt = (index: number, delta: -1 | 1) => {
    const moved = moveItem(day, index, delta)
    setItemKeys((keys) => followKeys(day.items, moved.items, keys))
    onChange(moved)
    onAnnounce(`${day.items[index]!.name} movido a la posición ${index + delta + 1} del día ${name}`)
  }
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
        <MoveButtons subject={`el día ${name}`} canMoveUp={position > 1} canMoveDown={!isLast} onMove={onMove}>
          <button type="button" className="btn btn--ghost draft-day__remove" aria-label={`Quitar el día ${name}`} onClick={onRemove}>
            Quitar
          </button>
        </MoveButtons>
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
          {day.items.map((item, i) => {
            const row = {
              item,
              dayName: name,
              canMoveUp: i > 0,
              canMoveDown: i < day.items.length - 1,
              onChange: (changed: DraftItem) => onChange({ ...day, items: day.items.map((it, j) => (j === i ? changed : it)) }),
              onMove: (delta: -1 | 1) => moveItemAt(i, delta),
              onRemove: () => removeItem(i),
            }
            // Una nota es solo texto: nunca tiene prescripción.
            return isNote(item) ? (
              <DraftNoteRow key={itemKeys[i]} {...row} error={noteErrors?.[i]} focusOnMount={itemKeys[i] === newNoteKey} />
            ) : (
              <DraftItemEditor key={itemKeys[i]} {...row} errors={itemErrors?.[i]} saveAttempts={saveAttempts} />
            )
          })}
        </ol>
      )}
      <ExerciseSearch
        dayName={name}
        onAdd={(exercise) => addItem(draftItemFromExercise(exercise))}
      />
      {canAddNotes && (
        <button
          type="button"
          className="btn btn--ghost draft-day__add-note"
          onClick={() => setNewNoteKey(addItem({ kind: 'note', name: '', load: { type: 'none' } }))}
        >
          Agregar nota <span className="visually-hidden">al día {name}</span>
        </button>
      )}
    </li>
  )
}
