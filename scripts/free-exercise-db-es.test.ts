// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EQUIPMENT, MUSCLES, toCatalogRow, type FreeExercise } from './free-exercise-db-es.ts'

const bench: FreeExercise = {
  id: 'Barbell_Bench_Press_-_Medium_Grip',
  name: 'Barbell Bench Press - Medium Grip',
  equipment: 'barbell',
  category: 'strength',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['shoulders', 'triceps'],
  instructions: ['Lie back on a flat bench.', 'Lower the bar to your chest.'],
}

describe('toCatalogRow', () => {
  it('usa el nombre en español y deja el inglés como alias, con músculos y equipamiento en español', () => {
    const { row, translated } = toCatalogRow(bench, { [bench.id]: 'Press de banco plano con barra, agarre medio' })
    expect(translated).toBe(true)
    expect(row.name).toBe('Press de banco plano con barra, agarre medio')
    expect(row.aliases).toEqual(['Barbell Bench Press - Medium Grip'])
    expect(row.muscle_groups).toEqual(['pecho', 'hombros', 'tríceps'])
    expect(row.equipment).toBe('barra')
  })

  it('el slug y el source_id siguen saliendo del dataset, así el import actualiza las mismas filas', () => {
    const { row } = toCatalogRow(bench, { [bench.id]: 'Press de banco plano con barra, agarre medio' })
    expect(row.slug).toBe('fedb-barbell-bench-press-medium-grip')
    expect(row.source).toBe('free-exercise-db')
    expect(row.source_id).toBe(bench.id)
    expect(row.default_load_type).toBe('kg')
    expect(row.instructions).toBe('Lie back on a flat bench.\nLower the bar to your chest.')
  })

  it('sin traducción queda en inglés y lo avisa', () => {
    const { row, translated } = toCatalogRow(bench, {})
    expect(translated).toBe(false)
    expect(row.name).toBe('Barbell Bench Press - Medium Grip')
    expect(row.aliases).toEqual(['Barbell Bench Press - Medium Grip'])
  })

  it('sin equipamiento queda sin equipamiento', () => {
    const { row } = toCatalogRow({ ...bench, equipment: null }, {})
    expect(row.equipment).toBeNull()
    expect(row.default_load_type).toBe('bodyweight')
  })
})

describe('diccionarios', () => {
  it('traducen los 17 grupos musculares y los 12 equipamientos del dataset', () => {
    expect(Object.keys(MUSCLES).sort()).toEqual([
      'abdominals', 'abductors', 'adductors', 'biceps', 'calves', 'chest', 'forearms', 'glutes', 'hamstrings', 'lats',
      'lower back', 'middle back', 'neck', 'quadriceps', 'shoulders', 'traps', 'triceps',
    ])
    expect(Object.keys(EQUIPMENT).sort()).toEqual([
      'bands', 'barbell', 'body only', 'cable', 'dumbbell', 'e-z curl bar', 'exercise ball', 'foam roll', 'kettlebells',
      'machine', 'medicine ball', 'other',
    ])
  })
})

describe('tabla de nombres', () => {
  const names = JSON.parse(readFileSync(new URL('./data/free-exercise-db.es.json', import.meta.url), 'utf8')) as Record<string, string>

  it('tiene los 897 ejercicios del dataset, cada uno con un nombre sin espacios de más', () => {
    const entries = Object.entries(names)
    expect(entries.length).toBe(897)
    for (const [id, name] of entries) {
      expect(id).not.toBe('')
      expect(name, id).toBe(name.trim())
      expect(name.length, id).toBeGreaterThan(2)
    }
  })
})
