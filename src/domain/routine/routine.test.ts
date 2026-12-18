import { describe, expect, it } from 'vitest'
import { prescriptionParts, routineStatus, sortDeletedRoutines, sortRoutines, type Routine, type RoutineItem } from './routine'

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

describe('sortDeletedRoutines', () => {
  it('ordena por el momento real de eliminación aunque las fechas vengan con distinto huso', () => {
    const routines = [
      { number: 1, deletedAt: '2026-12-16T10:00:00+00:00' },
      { number: 2, deletedAt: '2026-12-16T08:00:00-03:00' }, // 11:00 UTC: la más reciente
      { number: 3, deletedAt: '2026-12-15T23:00:00+00:00' },
    ]
    expect(sortDeletedRoutines(routines).map((r) => r.number)).toEqual([2, 1, 3])
  })

  it('a igual momento, la de número más alto primero', () => {
    const at = '2026-12-16T10:00:00+00:00'
    expect(sortDeletedRoutines([{ number: 1, deletedAt: at }, { number: 4, deletedAt: at }]).map((r) => r.number)).toEqual([4, 1])
  })
})

describe('prescriptionParts', () => {
  const item: RoutineItem = {
    id: 'i',
    position: 1,
    kind: 'exercise',
    name: 'Banco plano',
    sets: { min: 3, max: 3 },
    reps: { min: 6, max: 8 },
    load: { type: 'kg', min: 30, max: 60 },
    warmup: { sets: 1, reps: 10 },
    perSide: false,
  }

  it('separa aproximación, series, reps y carga, con los mismos valores que la prescripción en una línea', () => {
    expect(prescriptionParts(item)).toEqual([
      { kind: 'warmup', value: '1×10' },
      { kind: 'sets', value: '3' },
      { kind: 'reps', value: '6-8' },
      { kind: 'load', value: '30-60 kg' },
    ])
  })

  it('las reps por lado lo dicen, y el tiempo va en segundos', () => {
    expect(
      prescriptionParts({ ...item, warmup: undefined, reps: undefined, durationS: { min: 20, max: 30 }, load: { type: 'band', label: 'violeta' } }),
    ).toEqual([
      { kind: 'sets', value: '3' },
      { kind: 'duration', value: '20-30 s' },
      { kind: 'load', value: 'banda violeta' },
    ])
    expect(prescriptionParts({ ...item, warmup: undefined, perSide: true, load: { type: 'none' } })).toEqual([
      { kind: 'sets', value: '3' },
      { kind: 'reps', value: '6-8 c/lado' },
    ])
  })

  it('una nota no tiene prescripción', () => {
    expect(prescriptionParts({ ...item, kind: 'note', notes: 'Espalda' })).toEqual([])
  })
})
