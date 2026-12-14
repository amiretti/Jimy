import { useEffect, useState } from 'react'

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
