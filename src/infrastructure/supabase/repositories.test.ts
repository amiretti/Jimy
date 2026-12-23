import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseAuth, createSupabaseCatalog, createSupabaseRoutines, createSupabaseSessions } from './repositories'
import type { ExerciseRow, RoutineRow } from './mappers'

afterEach(() => {
  vi.useRealTimers()
})

describe('createSupabaseRoutines', () => {
  it('activar manda la fecha local del usuario, no la del servidor', async () => {
    // 23:30 del 13/12 en el huso del test: en UTC ya puede ser 14/12.
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 13, 23, 30))
    const rpc = vi.fn(async () => ({ data: null, error: null }))
    const routines = createSupabaseRoutines({ rpc } as unknown as SupabaseClient)

    await routines.activate('r1')

    expect(rpc).toHaveBeenCalledWith('activate_routine', { p_routine_id: 'r1', p_on: '2026-12-13' })
  })

  it('el número que sigue lo calcula la base', async () => {
    const rpc = vi.fn(async () => ({ data: 4, error: null }))
    expect(await createSupabaseRoutines({ rpc } as unknown as SupabaseClient).nextNumber()).toBe(4)
    expect(rpc).toHaveBeenCalledWith('next_routine_number')
  })

  it('crear manda la rutina con sus días y ejercicios en una sola llamada', async () => {
    const rpc = vi.fn(async () => ({ data: 'nueva', error: null }))
    const id = await createSupabaseRoutines({ rpc } as unknown as SupabaseClient).create({
      name: 'Rutina #2',
      trainer: 'Ana',
      goal: '',
      notes: 'Descanso 90 s',
      active: true,
      startedOn: '2026-12-14',
      days: [
        {
          label: 'A',
          items: [
            {
              exerciseId: 'e1',
              name: 'Press de banco plano',
              sets: { min: 4, max: 4 },
              reps: { min: 8, max: 10 },
              load: { type: 'kg', min: 40, max: 45 },
              warmup: { sets: 1, reps: 10 },
              notes: 'Bajar lento',
            },
            { exerciseId: 'e2', name: 'Plancha', durationS: { min: 30, max: 45 }, load: { type: 'band', label: 'violeta' } },
          ],
        },
        { label: 'B', items: [] },
      ],
    })

    expect(id).toBe('nueva')
    expect(rpc).toHaveBeenCalledWith('create_routine', {
      p_routine: {
        name: 'Rutina #2',
        trainer: 'Ana',
        goal: '',
        notes: 'Descanso 90 s',
        days: [
          {
            label: 'A',
            items: [
              {
                exercise_id: 'e1',
                sets_min: 4,
                sets_max: 4,
                reps_min: 8,
                reps_max: 10,
                duration_min_s: null,
                duration_max_s: null,
                load_type: 'kg',
                load_min: 40,
                load_max: 45,
                load_label: null,
                warmup_sets: 1,
                warmup_reps: 10,
                notes: 'Bajar lento',
              },
              {
                exercise_id: 'e2',
                sets_min: null,
                sets_max: null,
                reps_min: null,
                reps_max: null,
                duration_min_s: 30,
                duration_max_s: 45,
                load_type: 'band',
                load_min: null,
                load_max: null,
                load_label: 'violeta',
                warmup_sets: null,
                warmup_reps: null,
                notes: null,
              },
            ],
          },
          { label: 'B', items: [] },
        ],
      },
      p_active: true,
      p_started_on: '2026-12-14',
    })
  })

  it('una rutina planificada no manda fecha de inicio, aunque el campo quede vacío', async () => {
    const rpc = vi.fn(async () => ({ data: 'nueva', error: null }))
    await createSupabaseRoutines({ rpc } as unknown as SupabaseClient).create({
      name: 'Rutina #2',
      trainer: '',
      goal: '',
      notes: '',
      active: false,
      startedOn: '',
      days: [{ label: 'A', items: [{ exerciseId: 'e1', name: 'Press de banco plano', load: { type: 'kg' } }] }],
    })
    expect(rpc).toHaveBeenCalledWith('create_routine', expect.objectContaining({ p_active: false, p_started_on: null }))
  })

  it('modificar manda la rutina entera con los ids, las notas y los datos que el editor no muestra', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }))
    await createSupabaseRoutines({ rpc } as unknown as SupabaseClient).update('r1', {
      status: 'active',
      name: 'Rutina noviembre',
      trainer: 'Ana',
      goal: '',
      notes: '',
      startedOn: '2026-11-23',
      endedOn: '2026-12-01',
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
              load: { type: 'kg', min: 40 },
              warmup: { sets: 1, reps: 10 },
              perSide: true,
              variants: 3,
            },
          ],
        },
        { label: 'B', items: [{ exerciseId: 'e2', name: 'Plancha', durationS: { min: 30, max: 45 }, load: { type: 'time' } }] },
      ],
    })

    const empty = {
      superset_group: null,
      sets_min: null,
      sets_max: null,
      reps_min: null,
      reps_max: null,
      duration_min_s: null,
      duration_max_s: null,
      load_min: null,
      load_max: null,
      load_label: null,
      warmup_sets: null,
      warmup_reps: null,
      per_side: false,
      variants: null,
      notes: null,
    }
    expect(rpc).toHaveBeenCalledWith('update_routine', {
      p_routine_id: 'r1',
      p_routine: {
        name: 'Rutina noviembre',
        trainer: 'Ana',
        goal: '',
        notes: '',
        // Una activa no tiene fecha de fin, aunque el borrador traiga una.
        started_on: '2026-11-23',
        ended_on: null,
        days: [
          {
            id: 'd1',
            label: 'A',
            items: [
              { ...empty, id: 'i1', kind: 'note', exercise_id: null, name: 'Elongar', load_type: 'none' },
              {
                ...empty,
                id: 'i2',
                kind: 'exercise',
                exercise_id: 'e1',
                name: 'Press plano (barra)',
                superset_group: 2,
                sets_min: 4,
                sets_max: 4,
                load_type: 'kg',
                load_min: 40,
                warmup_sets: 1,
                warmup_reps: 10,
                per_side: true,
                variants: 3,
              },
            ],
          },
          {
            id: null,
            label: 'B',
            items: [
              {
                ...empty,
                id: null,
                kind: 'exercise',
                exercise_id: 'e2',
                name: 'Plancha',
                duration_min_s: 30,
                duration_max_s: 45,
                load_type: 'time',
              },
            ],
          },
        ],
      },
    })
  })

  it('modificar manda las fechas que corresponden al estado: ninguna en una planificada, las dos en una finalizada', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }))
    const routines = createSupabaseRoutines({ rpc } as unknown as SupabaseClient)
    const edit = { name: 'R', trainer: '', goal: '', notes: '', startedOn: '2026-11-23', endedOn: '2026-12-01', days: [] }

    await routines.update('r1', { ...edit, status: 'planned' })
    expect(rpc).toHaveBeenLastCalledWith(
      'update_routine',
      expect.objectContaining({ p_routine: expect.objectContaining({ started_on: null, ended_on: null }) }),
    )
    await routines.update('r1', { ...edit, status: 'ended' })
    expect(rpc).toHaveBeenLastCalledWith(
      'update_routine',
      expect.objectContaining({ p_routine: expect.objectContaining({ started_on: '2026-11-23', ended_on: '2026-12-01' }) }),
    )
  })

  it('cada lectura de rutinas deja afuera los días y los ítems archivados, sin perder la rutina', async () => {
    const read = async (query: (routines: ReturnType<typeof createSupabaseRoutines>) => Promise<unknown>, data: unknown) => {
      const { db, calls } = fakeQuery({ data, error: null })
      await query(createSupabaseRoutines(db))
      expect(calls).toContainEqual(['is', 'routine_days.archived_at', null])
      expect(calls).toContainEqual(['is', 'routine_days.routine_items.archived_at', null])
      // Con !inner, una rutina sin días visibles desaparecería.
      expect(JSON.stringify(calls)).not.toContain('!inner')
    }
    await read((r) => r.getActive(), row)
    await read((r) => r.list(), [row])
    await read((r) => r.get(ROUTINE_ID), row)
  })

  it('duplicar trae la copia sin días ni ítems archivados', async () => {
    const { db, calls } = fakeQuery({ data: row, error: null })
    const rpc = vi.fn(async () => ({ data: 'copia', error: null }))
    await createSupabaseRoutines(Object.assign(db, { rpc })).duplicate('r1', 'Copia')
    expect(calls).toContainEqual(['eq', 'id', 'copia'])
    expect(calls).toContainEqual(['is', 'routine_days.archived_at', null])
    expect(calls).toContainEqual(['is', 'routine_days.routine_items.archived_at', null])
  })

  it('el listado excluye las rutinas eliminadas y las mapea', async () => {
    const { db, calls } = fakeQuery({ data: [row], error: null })
    const list = await createSupabaseRoutines(db).list()

    expect(calls).toContainEqual(['from', 'routines'])
    expect(calls).toContainEqual(['is', 'deleted_at', null])
    expect(list.map((r) => r.name)).toEqual(['Rutina #1'])
  })

  it('el detalle excluye las eliminadas y devuelve null si no la encuentra', async () => {
    const { db, calls } = fakeQuery({ data: null, error: null })
    expect(await createSupabaseRoutines(db).get(ROUTINE_ID)).toBeNull()
    expect(calls).toContainEqual(['eq', 'id', ROUTINE_ID])
    expect(calls).toContainEqual(['is', 'deleted_at', null])
  })

  it('eliminar y restaurar los hace la base, por id', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }))
    const routines = createSupabaseRoutines({ rpc } as unknown as SupabaseClient)

    await routines.delete('r1')
    expect(rpc).toHaveBeenLastCalledWith('delete_routine', { p_routine_id: 'r1' })
    await routines.restore('r1')
    expect(rpc).toHaveBeenLastCalledWith('restore_routine', { p_routine_id: 'r1' })
  })

  it('si la base rechaza eliminar (por ejemplo, la activa), el error sube', async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: '23514', message: 'la rutina activa no se puede eliminar' } }))
    await expect(createSupabaseRoutines({ rpc } as unknown as SupabaseClient).delete('r1')).rejects.toThrow()
  })

  it('las eliminadas traen solo las que tienen fecha de eliminación, sin días ni ítems archivados', async () => {
    const { db, calls } = fakeQuery({ data: [{ ...row, deleted_at: '2026-12-16T12:00:00+00:00' }], error: null })
    const deleted = await createSupabaseRoutines(db).listDeleted()

    expect(calls).toContainEqual(['from', 'routines'])
    expect(calls).toContainEqual(['not', 'deleted_at', 'is', null])
    expect(calls).not.toContainEqual(['is', 'deleted_at', null])
    expect(calls).toContainEqual(['is', 'routine_days.archived_at', null])
    expect(calls).toContainEqual(['is', 'routine_days.routine_items.archived_at', null])
    expect(deleted.map((r) => [r.name, r.deletedAt])).toEqual([['Rutina #1', '2026-12-16T12:00:00+00:00']])
  })

  it('el detalle devuelve null sin consultar si el id no es un UUID', async () => {
    // Postgres rechaza un id mal formado con un error; para la app es una rutina que no existe.
    const { db, calls } = fakeQuery({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } })
    expect(await createSupabaseRoutines(db).get('abc')).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('createSupabaseCatalog', () => {
  const newDraft = { name: 'Remo con banda', muscleGroups: [], equipment: '', defaultLoadType: 'kg' } as const
  const exercise: ExerciseRow = {
    id: 'e9',
    name: 'Remo con banda',
    slug: 'remo-con-banda-u-0a1b2c3d',
    aliases: [],
    muscle_groups: ['espalda'],
    equipment: null,
    default_load_type: 'band',
    instructions: null,
  }

  it('crear un ejercicio es una sola llamada que devuelve el ejercicio creado, sin una segunda lectura', async () => {
    const { db, calls } = fakeQuery({ data: exercise, error: null })
    const rpc = vi.fn(async () => ({ data: exercise, error: null }))
    const created = await createSupabaseCatalog(Object.assign(db, { rpc })).create({
      name: 'Remo con banda',
      muscleGroups: ['espalda'],
      equipment: 'banda',
      defaultLoadType: 'band',
    })

    expect(rpc).toHaveBeenCalledWith('create_exercise', {
      p_exercise: { name: 'Remo con banda', muscle_groups: ['espalda'], equipment: 'banda', default_load_type: 'band' },
    })
    // Si una segunda lectura fallara después de crear, la app mostraría un error y reintentar lo duplicaría.
    expect(calls).toEqual([])
    expect(created).toEqual({
      id: 'e9',
      name: 'Remo con banda',
      slug: 'remo-con-banda-u-0a1b2c3d',
      aliases: [],
      muscleGroups: ['espalda'],
      equipment: undefined,
      defaultLoadType: 'band',
      instructions: undefined,
    })
  })

  it('sin equipamiento manda null', async () => {
    const { db } = fakeQuery({ data: exercise, error: null })
    const rpc = vi.fn(async () => ({ data: exercise, error: null }))
    await createSupabaseCatalog(Object.assign(db, { rpc })).create({
      name: 'Remo con banda',
      muscleGroups: [],
      equipment: '',
      defaultLoadType: 'kg',
    })
    expect(rpc).toHaveBeenCalledWith('create_exercise', {
      p_exercise: { name: 'Remo con banda', muscle_groups: [], equipment: null, default_load_type: 'kg' },
    })
  })

  it('si la base rechaza crear, el error sube y no lee nada', async () => {
    const { db, calls } = fakeQuery({ data: exercise, error: null })
    const rpc = vi.fn(async () => ({ data: null, error: { code: '23502', message: 'create_exercise: an exercise needs a name' } }))
    await expect(
      createSupabaseCatalog(Object.assign(db, { rpc })).create({ name: ' ', muscleGroups: [], equipment: '', defaultLoadType: 'kg' }),
    ).rejects.toThrow('an exercise needs a name')
    expect(calls).toEqual([])
  })

  /** Sesión de `userId` (o ninguna) para el fake. */
  const signedIn = (userId: string | null) => ({
    getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }),
  })

  it('mis ejercicios trae solo los creados por el usuario y sin eliminar, con su estado de publicación', async () => {
    // Al admin las políticas le dejan leer todos: sin filtrar por autor vería los de todos los usuarios.
    const { db, calls } = fakeQuery({
      data: [
        { ...exercise, published_at: null },
        { ...exercise, id: 'e10', name: 'Curl martillo', published_at: '2026-12-17T10:00:00+00:00' },
      ],
      error: null,
    })
    const mine = await createSupabaseCatalog(Object.assign(db, { auth: signedIn('u1') })).listMine()

    expect(calls).toContainEqual(['from', 'exercises'])
    expect(calls).toContainEqual(['eq', 'created_by', 'u1'])
    expect(calls).toContainEqual(['is', 'deleted_at', null])
    const select = calls.find(([method]) => method === 'select')?.[1] as string
    expect(select).toContain('published_at')
    expect(mine.map((e) => [e.id, e.name, e.published])).toEqual([
      ['e9', 'Remo con banda', false],
      ['e10', 'Curl martillo', true],
    ])
    expect(mine[0]).toEqual({
      id: 'e9',
      name: 'Remo con banda',
      slug: 'remo-con-banda-u-0a1b2c3d',
      aliases: [],
      muscleGroups: ['espalda'],
      equipment: undefined,
      defaultLoadType: 'band',
      instructions: undefined,
      published: false,
    })
  })

  it('si la base falla al listar mis ejercicios, el error sube', async () => {
    const { db } = fakeQuery({ data: null, error: { code: '42501', message: 'permission denied for table exercises' } })
    await expect(createSupabaseCatalog(Object.assign(db, { auth: signedIn('u1') })).listMine()).rejects.toThrow('permission denied')
  })

  it('mis ejercicios sin sesión falla sin consultar', async () => {
    const { db, calls } = fakeQuery({ data: [], error: null })
    await expect(createSupabaseCatalog(Object.assign(db, { auth: signedIn(null) })).listMine()).rejects.toThrow()
    expect(calls).toEqual([])
  })

  const EXERCISE_ID = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'

  it('uno de mis ejercicios se busca por id, entre los creados por el usuario y sin eliminar', async () => {
    const { db, calls } = fakeQuery({ data: { ...exercise, id: EXERCISE_ID, published_at: null }, error: null })
    const mine = await createSupabaseCatalog(Object.assign(db, { auth: signedIn('u1') })).getMine(EXERCISE_ID)

    expect(calls).toContainEqual(['from', 'exercises'])
    expect(calls).toContainEqual(['eq', 'id', EXERCISE_ID])
    expect(calls).toContainEqual(['eq', 'created_by', 'u1'])
    expect(calls).toContainEqual(['is', 'deleted_at', null])
    expect(calls).toContainEqual(['maybeSingle'])
    expect(calls.find(([method]) => method === 'select')?.[1]).toContain('published_at')
    expect(mine).toEqual(expect.objectContaining({ id: EXERCISE_ID, name: 'Remo con banda', published: false }))
  })

  it('si no es mío, no existe o el id no es un UUID, no hay ejercicio', async () => {
    const { db } = fakeQuery({ data: null, error: null })
    expect(await createSupabaseCatalog(Object.assign(db, { auth: signedIn('u1') })).getMine(EXERCISE_ID)).toBeNull()

    const bad = fakeQuery({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } })
    expect(await createSupabaseCatalog(Object.assign(bad.db, { auth: signedIn('u1') })).getMine('abc')).toBeNull()
    expect(bad.calls).toEqual([])
  })

  it('modificar manda solo los datos editables, sin el slug, y devuelve cómo quedó', async () => {
    const { db, calls } = fakeQuery({
      data: { ...exercise, id: EXERCISE_ID, name: 'Remo con banda en polea', equipment: 'polea', published_at: null },
      error: null,
    })
    const updated = await createSupabaseCatalog(db).update(EXERCISE_ID, {
      name: 'Remo con banda en polea',
      muscleGroups: ['espalda', 'bíceps'],
      equipment: 'polea',
      defaultLoadType: 'kg',
    })

    expect(calls).toContainEqual(['from', 'exercises'])
    expect(calls).toContainEqual([
      'update',
      { name: 'Remo con banda en polea', muscle_groups: ['espalda', 'bíceps'], equipment: 'polea', default_load_type: 'kg' },
    ])
    expect(calls).toContainEqual(['eq', 'id', EXERCISE_ID])
    // Uno eliminado en otra pestaña mientras se editaba no se modifica: deja de estar en Mis ejercicios.
    expect(calls).toContainEqual(['is', 'deleted_at', null])
    expect(calls.find(([method]) => method === 'select')?.[1]).toContain('published_at')
    expect(updated).toEqual(
      expect.objectContaining({ id: EXERCISE_ID, name: 'Remo con banda en polea', equipment: 'polea', published: false }),
    )
  })

  it('modificar sin equipamiento manda null', async () => {
    const { db, calls } = fakeQuery({ data: { ...exercise, id: EXERCISE_ID, published_at: null }, error: null })
    await createSupabaseCatalog(db).update(EXERCISE_ID, { name: 'Remo', muscleGroups: [], equipment: '', defaultLoadType: 'band' })
    expect(calls).toContainEqual(['update', { name: 'Remo', muscle_groups: [], equipment: null, default_load_type: 'band' }])
  })

  it('si las políticas no lo dejan modificar (publicado o ajeno), no cambia ninguna fila y no hay ejercicio', async () => {
    // Con RLS, el update no ve la fila: 0 filas, sin error. Con maybeSingle eso llega como null, no como PGRST116.
    const { db, calls } = fakeQuery({ data: null, error: null })
    const updated = await createSupabaseCatalog(db).update(EXERCISE_ID, newDraft)
    expect(updated).toBeNull()
    expect(calls).toContainEqual(['maybeSingle'])
    expect(calls).not.toContainEqual(['single'])
  })

  it('modificar con un id que no es un UUID no consulta y no hay ejercicio', async () => {
    const { db, calls } = fakeQuery({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } })
    expect(await createSupabaseCatalog(db).update('abc', newDraft)).toBeNull()
    expect(calls).toEqual([])
  })

  it('si la base falla al modificar, el error sube', async () => {
    const { db } = fakeQuery({ data: null, error: { code: '23514', message: 'new row violates check constraint' } })
    await expect(createSupabaseCatalog(db).update(EXERCISE_ID, newDraft)).rejects.toThrow('violates check constraint')
  })

  it('eliminar completa deleted_at y no borra la fila', async () => {
    const { db, calls } = fakeQuery({ data: { id: EXERCISE_ID }, error: null })
    expect(await createSupabaseCatalog(db).delete(EXERCISE_ID)).toBe(true)
    expect(calls).toContainEqual(['from', 'exercises'])
    expect(calls).toContainEqual(['update', { deleted_at: expect.any(String) as string }])
    expect(calls).toContainEqual(['eq', 'id', EXERCISE_ID])
    // Uno ya eliminado (en otra pestaña) no cambia: conserva la fecha en que se eliminó.
    expect(calls).toContainEqual(['is', 'deleted_at', null])
    expect(calls).toContainEqual(['maybeSingle'])
    expect(calls.map(([method]) => method)).not.toContain('delete')
  })

  it('si las políticas no lo dejan eliminar (publicado, ajeno o ya eliminado), no cambia ninguna fila', async () => {
    const { db } = fakeQuery({ data: null, error: null })
    expect(await createSupabaseCatalog(db).delete(EXERCISE_ID)).toBe(false)
  })

  it('eliminar con un id que no es un UUID no consulta', async () => {
    const { db, calls } = fakeQuery({ data: null, error: null })
    expect(await createSupabaseCatalog(db).delete('abc')).toBe(false)
    expect(calls).toEqual([])
  })

  it('si la base falla al eliminar, el error sube', async () => {
    const { db } = fakeQuery({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } })
    await expect(createSupabaseCatalog(db).delete(EXERCISE_ID)).rejects.toThrow('statement timeout')
  })

  it('los ejercicios para publicar son los sin publicar ni eliminar, de todos los usuarios', async () => {
    const { db, calls } = fakeQuery({ data: [{ ...exercise, published_at: null }], error: null })
    const pending = await createSupabaseCatalog(db).listToPublish()

    expect(calls).toContainEqual(['from', 'exercises'])
    expect(calls).toContainEqual(['is', 'published_at', null])
    expect(calls).toContainEqual(['is', 'deleted_at', null])
    // Sin filtro por autor: al admin las políticas le dejan leer los de todos.
    expect(calls.some(([method, column]) => method === 'eq' && column === 'created_by')).toBe(false)
    expect(pending.map((e) => [e.id, e.name])).toEqual([['e9', 'Remo con banda']])
  })

  it('si la base falla al listar los ejercicios para publicar, el error sube', async () => {
    const { db } = fakeQuery({ data: null, error: { code: '42501', message: 'permission denied for table exercises' } })
    await expect(createSupabaseCatalog(db).listToPublish()).rejects.toThrow('permission denied')
  })

  it('publicar completa published_at de uno sin publicar ni eliminar', async () => {
    const { db, calls } = fakeQuery({ data: { id: EXERCISE_ID }, error: null })
    expect(await createSupabaseCatalog(db).publish(EXERCISE_ID)).toBe(true)
    expect(calls).toContainEqual(['from', 'exercises'])
    expect(calls).toContainEqual(['update', { published_at: expect.any(String) as string }])
    expect(calls).toContainEqual(['eq', 'id', EXERCISE_ID])
    // Uno ya publicado conserva su fecha; uno eliminado no se publica.
    expect(calls).toContainEqual(['is', 'published_at', null])
    expect(calls).toContainEqual(['is', 'deleted_at', null])
    expect(calls).toContainEqual(['maybeSingle'])
  })

  it('si no se pudo publicar (ya publicado, eliminado o sin permiso), no cambia ninguna fila', async () => {
    const { db } = fakeQuery({ data: null, error: null })
    expect(await createSupabaseCatalog(db).publish(EXERCISE_ID)).toBe(false)
  })

  it('publicar con un id que no es un UUID no consulta', async () => {
    const { db, calls } = fakeQuery({ data: null, error: null })
    expect(await createSupabaseCatalog(db).publish('abc')).toBe(false)
    expect(calls).toEqual([])
  })

  it('si la base rechaza publicar (la RLS a quien no es admin), el error sube', async () => {
    const { db } = fakeQuery({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } })
    await expect(createSupabaseCatalog(db).publish(EXERCISE_ID)).rejects.toThrow('row-level security')
  })
})

describe('createSupabaseSessions', () => {
  it('quitar la resolución manual de un ítem borra su fila: vuelve a mandar el tilde automático', async () => {
    const { db, calls } = fakeQuery({ data: null, error: null })
    await createSupabaseSessions(db).clearItemStatus('s1', 'i1')
    expect(calls).toEqual([
      ['from', 'session_items'],
      ['delete'],
      ['eq', 'session_id', 's1'],
      ['eq', 'routine_item_id', 'i1'],
    ])
  })

  it('si la base falla al quitar la resolución, el error sube', async () => {
    const { db } = fakeQuery({ data: null, error: { code: '42501', message: 'permission denied for table session_items' } })
    await expect(createSupabaseSessions(db).clearItemStatus('s1', 'i1')).rejects.toThrow('permission denied')
  })
})

describe('createSupabaseAuth', () => {
  const withUser = (user: unknown) =>
    ({ auth: { getUser: async () => ({ data: { user }, error: null }) } }) as unknown as SupabaseClient

  it('el usuario es admin si su app_metadata dice role admin', async () => {
    const user = await createSupabaseAuth(withUser({ id: 'u1', app_metadata: { role: 'admin' }, user_metadata: {} })).currentUser()
    expect(user?.isAdmin).toBe(true)
  })

  it('sin el rol admin, el usuario no es admin', async () => {
    const auth = (appMetadata: unknown) =>
      createSupabaseAuth(withUser({ id: 'u1', app_metadata: appMetadata, user_metadata: { role: 'admin' } })).currentUser()
    // El rol que cuenta es el de app_metadata (lo pone el dashboard); user_metadata lo edita el propio usuario.
    expect((await auth({}))?.isAdmin).toBe(false)
    expect((await auth({ role: 'user' }))?.isAdmin).toBe(false)
    expect((await auth(undefined))?.isAdmin).toBe(false)
  })
})

const ROUTINE_ID = '6f1c2a4e-8b3d-4c5a-9e7f-0a1b2c3d4e5f'

const row: RoutineRow = {
  id: 'r1',
  number: 1,
  name: 'Rutina #1',
  started_on: null,
  ended_on: null,
  trainer: null,
  goal: null,
  notes: null,
  active: false,
  routine_days: [],
}

/** Query builder de Supabase que registra cada llamada y resuelve con `result`. */
function fakeQuery(result: { data: unknown; error: { code: string; message: string } | null }) {
  const calls: unknown[][] = []
  const builder: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  }
  for (const method of ['select', 'update', 'delete', 'eq', 'is', 'not', 'order', 'returns', 'maybeSingle', 'single']) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args])
      return builder
    }
  }
  const db = {
    from: (table: string) => {
      calls.push(['from', table])
      return builder
    },
  } as unknown as SupabaseClient
  return { db, calls }
}
