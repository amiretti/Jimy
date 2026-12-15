import { useId, useState } from 'react'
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
  /** Errores de su prescripción del último intento de guardar. */
  readonly errors?: PrescriptionErrors
  readonly onChange: (item: DraftItem) => void
  readonly onRemove: () => void
}

/**
 * Un ejercicio del día con su prescripción: series, reps o tiempo, carga, aproximación y notas.
 * Se pliega para que un día con muchos ejercicios siga siendo corto; arranca abierto si todavía no tiene prescripción
 * y se abre si un intento de guardar le encuentra errores, para que se vean junto a su campo. También arranca abierto
 * si ya trae errores: pasa cuando se vuelve a montar porque se quitó un ejercicio de más arriba.
 */
export function DraftItemEditor({ item, dayName, errors, onChange, onRemove }: DraftItemEditorProps) {
  const [open, setOpen] = useState(() => Boolean(errors) || (!item.sets && !item.reps && !item.durationS))
  const [shownErrors, setShownErrors] = useState(errors)
  // Los errores se calculan al guardar. Cambiar el tipo de carga la vacía, así que su error deja de
  // corresponder: se oculta hasta el próximo intento de guardar.
  const [loadErrorCleared, setLoadErrorCleared] = useState(false)
  if (errors !== shownErrors) {
    setShownErrors(errors)
    setLoadErrorCleared(false)
    if (errors) setOpen(true)
  }
  const visibleErrors = loadErrorCleared ? { ...errors, load: undefined } : (errors ?? {})
  const change = (next: DraftItem) => {
    if (next.load.type !== item.load.type) setLoadErrorCleared(true)
    onChange(next)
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
        <button type="button" className="btn btn--ghost draft-item__remove" onClick={onRemove}>
          Quitar{' '}
          <span className="visually-hidden">{item.name} del día {dayName}</span>
        </button>
      </div>
      {open && <PrescriptionFields id={fieldsId} item={item} errors={visibleErrors} onChange={change} />}
    </li>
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
    id: item.exerciseId,
    position: 0,
    kind: 'exercise',
    perSide: false,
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
