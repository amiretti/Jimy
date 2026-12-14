import { describe, expect, it } from 'vitest'
import type { Routine } from './routine'
import type { Exercise } from '../catalog/exercise'
import {
  addDay,
  draftFromRoutine,
  draftItemFromExercise,
  newRoutineDraft,
  removeDay,
  validateRoutineDraft,
  type DraftItem,
  type RoutineDraft,
} from './routine-draft'

const bench: DraftItem = { exerciseId: 'e1', name: 'Press de banco plano', sets: { min: 4, max: 4 }, load: { type: 'kg' } }

const draft = (over: Partial<RoutineDraft> = {}): RoutineDraft => ({
  ...newRoutineDraft(3, '2026-12-14'),
  days: [{ label: 'A', items: [bench] }],
  ...over,
})

describe('newRoutineDraft', () => {
  it('completa el nombre con Rutina #N, crea los días A, B y C y queda planificada con inicio hoy', () => {
    expect(newRoutineDraft(3, '2026-12-14')).toEqual({
      name: 'Rutina #3',
      trainer: '',
      goal: '',
      notes: '',
      days: [
        { label: 'A', items: [] },
        { label: 'B', items: [] },
        { label: 'C', items: [] },
      ],
      active: false,
      startedOn: '2026-12-14',
    })
  })
})

describe('addDay y removeDay', () => {
  it('agrega el día con la letra que sigue', () => {
    const days = addDay(newRoutineDraft(1, '2026-12-14').days)
    expect(days.map((d) => d.label)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('después de quitar un día, el nuevo usa la primera letra libre y no repite', () => {
    const days = addDay(removeDay(newRoutineDraft(1, '2026-12-14').days, 1))
    expect(days.map((d) => d.label)).toEqual(['A', 'C', 'B'])
  })

  it('quita el día indicado sin tocar los demás', () => {
    const days = removeDay(newRoutineDraft(1, '2026-12-14').days, 1)
    expect(days.map((d) => d.label)).toEqual(['A', 'C'])
  })
})

describe('draftFromRoutine', () => {
  const source: Routine = {
    id: 'r1',
    number: 1,
    name: 'Rutina noviembre',
    startedOn: '2026-11-23',
    active: true,
    trainer: 'Ana',
    goal: 'Fuerza',
    notes: 'Descanso 90 s',
    days: [
      {
        id: 'd1',
        label: 'A',
        position: 0,
        items: [
          { id: 'i1', position: 0, kind: 'note', name: 'Elongar', load: { type: 'none' }, perSide: false },
          {
            id: 'i2',
            position: 1,
            kind: 'exercise',
            exerciseId: 'e1',
            name: 'Press de banco plano',
            sets: { min: 4, max: 4 },
            reps: { min: 8, max: 10 },
            load: { type: 'kg', min: 40 },
            warmup: { sets: 1, reps: 10 },
            perSide: false,
            notes: 'Bajar lento',
          },
        ],
      },
    ],
  }

  it('copia los datos, los días y los ejercicios, con el nombre y las fechas de una rutina nueva', () => {
    expect(draftFromRoutine(source, 4, '2026-12-14')).toEqual({
      name: 'Rutina #4',
      trainer: 'Ana',
      goal: 'Fuerza',
      notes: 'Descanso 90 s',
      days: [
        {
          label: 'A',
          items: [
            {
              exerciseId: 'e1',
              name: 'Press de banco plano',
              sets: { min: 4, max: 4 },
              reps: { min: 8, max: 10 },
              load: { type: 'kg', min: 40 },
              warmup: { sets: 1, reps: 10 },
              notes: 'Bajar lento',
            },
          ],
        },
      ],
      active: false,
      startedOn: '2026-12-14',
    })
  })
})

describe('validateRoutineDraft', () => {
  it('un borrador completo no tiene errores', () => {
    expect(validateRoutineDraft(draft())).toEqual({})
  })

  it('el nombre es obligatorio', () => {
    expect(validateRoutineDraft(draft({ name: '   ' }))).toEqual({ name: 'required' })
  })

  it('tiene que haber al menos un día con un ejercicio', () => {
    expect(validateRoutineDraft(draft({ days: [{ label: 'A', items: [] }] }))).toEqual({ days: 'needs-exercise' })
    expect(validateRoutineDraft(draft({ days: [] }))).toEqual({ days: 'needs-exercise' })
  })

  it('si queda activa necesita una fecha de inicio válida', () => {
    expect(validateRoutineDraft(draft({ active: true, startedOn: '' }))).toEqual({ startedOn: 'required' })
    expect(validateRoutineDraft(draft({ active: true, startedOn: '2026-02-30' }))).toEqual({ startedOn: 'required' })
    expect(validateRoutineDraft(draft({ active: true, startedOn: '2026-12-14' }))).toEqual({})
  })

  it('cada día necesita una letra, sin repetirse', () => {
    const days = [
      { label: 'A', items: [bench] },
      { label: '  ', items: [] },
      { label: 'a', items: [] },
      { label: 'B', items: [] },
    ]
    expect(validateRoutineDraft(draft({ days }))).toEqual({ dayLabels: { 1: 'required', 2: 'duplicate' } })
  })

  it('si queda planificada no mira la fecha de inicio', () => {
    expect(validateRoutineDraft(draft({ active: false, startedOn: '' }))).toEqual({})
  })
})

describe('draftItemFromExercise', () => {
  it('agrega el ejercicio del catálogo con su carga por defecto y sin prescripción', () => {
    const exercise: Exercise = {
      id: 'e7',
      name: 'Plancha',
      slug: 'plancha',
      aliases: ['plank'],
      muscleGroups: ['core'],
      defaultLoadType: 'time',
    }
    expect(draftItemFromExercise(exercise)).toEqual({ exerciseId: 'e7', name: 'Plancha', load: { type: 'time' } })
  })
})
