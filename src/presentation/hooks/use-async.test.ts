import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useAsync, useRetryableAsync } from './use-async'

/** Promesa que el test resuelve o rechaza cuando quiere. */
function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useAsync', () => {
  it('pasa de cargando a listo con el valor', async () => {
    const pending = deferred<string>()
    const load = () => pending.promise
    const { result } = renderHook(() => useAsync(load))

    expect(result.current).toEqual({ status: 'loading' })
    await act(async () => pending.resolve('A'))
    expect(result.current).toEqual({ status: 'ready', value: 'A' })
  })

  it('si la carga falla queda en error', async () => {
    const pending = deferred<string>()
    const load = () => pending.promise
    const { result } = renderHook(() => useAsync(load))

    await act(async () => pending.reject(new Error('falló')))
    expect(result.current).toEqual({ status: 'error' })
  })

  it('al cambiar de carga no muestra el valor anterior mientras carga la nueva', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const loadFirst = () => first.promise
    const loadSecond = () => second.promise
    const { result, rerender } = renderHook(({ load }) => useAsync(load), { initialProps: { load: loadFirst } })
    await act(async () => first.resolve('rutina 1'))
    expect(result.current).toEqual({ status: 'ready', value: 'rutina 1' })

    rerender({ load: loadSecond })

    expect(result.current).toEqual({ status: 'loading' })
  })

  it('con useRetryableAsync, reintentar después de un error vuelve a pedir y muestra el resultado', async () => {
    let calls = 0
    const load = () => (++calls === 1 ? Promise.reject(new Error('sin red')) : Promise.resolve('B'))
    const { result } = renderHook(() => useRetryableAsync(load))

    await waitFor(() => expect(result.current.state).toEqual({ status: 'error' }))
    act(() => result.current.reload())
    expect(result.current.state).toEqual({ status: 'loading' })
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', value: 'B' }))
    expect(calls).toBe(2)
  })

  it('con useRetryableAsync, refresh deja el valor anterior a la vista mientras vuelve a pedir, y también si falla', async () => {
    const second = deferred<string>()
    const third = deferred<string>()
    let calls = 0
    const load = () => [Promise.resolve('A'), second.promise, third.promise][calls++]!
    const { result } = renderHook(() => useRetryableAsync(load))
    await waitFor(() => expect(result.current.state).toEqual({ status: 'ready', value: 'A' }))

    act(() => result.current.refresh())
    expect(result.current.state).toEqual({ status: 'ready', value: 'A' })
    await act(async () => second.resolve('B'))
    expect(result.current.state).toEqual({ status: 'ready', value: 'B' })

    act(() => result.current.refresh())
    await act(async () => third.reject(new Error('sin red')))
    expect(result.current.state).toEqual({ status: 'ready', value: 'B' })
  })

  it('ignora la respuesta de una carga anterior que llega tarde', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const loadFirst = () => first.promise
    const loadSecond = () => second.promise
    const { result, rerender } = renderHook(({ load }) => useAsync(load), { initialProps: { load: loadFirst } })

    rerender({ load: loadSecond })
    await act(async () => second.resolve('rutina 2'))
    await act(async () => first.resolve('rutina 1'))

    await waitFor(() => expect(result.current).toEqual({ status: 'ready', value: 'rutina 2' }))
  })
})
