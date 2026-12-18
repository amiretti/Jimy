import { useEffect, useId, useRef, useState } from 'react'
import type { Exercise } from '@domain/catalog/exercise'
import { useServices } from '../hooks/services'
import { NewExerciseForm } from './NewExerciseForm'

/** Espera entre teclas antes de consultar el catálogo. */
const DEBOUNCE_MS = 250

type Result =
  | { readonly query: string; readonly status: 'ready'; readonly exercises: readonly Exercise[] }
  | { readonly query: string; readonly status: 'error' }

interface ExerciseSearchProps {
  /** Nombre del día, para que cada buscador tenga su propia etiqueta. */
  readonly dayName: string
  readonly onAdd: (exercise: Exercise) => void
}

/**
 * Busca en el catálogo (S11: solo ejercicios del catálogo) y agrega el elegido al día. Si no está, ofrece crearlo con el
 * texto buscado en un formulario en el lugar, sin perder la rutina que se está cargando, y lo agrega al día.
 */
export function ExerciseSearch({ dayName, onAdd }: ExerciseSearchProps) {
  const { routines } = useServices()
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  // Lo último que se hizo con el buscador vacío ("Agregaste…"), para anunciarlo.
  const [announcement, setAnnouncement] = useState<string | null>(null)
  // Nombre con el que se abrió el formulario de un ejercicio nuevo; `null` si está cerrado.
  const [creating, setCreating] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const term = query.trim()

  useEffect(() => {
    if (term === '') return
    let alive = true
    const timer = setTimeout(() => {
      routines.searchExercises(term).then(
        (exercises) => alive && setResult({ query: term, status: 'ready', exercises }),
        () => alive && setResult({ query: term, status: 'error' }),
      )
    }, DEBOUNCE_MS)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [routines, term])

  // El resultado vale solo para la búsqueda que lo pidió; mientras tanto, se está buscando.
  const current = term !== '' && result?.query === term ? result : null
  const exercises = current?.status === 'ready' ? current.exercises : []

  const status =
    term === ''
      ? announcement
      : creating !== null
        ? null
        : current === null
        ? 'Buscando…'
        : current.status === 'error'
          ? null
          : exercises.length === 0
            ? `No encontramos ejercicios con «${term}».`
            : exercises.length === 1
              ? '1 ejercicio encontrado.'
              : `${exercises.length} ejercicios encontrados.`

  const add = (exercise: Exercise, message: string) => {
    onAdd(exercise)
    setQuery('')
    setCreating(null)
    setAnnouncement(message)
    // El botón elegido (o el formulario) desaparece: el foco vuelve al buscador para agregar otro.
    inputRef.current?.focus()
  }
  const closeForm = () => {
    setCreating(null)
    inputRef.current?.focus()
  }

  return (
    <div className="exercise-search">
      <label htmlFor={`${id}-query`}>
        Buscar ejercicio{' '}
        <span className="visually-hidden">para el día {dayName}</span>
      </label>
      <input
        ref={inputRef}
        id={`${id}-query`}
        type="search"
        value={query}
        autoComplete="off"
        // El buscador está dentro del formulario de la rutina: Enter busca (ya busca mientras se escribe), no guarda.
        // Con el formulario abierto, el texto ya pasó al nombre: editarlo acá dejaría a los dos en desacuerdo.
        readOnly={creating !== null}
        // Se cancela todo Enter: cancelarlo no impide que un teclado con IME confirme lo que se escribe.
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.preventDefault()
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setAnnouncement(null)
        }}
      />
      <p role="status" className="form__hint exercise-search__status">
        {status}
      </p>
      {creating === null && current?.status === 'error' && (
        <p role="alert" className="field-error">
          No se pudo buscar. Probá de nuevo.
        </p>
      )}
      {creating !== null ? (
        <NewExerciseForm
          initialName={creating}
          context={`para el día ${dayName}`}
          onCreated={(exercise) => add(exercise, 'Ejercicio creado y agregado.')}
          onCancel={closeForm}
        />
      ) : (
        // Terminada la búsqueda, al final (o sola) va la opción de crear: aunque uno se llame igual, puede querer su variante.
        current?.status === 'ready' && (
          <ul className="exercise-search__results" aria-label={`Resultados para el día ${dayName}`}>
            {exercises.map((exercise) => (
              <li key={exercise.id}>
                <button type="button" className="btn exercise-search__add" onClick={() => add(exercise, `Agregaste ${exercise.name}.`)}>
                  Agregar {exercise.name} <span className="visually-hidden">al día {dayName}</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="btn exercise-search__add exercise-search__create" onClick={() => setCreating(term)}>
                Crear «{term}» <span className="visually-hidden">como ejercicio nuevo para el día {dayName}</span>
              </button>
            </li>
          </ul>
        )
      )}
    </div>
  )
}
