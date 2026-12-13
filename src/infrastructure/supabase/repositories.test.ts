import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseRoutines } from './repositories'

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
})
