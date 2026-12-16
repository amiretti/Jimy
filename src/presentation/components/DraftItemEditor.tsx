import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { formatPrescription, type LoadType, type Range } from '@domain/routine/routine'
import type { DraftItem, PrescriptionError, PrescriptionErrors } from '@domain/routine/routine-draft'

const LOAD_TYPES = {
  kg: 'Kilos',
  band: 'Banda',
  bodyweight: 'Peso corporal',
  time: 'Tiempo',
  none: 'Sin carga',
} as const satisfies Record<LoadType, string>


const ERROR_MESSAGES = {
  negative: 'No puede ser negativo.',
  'not-integer': 'Tiene que ser un número entero.',
  inverted: 'El mínimo no puede ser mayor que el máximo.',
  incomplete: 'Completá las series y las reps de la aproximación.',
} as const satisfies Record<PrescriptionError, string>

type Measure = 'reps' | 'time'

interface DraftItemEditorProps {
  readonly item: DraftItem
  /** Nombre del día, para distinguir el botón de quitar. */
  readonly dayName: string
  /** Errores de su prescripción: se muestran desde el primer intento de guardar y se recalculan con cada cambio. */
  readonly errors?: PrescriptionErrors
  /** Intentos de guardar: en cada uno, si tiene errores, se abre para mostrarlos. */
  readonly saveAttempts: number
  /** Si hay otro ejercicio antes o después en el día: en el borde, ese botón se deshabilita. */
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  readonly onChange: (item: DraftItem) => void
  /** Sube (-1) o baja (1) el ejercicio dentro de su día. */
  readonly onMove: (delta: -1 | 1) => void
  readonly onRemove: () => void
}

/**
 * Un ejercicio del día con su prescripción: series, reps o tiempo, carga, aproximación y notas.
 * Se pliega para que un día con muchos ejercicios siga siendo corto; arranca abierto si todavía no tiene prescripción
 * y se abre si un intento de guardar le encuentra errores, para que se vean junto a su campo. También arranca abierto
 * si ya trae errores.
 */
export function DraftItemEditor({
  item,
  dayName,
  errors,
  saveAttempts,
  canMoveUp,
  canMoveDown,
  onChange,
  onMove,
  onRemove,
}: DraftItemEditorProps) {
  const [open, setOpen] = useState(() => Boolean(errors) || (!item.sets && !item.reps && !item.durationS))
  const [seenAttempts, setSeenAttempts] = useState(saveAttempts)
  if (saveAttempts !== seenAttempts) {
    setSeenAttempts(saveAttempts)
    if (errors) setOpen(true)
  }
  const fieldsId = useId()
  const summary = prescription(item)

  return (
    <li className="draft-item">
      <div className="draft-item__header">
        <button
          type="button"
          className="draft-item__toggle"
          aria-expanded={open}
          aria-controls={open ? fieldsId : undefined}
          onClick={() => setOpen(!open)}
        >
          <span className="day__item-name">{item.name}</span>
          <span className="card__prescription">{summary || 'Sin prescripción'}</span>
          <span className="draft-item__chevron" aria-hidden="true" />
        </button>
        <MoveButtons subject={`${item.name} del día ${dayName}`} canMoveUp={canMoveUp} canMoveDown={canMoveDown} onMove={onMove}>
          <button type="button" className="btn btn--ghost draft-item__remove" onClick={onRemove}>
            Quitar{' '}
            <span className="visually-hidden">{item.name} del día {dayName}</span>
          </button>
        </MoveButtons>
      </div>
      {open && <PrescriptionFields id={fieldsId} item={item} errors={errors ?? {}} onChange={onChange} />}
    </li>
  )
}

interface DraftNoteRowProps {
  readonly item: DraftItem
  /** Nombre del día, para distinguir sus campos y botones. */
  readonly dayName: string
  /** Sin texto: se muestra desde el primer intento de guardar y se recalcula con cada cambio. */
  readonly error?: 'required'
  /** Si recibe el foco al aparecer: la nota recién agregada, para escribirla. */
  readonly focusOnMount: boolean
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  readonly onChange: (item: DraftItem) => void
  /** Sube (-1) o baja (1) la nota dentro de su día. */
  readonly onMove: (delta: -1 | 1) => void
  readonly onRemove: () => void
}

/** Una nota del profe ("elongar"): su texto se edita, y se mueve y se quita como un ejercicio. No tiene prescripción. */
export function DraftNoteRow({ item, dayName, error, focusOnMount, canMoveUp, canMoveDown, onChange, onMove, onRemove }: DraftNoteRowProps) {
  const inputId = useId()
  const errorId = `${inputId}-error`
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (focusOnMount) inputRef.current?.focus()
  }, [focusOnMount])
  const subject = `la nota ${item.name.trim() || 'vacía'} del día ${dayName}`

  return (
    <li className="draft-item">
      <div className="draft-item__header draft-item__header--note">
        <div className="form__row draft-note">
          <label htmlFor={inputId}>
            Nota <span className="visually-hidden">del día {dayName}</span>
          </label>
          <input
            ref={inputRef}
            id={inputId}
            value={item.name}
            autoComplete="off"
            onChange={(e) => onChange({ ...item, name: e.target.value })}
            {...(error && invalidProps(errorId))}
          />
        </div>
        <MoveButtons subject={subject} canMoveUp={canMoveUp} canMoveDown={canMoveDown} onMove={onMove}>
          <button type="button" className="btn btn--ghost draft-item__remove" onClick={onRemove}>
            Quitar <span className="visually-hidden">{subject}</span>
          </button>
        </MoveButtons>
      </div>
      {error && (
        <p id={errorId} className="field-error">
          Escribí la nota o quitala.
        </p>
      )}
    </li>
  )
}

interface MoveButtonsProps {
  /** Lo que se mueve, para el nombre de cada botón: "Subir el día A", "Bajar Press banca del día A". */
  readonly subject: string
  readonly canMoveUp: boolean
  readonly canMoveDown: boolean
  readonly onMove: (delta: -1 | 1) => void
  /** Otras acciones de la fila, como quitar: van a continuación, en la misma fila. */
  readonly children?: ReactNode
}

/**
 * Botones para subir y bajar un día o un ejercicio del borrador, de 48 px. En el borde, el que no movería nada se
 * deshabilita. Después de mover, el foco sigue en el mismo botón o, si quedó en el borde, pasa al otro: nunca se pierde.
 * Necesita una clave estable en la lista para seguir siendo el mismo componente después de moverse.
 */
export function MoveButtons({ subject, canMoveUp, canMoveDown, onMove, children }: MoveButtonsProps) {
  const upRef = useRef<HTMLButtonElement>(null)
  const downRef = useRef<HTMLButtonElement>(null)
  // Dirección del último movimiento, hasta devolver el foco en el render que lo muestra.
  const moved = useRef<-1 | 1 | null>(null)
  useLayoutEffect(() => {
    if (moved.current === null) return
    const [same, other] = moved.current === -1 ? [upRef.current, downRef.current] : [downRef.current, upRef.current]
    moved.current = null
    ;(same && !same.disabled ? same : other)?.focus()
  })
  const move = (delta: -1 | 1) => {
    moved.current = delta
    onMove(delta)
  }

  return (
    <div className="draft-item__actions">
      <button
        ref={upRef}
        type="button"
        className="btn btn--ghost btn--icon"
        aria-label={`Subir ${subject}`}
        disabled={!canMoveUp}
        onClick={() => move(-1)}
      >
        ↑
      </button>
      <button
        ref={downRef}
        type="button"
        className="btn btn--ghost btn--icon"
        aria-label={`Bajar ${subject}`}
        disabled={!canMoveDown}
        onClick={() => move(1)}
      >
        ↓
      </button>
      {children}
    </div>
  )
}

interface PrescriptionFieldsProps {
  readonly id: string
  readonly item: DraftItem
  readonly errors: PrescriptionErrors
  readonly onChange: (item: DraftItem) => void
}

function PrescriptionFields({ id, item, errors, onChange }: PrescriptionFieldsProps) {
  const name = item.name
  const update = (changes: Partial<DraftItem>) => onChange({ ...item, ...changes })
  const measured: Measure | undefined = item.durationS ? 'time' : item.reps ? 'reps' : undefined
  const [measure, setMeasure] = useState<Measure>(measured ?? 'reps')
  // Si el ejercicio cambia desde afuera (otro ocupa este lugar), se muestra lo que trae.
  if (measured && measured !== measure) setMeasure(measured)

  // Reps o tiempo: al cambiar se descartan las dos y se carga la elegida. Si el ejercicio trae las
  // dos (copiado de otra rutina), se muestran las dos, sin ninguna opción elegida, para que nada se
  // guarde sin verse; al elegir una se conserva su valor y se descarta el otro.
  const [showBoth, setShowBoth] = useState(false)
  if (item.reps && item.durationS && !showBoth) setShowBoth(true)
  const chooseMeasure = (next: Measure) => {
    setMeasure(next)
    if (showBoth) {
      setShowBoth(false)
      update(next === 'reps' ? { durationS: undefined } : { reps: undefined })
    } else {
      update({ reps: undefined, durationS: undefined })
    }
  }
  const showReps = showBoth || measure === 'reps'
  const showTime = showBoth || measure === 'time'

  return (
    <fieldset id={id} className="draft-item__fields">
      <legend className="visually-hidden">Prescripción de {name}</legend>
      <RangeFields legend="Series" subject={name} value={item.sets} error={errors.sets} onChange={(sets) => update({ sets })} />

      <fieldset className="segmented">
        <legend className="draft-field__legend">Se mide en</legend>
        {(['reps', 'time'] as const).map((option) => (
          <label key={option} className={`segmented__option${!showBoth && measure === option ? ' segmented__option--active' : ''}`}>
            <input
              type="radio"
              name={`${id}-measure`}
              checked={!showBoth && measure === option}
              onChange={() => chooseMeasure(option)}
            />
            {option === 'reps' ? 'Reps' : 'Tiempo'}
          </label>
        ))}
      </fieldset>
      {showReps && (
        <RangeFields
          key="reps"
          legend="Reps"
          subject={name}
          value={item.reps}
          error={errors.reps}
          onChange={(reps) => update({ reps })}
        />
      )}
      {showTime && (
        <RangeFields
          key="time"
          legend="Segundos"
          subject={name}
          value={item.durationS}
          error={errors.durationS}
          onChange={(durationS) => update({ durationS })}
        />
      )}

      <div className="form__row">
        <label htmlFor={`${id}-load`}>
          Carga{' '}
          <span className="visually-hidden">de {name}</span>
        </label>
        <select
          id={`${id}-load`}
          value={item.load.type}
          // Cada tipo de carga tiene sus propios datos: al cambiarlo, empiezan vacíos.
          onChange={(e) => update({ load: { type: e.target.value as LoadType } })}
          // Sin los campos de kilos a la vista, el error de la carga va junto al tipo.
          {...(errors.load && item.load.type !== 'kg' && invalidProps(`${id}-load-error`))}
        >
          {Object.entries(LOAD_TYPES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {item.load.type !== 'kg' && <FieldError id={`${id}-load-error`} error={errors.load} />}
      </div>
      {item.load.type === 'kg' && (
        <fieldset className="draft-field">
          <legend className="draft-field__legend">Kilos</legend>
          <NumberField
            label="mín"
            hiddenPrefix="Kilos"
            subject={name}
            decimal
            value={item.load.min}
            errorId={errors.load && `${id}-load-error`}
            onChange={(min) => update({ load: { ...item.load, min } })}
          />
          <NumberField
            label="máx"
            hiddenPrefix="Kilos"
            subject={name}
            decimal
            value={item.load.max}
            errorId={errors.load && `${id}-load-error`}
            onChange={(max) => update({ load: { ...item.load, max } })}
          />
          <FieldError id={`${id}-load-error`} error={errors.load} />
        </fieldset>
      )}
      {item.load.type === 'band' && (
        <div className="form__row">
          <label htmlFor={`${id}-band`}>
            Color de la banda{' '}
            <span className="visually-hidden">de {name}</span>
          </label>
          <input
            id={`${id}-band`}
            value={item.load.label ?? ''}
            autoComplete="off"
            onChange={(e) => update({ load: { ...item.load, label: blankToUndefined(e.target.value) } })}
          />
        </div>
      )}

      <WarmupFields subject={name} value={item.warmup} error={errors.warmup} onChange={(warmup) => update({ warmup })} />

      <div className="form__row">
        <label htmlFor={`${id}-notes`}>
          Notas{' '}
          <span className="visually-hidden">de {name}</span> <span className="form__optional">(opcional)</span>
        </label>
        <textarea
          id={`${id}-notes`}
          rows={2}
          value={item.notes ?? ''}
          onChange={(e) => update({ notes: blankToUndefined(e.target.value) })}
        />
      </div>
    </fieldset>
  )
}

/**
 * La prescripción de un ejercicio del borrador, con el mismo formato que en el detalle de la rutina.
 * Una aproximación a medio cargar todavía no se muestra.
 */
const prescription = ({ warmup, ...item }: DraftItem) =>
  formatPrescription({
    ...item,
    warmup: warmup?.sets !== undefined && warmup.reps !== undefined ? { sets: warmup.sets, reps: warmup.reps } : undefined,
    // El editor solo recibe ejercicios, que siempre tienen exerciseId.
    id: item.exerciseId ?? '',
    position: 0,
    kind: 'exercise',
    perSide: item.perSide ?? false,
  })

const blankToUndefined = (text: string) => (text.trim() === '' ? undefined : text)

/** Campo numérico vacío: sin dato, nunca 0 ni NaN. */
const toNumber = (text: string) => {
  if (text.trim() === '') return undefined
  const value = Number(text)
  return Number.isFinite(value) ? value : undefined
}
const toText = (value: number | undefined) => (value === undefined ? '' : String(value))

/** Props de accesibilidad de un campo con error: inválido y descrito por su mensaje. */
const invalidProps = (errorId: string) => ({ 'aria-invalid': true, 'aria-describedby': errorId })

/** Mensaje de error de un campo de la prescripción, junto al campo. */
function FieldError({ id, error }: { readonly id: string; readonly error: PrescriptionError | undefined }) {
  return error ? (
    <p id={id} className="field-error">
      {ERROR_MESSAGES[error]}
    </p>
  ) : null
}

/**
 * Texto de campos numéricos que se traduce a un valor del dominio.
 * El texto es local (para poder escribir "8" antes del "12"), pero si el valor cambia desde afuera se reescribe.
 */
function useNumberTexts<T>(value: T, format: (value: T) => string[], parse: (texts: string[]) => T, onChange: (value: T) => void) {
  const [texts, setTexts] = useState(() => format(value))
  const expected = format(value)
  if (format(parse(texts)).some((text, i) => text !== expected[i])) setTexts(expected)
  const change = (index: number, text: string) => {
    const next = texts.map((t, i) => (i === index ? text : t))
    setTexts(next)
    onChange(parse(next))
  }
  return [texts, change] as const
}

interface NumberFieldProps {
  /** Texto visible. */
  readonly label: string
  /** Lo que antecede al texto visible para lectores de pantalla, como "Series" en "Series mín de…". */
  readonly hiddenPrefix?: string
  readonly subject: string
  readonly value: number | undefined
  readonly decimal?: boolean
  /** Id del mensaje de error del campo, si tiene uno. */
  readonly errorId?: string
  readonly onChange: (value: number | undefined) => void
}

/** Número opcional, como los kilos mínimos. */
function NumberField({ value, onChange, ...input }: NumberFieldProps) {
  const [[text], change] = useNumberTexts(value, (v) => [toText(v)], ([t]) => toNumber(t ?? ''), onChange)
  return <NumberInput {...input} text={text ?? ''} onText={(t) => change(0, t)} />
}

interface NumberInputProps extends Omit<NumberFieldProps, 'value' | 'onChange'> {
  readonly text: string
  readonly onText: (text: string) => void
}

function NumberInput({ label, hiddenPrefix, subject, decimal, errorId, text, onText }: NumberInputProps) {
  const id = useId()
  return (
    <div className="draft-field__number">
      <label htmlFor={id}>
        {hiddenPrefix && <span className="visually-hidden">{hiddenPrefix}</span>}
        {hiddenPrefix && ' '}
        {label} <span className="visually-hidden">de {subject}</span>
      </label>
      <input
        id={id}
        type="number"
        min={0}
        step={decimal ? 'any' : 1}
        inputMode={decimal ? 'decimal' : 'numeric'}
        value={text}
        onChange={(e) => onText(e.target.value)}
        {...(errorId && invalidProps(errorId))}
      />
    </div>
  )
}

interface RangeFieldsProps {
  readonly legend: string
  readonly subject: string
  readonly value: Range | undefined
  readonly error?: PrescriptionErrors['sets']
  readonly onChange: (value: Range | undefined) => void
}

/** Un solo valor vale como mínimo y máximo; los dos vacíos, sin dato. */
const parseRange = ([minText = '', maxText = '']: string[]): Range | undefined => {
  const min = toNumber(minText)
  const max = toNumber(maxText)
  if (min === undefined && max === undefined) return undefined
  return { min: min ?? max!, max: max ?? min! }
}
const rangeTexts = (range: Range | undefined) =>
  range ? [toText(range.min), range.max === range.min ? '' : toText(range.max)] : ['', '']

function RangeFields({ legend, subject, value, error, onChange }: RangeFieldsProps) {
  const [[min = '', max = ''], change] = useNumberTexts(value, rangeTexts, parseRange, onChange)
  const errorId = `${useId()}-error`
  const input = { hiddenPrefix: legend, subject, errorId: error && errorId }
  return (
    <fieldset className="draft-field">
      <legend className="draft-field__legend">{legend}</legend>
      <NumberInput label="mín" {...input} text={min} onText={(t) => change(0, t)} />
      <NumberInput label="máx" {...input} text={max} onText={(t) => change(1, t)} />
      <FieldError id={errorId} error={error} />
    </fieldset>
  )
}

type Warmup = DraftItem['warmup']

/** Sin series ni reps, sin aproximación; con una sola, queda a medio cargar para que el dominio lo marque al guardar. */
const parseWarmup = ([setsText = '', repsText = '']: string[]): Warmup => {
  const sets = toNumber(setsText)
  const reps = toNumber(repsText)
  if (sets === undefined && reps === undefined) return undefined
  return { ...(sets !== undefined && { sets }), ...(reps !== undefined && { reps }) }
}
const warmupTexts = (warmup: Warmup) => (warmup ? [toText(warmup.sets), toText(warmup.reps)] : ['', ''])

interface WarmupFieldsProps {
  readonly subject: string
  readonly value: Warmup
  readonly error?: PrescriptionErrors['warmup']
  readonly onChange: (value: Warmup) => void
}

function WarmupFields({ subject, value, error, onChange }: WarmupFieldsProps) {
  const [[sets = '', reps = ''], change] = useNumberTexts(value, warmupTexts, parseWarmup, onChange)
  const errorId = `${useId()}-error`
  const input = { subject: `aproximación de ${subject}`, errorId: error && errorId }
  return (
    <fieldset className="draft-field">
      <legend className="draft-field__legend">
        Aproximación <span className="form__optional">(opcional)</span>
      </legend>
      <NumberInput label="Series" {...input} text={sets} onText={(t) => change(0, t)} />
      <NumberInput label="Reps" {...input} text={reps} onText={(t) => change(1, t)} />
      <FieldError id={errorId} error={error} />
    </fieldset>
  )
}
