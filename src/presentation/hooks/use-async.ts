import { useCallback, useEffect, useMemo, useState } from 'react'

export type AsyncState<T> = { readonly status: 'loading' } | { readonly status: 'ready'; readonly value: T } | { readonly status: 'error' }

const LOADING = { status: 'loading' } as const

/**
 * Corre `load` al montar y cada vez que cambia (pasalo memorizado con useCallback).
 * Si falla queda en `error`, nunca cargando para siempre.
 */
export function useAsync<T>(load: () => Promise<T>): AsyncState<T> {
  const [result, setResult] = useState<{ load: () => Promise<T>; state: AsyncState<T> } | null>(null)

  useEffect(() => {
    let alive = true
    load().then(
      (value) => alive && setResult({ load, state: { status: 'ready', value } }),
      () => alive && setResult({ load, state: { status: 'error' } }),
    )
    return () => {
      alive = false
    }
  }, [load])

  return result?.load === load ? result.state : LOADING
}

/**
 * Como useAsync, con dos formas de volver a pedir:
 * - `reload` (el "Reintentar" de un error de carga): mientras pide, el estado es `loading`.
 * - `refresh` (actualizar después de guardar): lo que se veía queda a la vista hasta que llega lo nuevo, y también si
 *   falla, así la pantalla no parpadea ni cambia un dato por un error.
 */
export function useRetryableAsync<T>(load: () => Promise<T>): {
  readonly state: AsyncState<T>
  readonly reload: () => void
  readonly refresh: () => void
} {
  const [attempt, setAttempt] = useState(0)
  // Lo último que se mostró listo, cuando se actualiza con refresh.
  const [kept, setKept] = useState<{ readonly value: T } | null>(null)
  // Cada intento es otra función de carga: useAsync la corre de nuevo y descarta lo que llegue del intento anterior.
  const current = useMemo(() => {
    void attempt
    return () => load()
  }, [load, attempt])
  const state = useAsync(current)
  const shown: AsyncState<T> = state.status !== 'ready' && kept ? { status: 'ready', value: kept.value } : state

  const reload = useCallback(() => {
    setKept(null)
    setAttempt((n) => n + 1)
  }, [])
  const refresh = () => {
    if (shown.status === 'ready') setKept({ value: shown.value })
    setAttempt((n) => n + 1)
  }
  return { state: shown, reload, refresh }
}
