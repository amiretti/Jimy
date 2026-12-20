import { describe, expect, it } from 'vitest'
import {
  EXERCISE_NAME_MAX_LENGTH,
  exerciseDraftFrom,
  newExerciseDraft,
  normalizeExerciseDraft,
  sortExercisesByName,
  validateExerciseDraft,
  type ExerciseDraft,
} from './exercise'

const draft = (over: Partial<ExerciseDraft> = {}): ExerciseDraft => ({ ...newExerciseDraft('Remo con banda'), ...over })

describe('newExerciseDraft', () => {
  it('arranca con el nombre que se le pasa, sin grupos ni equipamiento y con carga en kilos', () => {
    expect(newExerciseDraft('Remo con banda')).toEqual({
      name: 'Remo con banda',
      muscleGroups: [],
      equipment: '',
      defaultLoadType: 'kg',
    })
    expect(newExerciseDraft().name).toBe('')
  })
})

describe('exerciseDraftFrom', () => {
  it('arranca con los datos del ejercicio, para modificarlo', () => {
    expect(
      exerciseDraftFrom({
        id: 'e1',
        name: 'Curl martillo',
        slug: 'curl-martillo-u-0a1b2c3d',
        aliases: [],
        muscleGroups: ['bíceps', 'antebrazo'],
        equipment: 'mancuernas',
        defaultLoadType: 'band',
      }),
    ).toEqual({ name: 'Curl martillo', muscleGroups: ['bíceps', 'antebrazo'], equipment: 'mancuernas', defaultLoadType: 'band' })
  })

  it('sin equipamiento lo deja vacío, como en el alta', () => {
    const draft = exerciseDraftFrom({ id: 'e1', name: 'Plancha', slug: 'plancha', aliases: [], muscleGroups: [], defaultLoadType: 'time' })
    expect(draft.equipment).toBe('')
  })
})

describe('validateExerciseDraft', () => {
  it('un ejercicio con nombre es válido', () => {
    expect(validateExerciseDraft(draft())).toEqual({})
  })

  it('el nombre es obligatorio: en blanco no vale', () => {
    expect(validateExerciseDraft(draft({ name: '' }))).toEqual({ name: 'required' })
    expect(validateExerciseDraft(draft({ name: '   ' }))).toEqual({ name: 'required' })
  })

  it(`el nombre no puede pasar de ${EXERCISE_NAME_MAX_LENGTH} caracteres, sin contar los espacios de los bordes`, () => {
    const longest = 'a'.repeat(EXERCISE_NAME_MAX_LENGTH)
    expect(validateExerciseDraft(draft({ name: `  ${longest}  ` }))).toEqual({})
    expect(validateExerciseDraft(draft({ name: `${longest}a` }))).toEqual({ name: 'too-long' })
  })
})

describe('normalizeExerciseDraft', () => {
  it('saca los espacios de los bordes del nombre y del equipamiento', () => {
    expect(normalizeExerciseDraft(draft({ name: '  Remo con banda ', equipment: ' banda ' }))).toEqual(
      draft({ name: 'Remo con banda', equipment: 'banda' }),
    )
  })

  it('limpia los grupos musculares: sin bordes, sin vacíos y sin repetidos aunque cambien las mayúsculas', () => {
    const normalized = normalizeExerciseDraft(draft({ muscleGroups: [' Espalda ', '', '  ', 'bíceps', 'espalda', 'BÍCEPS'] }))
    expect(normalized.muscleGroups).toEqual(['Espalda', 'bíceps'])
  })

  it('no toca el tipo de carga', () => {
    expect(normalizeExerciseDraft(draft({ defaultLoadType: 'band' })).defaultLoadType).toBe('band')
  })
})

describe('sortExercisesByName', () => {
  it('ordena por nombre en español: sin distinguir mayúsculas y con la ñ después de la n', () => {
    const names = ['remo', 'Ñandú', 'Abdominales', 'nado', 'elevación lateral', 'press']
    expect(sortExercisesByName(names.map((name) => ({ name }))).map((e) => e.name)).toEqual([
      'Abdominales',
      'elevación lateral',
      'nado',
      'Ñandú',
      'press',
      'remo',
    ])
  })

  it('no modifica la lista que recibe', () => {
    const list = [{ name: 'Sentadilla' }, { name: 'Remo' }]
    sortExercisesByName(list)
    expect(list.map((e) => e.name)).toEqual(['Sentadilla', 'Remo'])
  })
})
