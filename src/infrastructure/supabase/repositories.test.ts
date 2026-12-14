import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseRoutines } from './repositories'
import type { RoutineRow } from './mappers'

afterEach(() => {
  vi.useRealTimers()
})

describe('createSupabaseRoutines', () => {
  it('activar manda la fecha local del usuario, no la del servidor', async () => {
    // 23:30 del 13/12 en el huso del test: en UTC ya puede ser 14/12.
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 13, 23, 30))
    const rpc = vi.fn(async () => ({ data: null, error: null }))
    const routines = createSupabaseRoutines({ rpc } as unknown as SupabaseClient)

    await routines.activate('r1')

    expect(rpc).toHaveBeenCalledWith('activate_routine', { p_routine_id: 'r1', p_on: '2026-12-13' })
  })

  it('el listado excluye las rutinas eliminadas y las mapea', async () => {
    const { db, calls } = fakeQuery({ data: [row], error: null })
    const list = await createSupabaseRoutines(db).list()

    expect(calls).toContainEqual(['from', 'routines'])
    expect(calls).toContainEqual(['is', 'deleted_at', null])
    expect(list.map((r) => r.name)).toEqual(['Rutina #1'])
  })

  it('el detalle excluye las eliminadas y devuelve null si no la encuentra', async () => {
    const { db, calls } = fakeQuery({ data: null, error: null })
    expect(await createSupabaseRoutines(db).get(ROUTINE_ID)).toBeNull()
    expect(calls).toContainEqual(['eq', 'id', ROUTINE_ID])
    expect(calls).toContainEqual(['is', 'deleted_at', null])
  })

  it('el detalle devuelve null sin consultar si el id no es un UUID', async () => {
    // Postgres rechaza un id mal formado con un error; para la app es una rutina que no existe.
    const { db, calls } = fakeQuery({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } })
    expect(await createSupabaseRoutines(db).get('abc')).toBeNull()
    expect(calls).toEqual([])
  })
})

const ROUTINE_ID = '6f1c2a4e-8b3d-4c5a-9e7f-0a1b2c3d4e5f'

const row: RoutineRow = {
  id: 'r1',
  number: 1,
  name: 'Rutina #1',
  started_on: null,
  ended_on: null,
  trainer: null,
  goal: null,
  notes: null,
  active: false,
  routine_days: [],
}

/** Query builder de Supabase que registra cada llamada y resuelve con `result`. */
function fakeQuery(result: { data: unknown; error: { code: string; message: string } | null }) {
  const calls: unknown[][] = []
  const builder: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  }
  for (const method of ['select', 'eq', 'is', 'order', 'returns', 'maybeSingle', 'single']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return builder
    }
  }
  const db = {
    from: (table: string) => {
      calls.push(['from', table])
      return builder
    },
  } as unknown as SupabaseClient
  return { db, calls }
}
