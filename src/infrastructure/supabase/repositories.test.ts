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

  it('el número que sigue lo calcula la base', async () => {
    const rpc = vi.fn(async () => ({ data: 4, error: null }))
    expect(await createSupabaseRoutines({ rpc } as unknown as SupabaseClient).nextNumber()).toBe(4)
    expect(rpc).toHaveBeenCalledWith('next_routine_number')
  })

  it('crear manda la rutina con sus días y ejercicios en una sola llamada', async () => {
    const rpc = vi.fn(async () => ({ data: 'nueva', error: null }))
    const id = await createSupabaseRoutines({ rpc } as unknown as SupabaseClient).create({
      name: 'Rutina #2',
      trainer: 'Ana',
      goal: '',
      notes: 'Descanso 90 s',
      active: true,
      startedOn: '2026-12-14',
      days: [
        {
          label: 'A',
          items: [
            {
              exerciseId: 'e1',
              name: 'Press de banco plano',
              sets: { min: 4, max: 4 },
              reps: { min: 8, max: 10 },
              load: { type: 'kg', min: 40, max: 45 },
              warmup: { sets: 1, reps: 10 },
              notes: 'Bajar lento',
            },
            { exerciseId: 'e2', name: 'Plancha', durationS: { min: 30, max: 45 }, load: { type: 'band', label: 'violeta' } },
          ],
        },
        { label: 'B', items: [] },
      ],
    })

    expect(id).toBe('nueva')
    expect(rpc).toHaveBeenCalledWith('create_routine', {
      p_routine: {
        name: 'Rutina #2',
        trainer: 'Ana',
        goal: '',
        notes: 'Descanso 90 s',
        days: [
          {
            label: 'A',
            items: [
              {
                exercise_id: 'e1',
                sets_min: 4,
                sets_max: 4,
                reps_min: 8,
                reps_max: 10,
                duration_min_s: null,
                duration_max_s: null,
                load_type: 'kg',
                load_min: 40,
                load_max: 45,
                load_label: null,
                warmup_sets: 1,
                warmup_reps: 10,
                notes: 'Bajar lento',
              },
              {
                exercise_id: 'e2',
                sets_min: null,
                sets_max: null,
                reps_min: null,
                reps_max: null,
                duration_min_s: 30,
                duration_max_s: 45,
                load_type: 'band',
                load_min: null,
                load_max: null,
                load_label: 'violeta',
                warmup_sets: null,
                warmup_reps: null,
                notes: null,
              },
            ],
          },
          { label: 'B', items: [] },
        ],
      },
      p_active: true,
      p_started_on: '2026-12-14',
    })
  })

  it('una rutina planificada no manda fecha de inicio, aunque el campo quede vacío', async () => {
    const rpc = vi.fn(async () => ({ data: 'nueva', error: null }))
    await createSupabaseRoutines({ rpc } as unknown as SupabaseClient).create({
      name: 'Rutina #2',
      trainer: '',
      goal: '',
      notes: '',
      active: false,
      startedOn: '',
      days: [{ label: 'A', items: [{ exerciseId: 'e1', name: 'Press de banco plano', load: { type: 'kg' } }] }],
    })
    expect(rpc).toHaveBeenCalledWith('create_routine', expect.objectContaining({ p_active: false, p_started_on: null }))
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
