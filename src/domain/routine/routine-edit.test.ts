import { describe, expect, it } from 'vitest'
import type { Routine } from './routine'
import type { DraftItem } from './routine-draft'
import { draftForEdit, validateRoutineEdit, type RoutineEdit } from './routine-edit'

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
    { id: 'd2', label: 'B', position: 1, items: [] },
    {
      id: 'd1',
      label: 'A',
      position: 0,
      items: [
        {
          id: 'i2',
          position: 1,
          kind: 'exercise',
          exerciseId: 'e1',
          name: 'Press plano (barra)',
          supersetGroup: 2,
          sets: { min: 4, max: 4 },
          reps: { min: 8, max: 10 },
          load: { type: 'kg', min: 40 },
          warmup: { sets: 1, reps: 10 },
          perSide: true,
          variants: 3,
          notes: 'Bajar lento',
        },
        { id: 'i1', position: 0, kind: 'note', name: 'Elongar', load: { type: 'none' }, perSide: false },
      ],
    },
  ],
}

const bench: DraftItem = { exerciseId: 'e1', name: 'Press de banco plano', load: { type: 'kg' } }

const edit = (over: Partial<RoutineEdit> = {}): RoutineEdit => ({
  status: 'active',
  name: 'Rutina noviembre',
  trainer: '',
  goal: '',
  notes: '',
  startedOn: '2026-11-23',
  endedOn: '',
  days: [{ label: 'A', items: [bench] }],
  ...over,
})

describe('draftForEdit', () => {
  it('conserva ids, orden, notas, datos sin editor y fechas de la rutina', () => {
    expect(draftForEdit(source)).toEqual({
      status: 'active',
      name: 'Rutina noviembre',
      trainer: 'Ana',
      goal: 'Fuerza',
      notes: 'Descanso 90 s',
      startedOn: '2026-11-23',
      endedOn: '',
      days: [
        {
          id: 'd1',
          label: 'A',
          items: [
            { id: 'i1', kind: 'note', name: 'Elongar', load: { type: 'none' }, perSide: false },
            {
              id: 'i2',
              kind: 'exercise',
              exerciseId: 'e1',
              name: 'Press plano (barra)',
              supersetGroup: 2,
              sets: { min: 4, max: 4 },
              reps: { min: 8, max: 10 },
              load: { type: 'kg', min: 40 },
              warmup: { sets: 1, reps: 10 },
              perSide: true,
              variants: 3,
              notes: 'Bajar lento',
            },
          ],
        },
        { id: 'd2', label: 'B', items: [] },
      ],
    })
  })

  it('el estado sale de la rutina: planificada sin fechas, finalizada con las dos', () => {
    const planned = draftForEdit({ ...source, active: false, startedOn: undefined })
    expect(planned).toMatchObject({ status: 'planned', startedOn: '', endedOn: '' })
    const ended = draftForEdit({ ...source, active: false, endedOn: '2026-12-10' })
    expect(ended).toMatchObject({ status: 'ended', startedOn: '2026-11-23', endedOn: '2026-12-10' })
  })
})

describe('validateRoutineEdit', () => {
  it('aplica las reglas de nombre, días y prescripción de una rutina nueva', () => {
    const days = [
      { label: 'A', items: [{ ...bench, sets: { min: 5, max: 3 } }] },
      { label: 'a', items: [] },
    ]
    expect(validateRoutineEdit(edit({ name: ' ', days }))).toEqual({
      name: 'required',
      dayLabels: { 1: 'duplicate' },
      items: { 0: { 0: { sets: 'inverted' } } },
    })
    expect(validateRoutineEdit(edit({ days: [{ label: 'A', items: [{ kind: 'note', name: 'Elongar', load: { type: 'none' } }] }] }))).toEqual({
      days: 'needs-exercise',
    })
  })

  it('una nota en blanco necesita su texto: el error va por día y posición', () => {
    const note = (name: string): DraftItem => ({ kind: 'note', name, load: { type: 'none' } })
    const days = [
      { label: 'A', items: [bench, note('Elongar')] },
      { label: 'B', items: [note('  '), bench] },
    ]
    expect(validateRoutineEdit(edit({ days }))).toEqual({ noteTexts: { 1: { 0: 'required' } } })
  })

  it('una planificada no mira las fechas', () => {
    expect(validateRoutineEdit(edit({ status: 'planned', startedOn: '', endedOn: 'x' }))).toEqual({})
  })

  it('una activa necesita una fecha de inicio válida y no mira la de fin', () => {
    expect(validateRoutineEdit(edit({ startedOn: '' }))).toEqual({ startedOn: 'required' })
    expect(validateRoutineEdit(edit({ startedOn: '2026-02-30' }))).toEqual({ startedOn: 'required' })
    expect(validateRoutineEdit(edit({ endedOn: '2026-01-01' }))).toEqual({})
  })

  it('una finalizada necesita las dos fechas válidas', () => {
    const ended = (startedOn: string, endedOn: string) => validateRoutineEdit(edit({ status: 'ended', startedOn, endedOn }))
    expect(ended('2026-11-23', '2026-12-10')).toEqual({})
    expect(ended('', '')).toEqual({ startedOn: 'required', endedOn: 'required' })
    expect(ended('2026-11-23', '2026-13-01')).toEqual({ endedOn: 'required' })
  })

  it('en una finalizada la fecha de fin es mayor o igual a la de inicio', () => {
    const ended = (endedOn: string) => validateRoutineEdit(edit({ status: 'ended', startedOn: '2026-11-23', endedOn }))
    expect(ended('2026-11-22')).toEqual({ endedOn: 'before-start' })
    expect(ended('2026-11-23')).toEqual({})
  })
})
