import { describe, expect, it } from 'vitest'
import type { Routine } from '@domain/routine/routine'
import type { RoutineRepository } from '../ports/ports'
import { createRoutineUseCases } from './routine-use-cases'

const routine = (number: number, over: Partial<Routine> = {}): Routine => ({
  id: `r${number}`,
  number,
  name: `Rutina #${number}`,
  active: false,
  days: [],
  ...over,
})

function repo(list: Routine[]): RoutineRepository {
  return {
    getActive: async () => list.find((r) => r.active) ?? null,
    list: async () => list,
    get: async (id) => list.find((r) => r.id === id) ?? null,
    duplicate: async () => list[0]!,
    activate: async () => {},
    seedInitial: async () => {},
  }
}

describe('createRoutineUseCases', () => {
  it('lista las rutinas con la activa primero', async () => {
    const useCases = createRoutineUseCases({
      routines: repo([routine(1, { startedOn: '2026-10-01', endedOn: '2026-11-23' }), routine(2, { active: true, startedOn: '2026-11-23' })]),
    })
    expect((await useCases.listRoutines()).map((r) => r.number)).toEqual([2, 1])
  })

  it('trae el detalle de una rutina, o null si no existe', async () => {
    const useCases = createRoutineUseCases({ routines: repo([routine(1)]) })
    expect((await useCases.getRoutine('r1'))?.name).toBe('Rutina #1')
    expect(await useCases.getRoutine('otra')).toBeNull()
  })
})
