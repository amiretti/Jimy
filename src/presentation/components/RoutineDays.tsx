import { useId, useRef, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { prescriptionParts, type PrescriptionPartKind, type RoutineDay, type RoutineItem } from '@domain/routine/routine'
import { exercisesLabel } from './format'

/** Parámetro de la URL con el día elegido: volver desde Modificar o recargar deja el mismo día. */
const DAY_PARAM = 'dia'

/** `path` con el día elegido de `params` (y nada más de la búsqueda), para llevarlo de una página a otra. */
export function withDay(path: string, params: URLSearchParams): string {
  const day = params.get(DAY_PARAM)
  return day === null ? path : `${path}?${new URLSearchParams({ [DAY_PARAM]: day }).toString()}`
}

const PART_LABEL: Record<PrescriptionPartKind, string> = {
  warmup: 'Aproximación',
  sets: 'Series',
  reps: 'Reps',
  duration: 'Tiempo',
  load: 'Carga',
}

/**
 * Los días de una rutina, uno a la vez, con pestañas accesibles (patrón tabs de la APG):
 * solo la elegida es tabulable; flechas, Inicio y Fin cambian de día.
 */
export function RoutineDays({ days }: { readonly days: readonly RoutineDay[] }) {
  const [params, setParams] = useSearchParams()
  const baseId = useId()
  const tabs = useRef<(HTMLButtonElement | null)[]>([])
  if (days.length === 0) return null

  const selectedIndex = Math.max(
    0,
    days.findIndex((d) => d.label === params.get(DAY_PARAM)),
  )
  const selected = days[selectedIndex]!
  const tabId = (day: RoutineDay) => `${baseId}-dia-${day.id}`
  const panelId = `${baseId}-panel`

  function select(index: number) {
    const day = days[index]!
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.set(DAY_PARAM, day.label)
        return next
      },
      { replace: true },
    )
  }

  function moveWithKeys(event: KeyboardEvent, index: number) {
    const last = days.length - 1
    const target = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }[event.key]
    if (target === undefined) return
    event.preventDefault()
    select(target)
    tabs.current[target]?.focus()
  }

  return (
    <>
      <div role="tablist" aria-label="Días de la rutina" className="day-tabs">
        {days.map((day, index) => (
          <button
            key={day.id}
            ref={(el) => {
              tabs.current[index] = el
            }}
            type="button"
            role="tab"
            id={tabId(day)}
            aria-selected={index === selectedIndex}
            aria-controls={panelId}
            tabIndex={index === selectedIndex ? 0 : -1}
            className="day-tab"
            onClick={() => select(index)}
            onKeyDown={(event) => moveWithKeys(event, index)}
          >
            Día {day.label}
          </button>
        ))}
      </div>
      {/* Un solo panel, el del día elegido, justo después de las pestañas para leerlo en orden. */}
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(selected)} className="day">
        <DayItems items={selected.items} />
      </div>
    </>
  )
}

function DayItems({ items }: { readonly items: readonly RoutineItem[] }) {
  if (items.length === 0) return <p className="page__subtitle">Este día no tiene ejercicios.</p>
  // Solo se numeran los ejercicios: las notas (elongo, foam) no cuentan.
  const exerciseIds = items.filter((item) => item.kind === 'exercise').map((item) => item.id)
  return (
    <>
      <p className="day__count">{exercisesLabel(exerciseIds.length)}</p>
      <ol className="day__items">
        {items.map((item) =>
          item.kind === 'note' ? (
            <li key={item.id} className="day-note">
              <span className="day-note__name">{item.name}</span>
              {item.notes && <span className="day-note__text">{item.notes}</span>}
            </li>
          ) : (
            <li key={item.id} className="exercise-item">
              {/* El número es una ayuda visual ("voy por el 4"); la lista ya da la posición a lectores de pantalla. */}
              <span className="exercise-item__number" aria-hidden="true">
                {exerciseIds.indexOf(item.id) + 1}
              </span>
              <p className="exercise-item__name">{item.name}</p>
              <dl className="exercise-item__stats">
                {prescriptionParts(item).map((part) => (
                  <div key={part.kind}>
                    <dt>{PART_LABEL[part.kind]}</dt>
                    <dd>{part.value}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ),
        )}
      </ol>
    </>
  )
}
