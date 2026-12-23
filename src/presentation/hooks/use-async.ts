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
 * Como useAsync, con `reload` para volver a pedir (el "Reintentar" de un error de carga, o refrescar después de
 * guardar). Mientras vuelve a pedir, el estado es `loading`.
 */
export function useRetryableAsync<T>(load: () => Promise<T>): { readonly state: AsyncState<T>; readonly reload: () => void } {
  const [attempt, setAttempt] = useState(0)
  // Cada intento es otra función de carga: useAsync la corre de nuevo y descarta lo que llegue del intento anterior.
  const current = useMemo(() => {
    void attempt
    return () => load()
  }, [load, attempt])
  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { state: useAsync(current), reload }
}
