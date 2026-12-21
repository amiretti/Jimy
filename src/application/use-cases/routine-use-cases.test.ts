import { describe, expect, it, vi } from 'vitest'
import type { Routine } from '@domain/routine/routine'
import { newRoutineDraft, type RoutineDraft } from '@domain/routine/routine-draft'
import { draftForEdit, type RoutineEdit } from '@domain/routine/routine-edit'
import { newExerciseDraft, type Exercise } from '@domain/catalog/exercise'
import type { ExerciseCatalog, RoutineRepository } from '../ports/ports'
import {
  createRoutineUseCases,
  ExerciseNotEditableError,
  ExerciseNotPublishableError,
  InvalidExerciseDraftError,
  InvalidRoutineDraftError,
} from './routine-use-cases'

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
    nextNumber: async () => list.length + 1,
    create: async () => 'nueva',
    update: async () => {},
    delete: async () => {},
    restore: async () => {},
    listDeleted: async () => [],
  }
}

const bench: Exercise = {
  id: 'e1',
  name: 'Press de banco plano',
  slug: 'press-de-banco-plano',
  aliases: [],
  muscleGroups: [],
  defaultLoadType: 'kg',
}

function useCases(list: Routine[] = [], over: Partial<RoutineRepository> = {}, catalog: Partial<ExerciseCatalog> = {}) {
  const routines = { ...repo(list), ...over }
  return {
    routines,
    ...createRoutineUseCases({
      routines,
      catalog: {
        search: async () => [bench],
        create: async () => bench,
        listMine: async () => [],
        getMine: async () => null,
        update: async () => null,
        delete: async () => false,
        listToPublish: async () => [],
        publish: async () => false,
        ...catalog,
      },
      today: () => '2026-12-14',
    }),
  }
}

const valid = (): RoutineDraft => ({
  ...newRoutineDraft(2, '2026-12-14'),
  days: [{ label: 'A', items: [{ exerciseId: 'e1', name: 'Press de banco plano', load: { type: 'kg' } }] }],
})

describe('createRoutineUseCases', () => {
  it('lista las rutinas con la activa primero', async () => {
    const { listRoutines } = useCases([
      routine(1, { startedOn: '2026-10-01', endedOn: '2026-11-23' }),
      routine(2, { active: true, startedOn: '2026-11-23' }),
    ])
    expect((await listRoutines()).map((r) => r.number)).toEqual([2, 1])
  })

  it('trae el detalle de una rutina, o null si no existe', async () => {
    const { getRoutine } = useCases([routine(1)])
    expect((await getRoutine('r1'))?.name).toBe('Rutina #1')
    expect(await getRoutine('otra')).toBeNull()
  })

  it('arma una rutina nueva con el número que sigue y la fecha de hoy', async () => {
    const draft = await useCases([routine(1)]).newRoutineDraft()
    expect(draft).toEqual(newRoutineDraft(2, '2026-12-14'))
  })

  it('arma una rutina nueva a partir de una existente', async () => {
    const source = routine(1, { trainer: 'Ana' })
    const draft = await useCases([source]).newRoutineDraft('r1')
    expect(draft.name).toBe('Rutina #2')
    expect(draft.trainer).toBe('Ana')
  })

  it('si la rutina de base no existe, arma una en blanco', async () => {
    expect(await useCases([routine(1)]).newRoutineDraft('otra')).toEqual(newRoutineDraft(2, '2026-12-14'))
  })

  it('guarda una rutina válida y devuelve su id', async () => {
    const create = vi.fn(async () => 'nueva')
    const draft = valid()
    expect(await useCases([], { create }).createRoutine(draft)).toBe('nueva')
    expect(create).toHaveBeenCalledWith(draft)
  })

  it('no guarda una rutina inválida y devuelve los errores por campo', async () => {
    const create = vi.fn(async () => 'nueva')
    const error = await useCases([], { create })
      .createRoutine({ ...valid(), name: ' ', days: [] })
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(InvalidRoutineDraftError)
    expect((error as InvalidRoutineDraftError).errors).toEqual({ name: 'required', days: 'needs-exercise' })
    expect(create).not.toHaveBeenCalled()
  })

  it('activa una rutina y devuelve cómo quedó', async () => {
    const list = [routine(1, { active: true, startedOn: '2026-11-01' }), routine(2)]
    const activate = vi.fn(async (id: string) => {
      list[0] = { ...list[0]!, active: false, endedOn: '2026-12-15' }
      list[1] = { ...list[1]!, active: id === 'r2', startedOn: '2026-12-15' }
    })
    const activated = await useCases(list, { activate }).activateRoutine('r2')
    expect(activate).toHaveBeenCalledWith('r2')
    expect(activated).toMatchObject({ id: 'r2', active: true, startedOn: '2026-12-15' })
  })

  it('elimina una rutina por su id', async () => {
    const remove = vi.fn(async () => {})
    await useCases([routine(1)], { delete: remove }).deleteRoutine('r1')
    expect(remove).toHaveBeenCalledWith('r1')
  })

  it('si no se puede eliminar, el error llega a quien la eliminó', async () => {
    const remove = vi.fn(async () => Promise.reject(new Error('es la activa')))
    await expect(useCases([routine(1)], { delete: remove }).deleteRoutine('r1')).rejects.toThrow('es la activa')
  })

  it('restaura una rutina eliminada por su id', async () => {
    const restore = vi.fn(async () => {})
    await useCases([], { restore }).restoreRoutine('r1')
    expect(restore).toHaveBeenCalledWith('r1')
  })

  it('lista las eliminadas de la eliminada más recientemente a la más vieja', async () => {
    const listDeleted = async () => [
      routine(1, { deletedAt: '2026-12-01T10:00:00+00:00' }),
      routine(3, { deletedAt: '2026-12-16T09:00:00+00:00' }),
      routine(2, { deletedAt: '2026-12-10T22:30:00+00:00' }),
    ]
    const deleted = await useCases([], { listDeleted }).listDeletedRoutines()
    expect(deleted.map((r) => r.number)).toEqual([3, 2, 1])
  })

  it('arma el borrador para modificar una rutina, o null si no existe', async () => {
    const source = routine(1, { active: true, startedOn: '2026-11-23' })
    const { editRoutineDraft } = useCases([source])
    expect(await editRoutineDraft('r1')).toEqual(draftForEdit(source))
    expect(await editRoutineDraft('otra')).toBeNull()
  })

  it('guarda una rutina modificada válida', async () => {
    const update = vi.fn(async () => {})
    const edit: RoutineEdit = { ...draftForEdit(routine(1)), days: valid().days }
    await useCases([], { update }).updateRoutine('r1', edit)
    expect(update).toHaveBeenCalledWith('r1', edit)
  })

  it('no guarda una rutina modificada inválida y devuelve los errores por campo', async () => {
    const update = vi.fn(async () => {})
    const edit: RoutineEdit = { ...draftForEdit(routine(1)), status: 'ended', startedOn: '2026-11-23', endedOn: '2026-11-01' }
    const error = await useCases([], { update })
      .updateRoutine('r1', edit)
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(InvalidRoutineDraftError)
    expect((error as InvalidRoutineDraftError).errors).toEqual({ days: 'needs-exercise', endedOn: 'before-start' })
    expect(update).not.toHaveBeenCalled()
  })

  it('busca ejercicios en el catálogo y no consulta con una búsqueda vacía', async () => {
    const search = vi.fn(async () => [bench])
    const { searchExercises } = useCases([], {}, { search })
    expect(await searchExercises('  banco ')).toEqual([bench])
    expect(search).toHaveBeenCalledWith('banco')
    expect(await searchExercises('   ')).toEqual([])
    expect(search).toHaveBeenCalledTimes(1)
  })

  it('crea un ejercicio propio con los datos limpios y devuelve el ejercicio creado', async () => {
    const create = vi.fn(async () => bench)
    const created = await useCases([], {}, { create }).createExercise({
      name: '  Remo con banda ',
      muscleGroups: [' espalda', '', 'Espalda', 'bíceps '],
      equipment: ' banda ',
      defaultLoadType: 'band',
    })
    expect(created).toBe(bench)
    expect(create).toHaveBeenCalledWith({
      name: 'Remo con banda',
      muscleGroups: ['espalda', 'bíceps'],
      equipment: 'banda',
      defaultLoadType: 'band',
    })
  })

  it('no crea un ejercicio inválido y devuelve los errores por campo', async () => {
    const create = vi.fn(async () => bench)
    const error = await useCases([], {}, { create })
      .createExercise(newExerciseDraft('   '))
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(InvalidExerciseDraftError)
    expect((error as InvalidExerciseDraftError).errors).toEqual({ name: 'required' })
    expect(create).not.toHaveBeenCalled()
  })

  it('trae uno de mis ejercicios para modificarlo, o null si no es mío o no existe', async () => {
    const own = { ...bench, published: false }
    const getMine = vi.fn(async (id: string) => (id === 'e1' ? own : null))
    const { getMyExercise } = useCases([], {}, { getMine })
    expect(await getMyExercise('e1')).toBe(own)
    expect(await getMyExercise('otro')).toBeNull()
  })

  it('modifica un ejercicio propio con los datos limpios y devuelve cómo quedó', async () => {
    const updated = { ...bench, name: 'Remo con banda', published: false }
    const update = vi.fn(async () => updated)
    const result = await useCases([], {}, { update }).updateExercise('e1', {
      name: '  Remo con banda ',
      muscleGroups: [' espalda', '', 'Espalda', 'bíceps '],
      equipment: ' banda ',
      defaultLoadType: 'band',
    })
    expect(result).toBe(updated)
    expect(update).toHaveBeenCalledWith('e1', {
      name: 'Remo con banda',
      muscleGroups: ['espalda', 'bíceps'],
      equipment: 'banda',
      defaultLoadType: 'band',
    })
  })

  it('no modifica un ejercicio con datos inválidos y devuelve los errores por campo', async () => {
    const update = vi.fn(async () => null)
    const error = await useCases([], {}, { update })
      .updateExercise('e1', newExerciseDraft('   '))
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(InvalidExerciseDraftError)
    expect((error as InvalidExerciseDraftError).errors).toEqual({ name: 'required' })
    expect(update).not.toHaveBeenCalled()
  })

  it('si la base no lo deja modificar (publicado o ajeno), lo dice con su propio error', async () => {
    const error = await useCases([], {}, { update: async () => null })
      .updateExercise('e1', newExerciseDraft('Remo con banda'))
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ExerciseNotEditableError)
  })

  it('elimina un ejercicio propio', async () => {
    const remove = vi.fn(async () => true)
    await useCases([], {}, { delete: remove }).deleteExercise('e1')
    expect(remove).toHaveBeenCalledWith('e1')
  })

  it('si la base no lo deja eliminar (publicado, ajeno o ya eliminado), lo dice con su propio error', async () => {
    const error = await useCases([], {}, { delete: async () => false })
      .deleteExercise('e1')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ExerciseNotEditableError)
  })

  it('los ejercicios para publicar vienen ordenados por nombre', async () => {
    const listToPublish = vi.fn(async () => [{ ...bench, id: 'b', name: 'Remo' }, { ...bench, id: 'a', name: 'abducción' }])
    const pending = await useCases([], {}, { listToPublish }).listExercisesToPublish()
    expect(pending.map((e) => e.name)).toEqual(['abducción', 'Remo'])
  })

  it('publica un ejercicio', async () => {
    const publish = vi.fn(async () => true)
    await useCases([], {}, { publish }).publishExercise('e1')
    expect(publish).toHaveBeenCalledWith('e1')
  })

  it('si no se pudo publicar (ya publicado o eliminado), lo dice con su propio error', async () => {
    const error = await useCases([], {}, { publish: async () => false })
      .publishExercise('e1')
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ExerciseNotPublishableError)
  })

  it('mis ejercicios vienen ordenados por nombre', async () => {
    const own = (name: string, published: boolean) => ({ ...bench, id: name, name, published })
    const listMine = vi.fn(async () => [own('Remo Gironda', true), own('curl martillo', false), own('Abducción', false)])
    const mine = await useCases([], {}, { listMine }).listMyExercises()
    expect(mine.map((e) => [e.name, e.published])).toEqual([
      ['Abducción', false],
      ['curl martillo', false],
      ['Remo Gironda', true],
    ])
  })
})
