import { useId, useState } from 'react'
import { formatPrescription, type LoadType, type Range } from '@domain/routine/routine'
import type { DraftItem } from '@domain/routine/routine-draft'

const LOAD_TYPES = {
  kg: 'Kilos',
  band: 'Banda',
  bodyweight: 'Peso corporal',
  time: 'Tiempo',
  none: 'Sin carga',
} as const satisfies Record<LoadType, string>

type Measure = 'reps' | 'time'

interface DraftItemEditorProps {
  readonly item: DraftItem
  /** Nombre del día, para distinguir el botón de quitar. */
  readonly dayName: string
  readonly onChange: (item: DraftItem) => void
  readonly onRemove: () => void
}

/**
 * Un ejercicio del día con su prescripción: series, reps o tiempo, carga, aproximación y notas.
 * Se pliega para que un día con muchos ejercicios siga siendo corto; arranca abierto si todavía no tiene prescripción.
 */
export function DraftItemEditor({ item, dayName, onChange, onRemove }: DraftItemEditorProps) {
  const [open, setOpen] = useState(() => !item.sets && !item.reps && !item.durationS)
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
      {open && <PrescriptionFields id={fieldsId} item={item} onChange={onChange} />}
    </li>
  )
}

interface PrescriptionFieldsProps {
  readonly id: string
  readonly item: DraftItem
  readonly onChange: (item: DraftItem) => void
}

function PrescriptionFields({ id, item, onChange }: PrescriptionFieldsProps) {
  const name = item.name
  const update = (changes: Partial<DraftItem>) => onChange({ ...item, ...changes })
  const measured: Measure | undefined = item.durationS ? 'time' : item.reps ? 'reps' : undefined
  const [measure, setMeasure] = useState<Measure>(measured ?? 'reps')
  // Si el ejercicio cambia desde afuera (otro ocupa este lugar), se muestra lo que trae.
  if (measured && measured !== measure) setMeasure(measured)

  // Reps o tiempo, nunca las dos: al cambiar se descartan las dos y se carga la elegida.
  const chooseMeasure = (next: Measure) => {
    setMeasure(next)
    update({ reps: undefined, durationS: undefined })
  }

  return (
    <fieldset id={id} className="draft-item__fields">
      <legend className="visually-hidden">Prescripción de {name}</legend>
      <RangeFields legend="Series" subject={name} value={item.sets} onChange={(sets) => update({ sets })} />

      <fieldset className="segmented">
        <legend className="draft-field__legend">Se mide en</legend>
        {(['reps', 'time'] as const).map((option) => (
          <label key={option} className={`segmented__option${measure === option ? ' segmented__option--active' : ''}`}>
            <input
              type="radio"
              name={`${id}-measure`}
              checked={measure === option}
              onChange={() => chooseMeasure(option)}
            />
            {option === 'reps' ? 'Reps' : 'Tiempo'}
          </label>
        ))}
      </fieldset>
      {measure === 'reps' ? (
        <RangeFields key="reps" legend="Reps" subject={name} value={item.reps} onChange={(reps) => update({ reps })} />
      ) : (
        <RangeFields
          key="time"
          legend="Segundos"
          subject={name}
          value={item.durationS}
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
        >
          {Object.entries(LOAD_TYPES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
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
            onChange={(min) => update({ load: { ...item.load, min } })}
          />
          <NumberField
            label="máx"
            hiddenPrefix="Kilos"
            subject={name}
            decimal
            value={item.load.max}
            onChange={(max) => update({ load: { ...item.load, max } })}
          />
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

      <WarmupFields subject={name} value={item.warmup} onChange={(warmup) => update({ warmup })} />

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

/** La prescripción de un ejercicio del borrador, con el mismo formato que en el detalle de la rutina. */
const prescription = (item: DraftItem) =>
  formatPrescription({ ...item, id: item.exerciseId, position: 0, kind: 'exercise', perSide: false })

const blankToUndefined = (text: string) => (text.trim() === '' ? undefined : text)

/** Campo numérico vacío: sin dato, nunca 0 ni NaN. */
const toNumber = (text: string) => {
  if (text.trim() === '') return undefined
  const value = Number(text)
  return Number.isFinite(value) ? value : undefined
}
const toText = (value: number | undefined) => (value === undefined ? '' : String(value))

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

function NumberInput({ label, hiddenPrefix, subject, decimal, text, onText }: NumberInputProps) {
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
      />
    </div>
  )
}

interface RangeFieldsProps {
  readonly legend: string
  readonly subject: string
  readonly value: Range | undefined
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

function RangeFields({ legend, subject, value, onChange }: RangeFieldsProps) {
  const [[min = '', max = ''], change] = useNumberTexts(value, rangeTexts, parseRange, onChange)
  return (
    <fieldset className="draft-field">
      <legend className="draft-field__legend">{legend}</legend>
      <NumberInput label="mín" hiddenPrefix={legend} subject={subject} text={min} onText={(t) => change(0, t)} />
      <NumberInput label="máx" hiddenPrefix={legend} subject={subject} text={max} onText={(t) => change(1, t)} />
    </fieldset>
  )
}

type Warmup = DraftItem['warmup']

/** La aproximación cuenta solo con series y reps. */
const parseWarmup = ([setsText = '', repsText = '']: string[]): Warmup => {
  const sets = toNumber(setsText)
  const reps = toNumber(repsText)
  return sets === undefined || reps === undefined ? undefined : { sets, reps }
}
const warmupTexts = (warmup: Warmup) => (warmup ? [toText(warmup.sets), toText(warmup.reps)] : ['', ''])

function WarmupFields({ subject, value, onChange }: { readonly subject: string; readonly value: Warmup; readonly onChange: (value: Warmup) => void }) {
  const [[sets = '', reps = ''], change] = useNumberTexts(value, warmupTexts, parseWarmup, onChange)
  return (
    <fieldset className="draft-field">
      <legend className="draft-field__legend">
        Aproximación <span className="form__optional">(opcional)</span>
      </legend>
      <NumberInput label="Series" subject={`aproximación de ${subject}`} text={sets} onText={(t) => change(0, t)} />
      <NumberInput label="Reps" subject={`aproximación de ${subject}`} text={reps} onText={(t) => change(1, t)} />
    </fieldset>
  )
}
