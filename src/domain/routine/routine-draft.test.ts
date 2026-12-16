import { describe, expect, it } from 'vitest'
import type { Routine } from './routine'
import type { Exercise } from '../catalog/exercise'
import {
  addDay,
  draftFromRoutine,
  draftItemFromExercise,
  moveDay,
  moveItem,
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

describe('moveDay y moveItem', () => {
  const days = newRoutineDraft(1, '2026-12-14').days

  it('mueve un día un lugar arriba o abajo sin tocar el original', () => {
    expect(moveDay(days, 1, -1).map((d) => d.label)).toEqual(['B', 'A', 'C'])
    expect(moveDay(days, 1, 1).map((d) => d.label)).toEqual(['A', 'C', 'B'])
    expect(days.map((d) => d.label)).toEqual(['A', 'B', 'C'])
  })

  it('en los bordes no mueve nada', () => {
    expect(moveDay(days, 0, -1).map((d) => d.label)).toEqual(['A', 'B', 'C'])
    expect(moveDay(days, 2, 1).map((d) => d.label)).toEqual(['A', 'B', 'C'])
  })

  it('mueve un ejercicio dentro de su día, también en los bordes sin cambios', () => {
    const day = { id: 'd1', label: 'A', items: [bench, { ...bench, exerciseId: 'e2' }, { ...bench, exerciseId: 'e3' }] }
    expect(moveItem(day, 2, -1)).toEqual({ ...day, items: [day.items[0], day.items[2], day.items[1]] })
    expect(moveItem(day, 0, 1).items.map((i) => i.exerciseId)).toEqual(['e2', 'e1', 'e3'])
    expect(moveItem(day, 0, -1).items.map((i) => i.exerciseId)).toEqual(['e1', 'e2', 'e3'])
    expect(moveItem(day, 2, 1).items.map((i) => i.exerciseId)).toEqual(['e1', 'e2', 'e3'])
    expect(day.items.map((i) => i.exerciseId)).toEqual(['e1', 'e2', 'e3'])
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

  it('una nota no cuenta como ejercicio del día', () => {
    const note: DraftItem = { kind: 'note', name: 'Elongar', load: { type: 'none' } }
    expect(validateRoutineDraft(draft({ days: [{ label: 'A', items: [note] }] }))).toEqual({ days: 'needs-exercise' })
  })

  it('una nota no tiene prescripción que validar', () => {
    const note: DraftItem = { kind: 'note', name: 'Elongar', sets: { min: 4, max: 3 }, load: { type: 'none', min: -1 } }
    expect(validateRoutineDraft(draft({ days: [{ label: 'A', items: [note, bench] }] }))).toEqual({})
  })

  it('si queda planificada no mira la fecha de inicio', () => {
    expect(validateRoutineDraft(draft({ active: false, startedOn: '' }))).toEqual({})
  })

  describe('rangos de la prescripción', () => {
    /** Borrador con un solo ejercicio en el día A, con estos cambios a su prescripción. */
    const withItem = (over: Partial<DraftItem>) => draft({ days: [{ label: 'A', items: [{ ...bench, ...over }] }] })

    it('un rango con mínimo igual al máximo, o en cero, no tiene errores', () => {
      expect(
        validateRoutineDraft(
          withItem({
            sets: { min: 0, max: 0 },
            reps: { min: 8, max: 8 },
            load: { type: 'kg', min: 40, max: 40 },
            warmup: { sets: 0, reps: 0 },
          }),
        ),
      ).toEqual({})
    })

    it('el mínimo de series, reps o segundos no puede ser mayor que el máximo', () => {
      expect(validateRoutineDraft(withItem({ sets: { min: 4, max: 3 } }))).toEqual({ items: { 0: { 0: { sets: 'inverted' } } } })
      expect(validateRoutineDraft(withItem({ reps: { min: 12, max: 8 } }))).toEqual({ items: { 0: { 0: { reps: 'inverted' } } } })
      expect(validateRoutineDraft(withItem({ durationS: { min: 45, max: 30 } }))).toEqual({
        items: { 0: { 0: { durationS: 'inverted' } } },
      })
    })

    it('los kilos mínimos no pueden ser más que los máximos', () => {
      expect(validateRoutineDraft(withItem({ load: { type: 'kg', min: 60, max: 40 } }))).toEqual({
        items: { 0: { 0: { load: 'inverted' } } },
      })
    })

    it('series, reps, segundos y kilos no pueden ser negativos', () => {
      expect(validateRoutineDraft(withItem({ sets: { min: -1, max: 3 } }))).toEqual({ items: { 0: { 0: { sets: 'negative' } } } })
      expect(validateRoutineDraft(withItem({ reps: { min: -12, max: -8 } }))).toEqual({ items: { 0: { 0: { reps: 'negative' } } } })
      expect(validateRoutineDraft(withItem({ durationS: { min: 30, max: -45 } }))).toEqual({
        items: { 0: { 0: { durationS: 'negative' } } },
      })
      expect(validateRoutineDraft(withItem({ load: { type: 'kg', min: -5 } }))).toEqual({ items: { 0: { 0: { load: 'negative' } } } })
      expect(validateRoutineDraft(withItem({ load: { type: 'kg', max: -5 } }))).toEqual({ items: { 0: { 0: { load: 'negative' } } } })
    })

    it('la aproximación no puede tener series ni reps negativas', () => {
      expect(validateRoutineDraft(withItem({ warmup: { sets: -1, reps: 10 } }))).toEqual({ items: { 0: { 0: { warmup: 'negative' } } } })
      expect(validateRoutineDraft(withItem({ warmup: { sets: 1, reps: -10 } }))).toEqual({ items: { 0: { 0: { warmup: 'negative' } } } })
    })

    it('series, reps, segundos y la aproximación son números enteros; los kilos pueden tener decimales', () => {
      expect(validateRoutineDraft(withItem({ sets: { min: 3, max: 4.5 } }))).toEqual({ items: { 0: { 0: { sets: 'not-integer' } } } })
      expect(validateRoutineDraft(withItem({ reps: { min: 8.5, max: 12 } }))).toEqual({ items: { 0: { 0: { reps: 'not-integer' } } } })
      expect(validateRoutineDraft(withItem({ durationS: { min: 30.5, max: 30.5 } }))).toEqual({
        items: { 0: { 0: { durationS: 'not-integer' } } },
      })
      expect(validateRoutineDraft(withItem({ warmup: { sets: 1.5, reps: 10 } }))).toEqual({ items: { 0: { 0: { warmup: 'not-integer' } } } })
      expect(validateRoutineDraft(withItem({ warmup: { sets: 1, reps: 10.5 } }))).toEqual({ items: { 0: { 0: { warmup: 'not-integer' } } } })
      expect(validateRoutineDraft(withItem({ load: { type: 'kg', min: 12.5, max: 17.5 } }))).toEqual({})
    })

    it('la aproximación lleva series y reps, no una sola', () => {
      expect(validateRoutineDraft(withItem({ warmup: { sets: 1 } }))).toEqual({ items: { 0: { 0: { warmup: 'incomplete' } } } })
      expect(validateRoutineDraft(withItem({ warmup: { reps: 10 } }))).toEqual({ items: { 0: { 0: { warmup: 'incomplete' } } } })
    })

    it('los errores van por día y por posición del ejercicio', () => {
      const days = [
        { label: 'A', items: [bench] },
        { label: 'B', items: [bench, { ...bench, sets: { min: 5, max: 3 }, reps: { min: -1, max: 8 } }] },
      ]
      expect(validateRoutineDraft(draft({ days }))).toEqual({ items: { 1: { 1: { sets: 'inverted', reps: 'negative' } } } })
    })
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
