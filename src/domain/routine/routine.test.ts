import { describe, expect, it } from 'vitest'
import { routineStatus, sortRoutines, type Routine } from './routine'

const routine = (over: Partial<Routine>): Routine => ({
  id: `r${over.number ?? 1}`,
  number: 1,
  name: 'Rutina',
  active: false,
  days: [],
  ...over,
})

describe('routineStatus', () => {
  it('la activa está activa', () => {
    expect(routineStatus(routine({ active: true, startedOn: '2026-11-23' }))).toBe('active')
  })

  it('sin fecha de inicio está planificada', () => {
    expect(routineStatus(routine({}))).toBe('planned')
  })

  it('si ya empezó y no está activa, está finalizada', () => {
    expect(routineStatus(routine({ startedOn: '2026-10-01', endedOn: '2026-11-23' }))).toBe('ended')
  })
})

describe('sortRoutines', () => {
  it('la activa primero, después las planificadas y al final las finalizadas, de la más nueva a la más vieja', () => {
    const list = [
      routine({ number: 1, startedOn: '2026-08-01', endedOn: '2026-09-01' }),
      routine({ number: 4 }),
      routine({ number: 3, active: true, startedOn: '2026-11-23' }),
      routine({ number: 2, startedOn: '2026-09-01', endedOn: '2026-11-23' }),
      routine({ number: 5 }),
    ]
    expect(sortRoutines(list).map((r) => r.number)).toEqual([3, 5, 4, 2, 1])
  })

  it('no modifica la lista original', () => {
    const list = [routine({ number: 1 }), routine({ number: 2 })]
    sortRoutines(list)
    expect(list.map((r) => r.number)).toEqual([1, 2])
  })
})
