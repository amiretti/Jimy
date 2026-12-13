import { describe, expect, it } from 'vitest'
import { toRoutine, type RoutineRow } from './mappers'

const row: RoutineRow = {
  id: 'r1',
  number: 2,
  name: 'Rutina #2',
  started_on: '2026-11-23',
  ended_on: '2026-12-13',
  trainer: 'Profe Juan',
  goal: null,
  notes: null,
  active: false,
  routine_days: [
    { id: 'd2', label: 'B', position: 1, routine_items: [] },
    { id: 'd1', label: 'A', position: 0, routine_items: [] },
  ],
}

describe('toRoutine', () => {
  it('mapea el modelo de rutina: número, fechas, profe y opcionales vacíos como undefined', () => {
    const routine = toRoutine(row)
    expect(routine).toMatchObject({
      id: 'r1',
      number: 2,
      name: 'Rutina #2',
      startedOn: '2026-11-23',
      endedOn: '2026-12-13',
      trainer: 'Profe Juan',
      active: false,
    })
    expect(routine.goal).toBeUndefined()
    expect(routine.notes).toBeUndefined()
  })

  it('una rutina planificada no tiene fechas', () => {
    const routine = toRoutine({ ...row, started_on: null, ended_on: null })
    expect(routine.startedOn).toBeUndefined()
    expect(routine.endedOn).toBeUndefined()
  })

  it('ordena los días por posición, como antes', () => {
    expect(toRoutine(row).days.map((d) => d.label)).toEqual(['A', 'B'])
  })
})
