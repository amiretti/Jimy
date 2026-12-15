import { useEffect, useId, useRef, useState } from 'react'
import type { Exercise } from '@domain/catalog/exercise'
import { useServices } from '../hooks/services'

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

/** Busca en el catálogo (S11: solo ejercicios del catálogo) y agrega el elegido al día. */
export function ExerciseSearch({ dayName, onAdd }: ExerciseSearchProps) {
  const { routines } = useServices()
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [added, setAdded] = useState<string | null>(null)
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
      ? added && `Agregaste ${added}.`
      : current === null
        ? 'Buscando…'
        : current.status === 'error'
          ? null
          : exercises.length === 0
            ? `No encontramos ejercicios con «${term}».`
            : exercises.length === 1
              ? '1 ejercicio encontrado.'
              : `${exercises.length} ejercicios encontrados.`

  const add = (exercise: Exercise) => {
    onAdd(exercise)
    setQuery('')
    setAdded(exercise.name)
    // El botón elegido desaparece: el foco vuelve al buscador para agregar otro.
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
        // El Enter que confirma una composición (teclados con IME) se deja pasar. Safari termina la
        // composición antes de ese Enter: llega sin isComposing, pero con keyCode 229.
        onKeyDown={(e) => {
          const composing = e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229
          if (e.key === 'Enter' && !composing) e.preventDefault()
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setAdded(null)
        }}
      />
      <p role="status" className="form__hint exercise-search__status">
        {status}
      </p>
      {current?.status === 'error' && (
        <p role="alert" className="field-error">
          No se pudo buscar. Probá de nuevo.
        </p>
      )}
      {exercises.length > 0 && (
        <ul className="exercise-search__results" aria-label={`Resultados para el día ${dayName}`}>
          {exercises.map((exercise) => (
            <li key={exercise.id}>
              <button type="button" className="btn exercise-search__add" onClick={() => add(exercise)}>
                Agregar {exercise.name} <span className="visually-hidden">al día {dayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
