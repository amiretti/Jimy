import { describe, expect, it } from 'vitest'
import type { Routine } from '@domain/routine/routine'
import type { Session, SetLog } from '@domain/session/session'
import type { ItemStatus } from '@domain/session/progress'
import type { PerformanceRepository, RoutineRepository, SessionRepository } from '../ports/ports'
import { createSessionUseCases } from './session-use-cases'

const routine: Routine = {
  id: 'r1',
  name: 'Rutina noviembre',
  number: 1,
  startedOn: '2026-11-23',
  active: true,
  days: [
    {
      id: 'dA',
      label: 'A',
      position: 0,
      items: [
        { id: 'i1', position: 1, kind: 'exercise', exerciseId: 'quads', name: 'Cuádriceps', sets: { min: 4, max: 4 }, reps: { min: 10, max: 13 }, load: { type: 'kg', min: 25, max: 65 }, perSide: false },
        { id: 'i2', position: 2, kind: 'note', name: 'Foam + elongo', load: { type: 'none' }, perSide: false },
      ],
    },
    { id: 'dB', label: 'B', position: 1, items: [] },
  ],
}

/** Fakes en memoria: los casos de uso se testean sin Supabase. */
function fakes() {
  let session: Session | null = null
  const logs: SetLog[] = []
  const manual = new Map<string, ItemStatus | null>()
  const routines: RoutineRepository = {
    getActive: async () => routine,
    list: async () => [routine],
    get: async () => routine,
    duplicate: async () => routine,
    activate: async () => {},
    seedInitial: async () => {},
    nextNumber: async () => 2,
    create: async () => 'nueva',
    update: async () => {},
    delete: async () => {},
    restore: async () => {},
    listDeleted: async () => [],
  }
  const sessions: SessionRepository = {
    start: async (dayId) => (session = { id: 's1', routineDayId: dayId, startedAt: '2026-11-25T10:00:00Z' }),
    findOpen: async () => session,
    lastDayId: async () => 'dB',
    finish: async () => {},
    logSet: async (set) => {
      const saved = { ...set, id: `l${logs.length}`, loggedAt: '2026-11-25T10:05:00Z' }
      logs.push(saved)
      return saved
    },
    removeSet: async () => {},
    setLogs: async () => logs,
    setItemStatus: async (_s, itemId, status) => void manual.set(itemId, status),
    itemStatuses: async () => [...manual].map(([routineItemId, status]) => ({ routineItemId, status })),
    clearItemStatus: async (_s, itemId) => void manual.delete(itemId),
  }
  const performance: PerformanceRepository = {
    lastPerformances: async () => [],
    history: async () => [],
  }
  return createSessionUseCases({ routines, sessions, performance })
}

describe('casos de uso de sesión', () => {
  it('sugiere el día siguiente al último entrenado', async () => {
    const view = await fakes().loadToday()
    expect(view?.day.label).toBe('A')
    expect(view?.progress).toEqual({ resolved: 0, total: 2, percent: 0 })
  })

  it('el avance sube con el tilde automático y el manual', async () => {
    const uc = fakes()
    const session = await uc.startSession('dA')
    for (let n = 1; n <= 4; n++) {
      await uc.logSet({ sessionId: session.id, exerciseId: 'quads', setNumber: n, kind: 'work', reps: 10, load: 40 })
    }
    let view = await uc.loadToday()
    expect(view?.progress.percent).toBe(50)
    expect(view?.message).toBe('Último y a casa.')

    await uc.resolveItem(session.id, 'i2', 'done')
    view = await uc.loadToday()
    expect(view?.progress.percent).toBe(100)
    expect(view?.message).toBe('¡Rutina completa! Presente dado.')
  })

  it('la vista trae las resoluciones manuales, para poder volver a ellas', async () => {
    const uc = fakes()
    const session = await uc.startSession('dA')
    await uc.resolveItem(session.id, 'i1', 'skipped')
    await uc.resolveItem(session.id, 'i2', null)
    const view = await uc.loadToday()
    expect(view?.manual).toEqual(new Map([['i1', 'skipped'], ['i2', null]]))
  })

  it('volver a "sin resolución manual" devuelve el ítem al tilde automático', async () => {
    const uc = fakes()
    const session = await uc.startSession('dA')
    for (let n = 1; n <= 4; n++) {
      await uc.logSet({ sessionId: session.id, exerciseId: 'quads', setNumber: n, kind: 'work', reps: 10, load: 40 })
    }
    await uc.resolveItem(session.id, 'i1', 'skipped')
    expect((await uc.loadToday())?.statuses.get('i1')).toBe('skipped')

    await uc.restoreItemResolution(session.id, 'i1', undefined)
    const view = await uc.loadToday()
    expect(view?.manual.has('i1')).toBe(false)
    expect(view?.statuses.get('i1')).toBe('done')
  })

  it('volver a una resolución manual la guarda de nuevo, incluido el destildado explícito', async () => {
    const uc = fakes()
    const session = await uc.startSession('dA')
    await uc.restoreItemResolution(session.id, 'i2', 'skipped')
    expect((await uc.loadToday())?.manual.get('i2')).toBe('skipped')
    await uc.restoreItemResolution(session.id, 'i2', null)
    const view = await uc.loadToday()
    expect(view?.manual.has('i2')).toBe(true)
    expect(view?.manual.get('i2')).toBeNull()
  })
})
