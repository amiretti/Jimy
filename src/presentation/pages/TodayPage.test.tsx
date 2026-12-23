import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { TodayView } from '@application/use-cases/session-use-cases'
import type { RoutineDay } from '@domain/routine/routine'
import { ServicesProvider, type Services } from '../hooks/services'
import { TodayPage } from './TodayPage'

afterEach(cleanup)

const never = () => new Promise<never>(() => {})

function renderToday(session: Partial<Services['session']>) {
  return render(
    <ServicesProvider services={{ session } as unknown as Services}>
      <MemoryRouter>
        <TodayPage />
      </MemoryRouter>
    </ServicesProvider>,
  )
}

const day = (id: string, label: string, name: string): RoutineDay => ({
  id,
  label,
  position: label.charCodeAt(0),
  items: [{ id: `${id}-i1`, position: 1, kind: 'note', name, sets: {}, reps: {}, load: { type: 'none' }, perSide: false } as never],
})

const dayA = day('d1', 'A', 'Movilidad de hombros')
const dayB = day('d2', 'B', 'Foam roller')

const viewOf = (d: RoutineDay): TodayView => ({
  routine: { id: 'r1', name: 'Rutina de prueba', number: 1, startedOn: '2026-11-01', active: true, days: [dayA, dayB] },
  day: d,
  session: null,
  lastPerformances: new Map(),
  logs: [],
  statuses: new Map(),
  manual: new Map(),
  progress: { resolved: 0, total: 1, percent: 0 },
})

describe('TodayPage', () => {
  it('muestra el error en lugar de quedarse en "Cargando…"', async () => {
    renderToday({ loadToday: () => Promise.reject(new Error('relation "routines" does not exist')) })
    expect((await screen.findByRole('alert')).textContent).toContain('relation "routines" does not exist')
    expect(screen.getByRole('button', { name: 'Reintentar' })).toBeDefined()
  })

  it('mientras carga la rutina muestra un skeleton y lo anuncia', () => {
    renderToday({ loadToday: never })
    expect(screen.getByRole('status').textContent).toBe('Cargando tu rutina…')
  })

  it('al cambiar de día muestra un skeleton hasta que llega el día nuevo', async () => {
    renderToday({ loadToday: (id?: string) => (id === 'd2' ? never() : Promise.resolve(viewOf(dayA))) })
    expect(await screen.findByText('Movilidad de hombros')).toBeDefined()

    fireEvent.click(screen.getByRole('button', { name: 'Día B' }))

    expect(screen.getByRole('status').textContent).toBe('Cargando el día B…')
    expect(screen.getByRole('button', { name: 'Día B' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('Movilidad de hombros')).toBeNull()
  })

  it('mientras carga la rutina inicial lo indica en el botón y no admite otro toque', async () => {
    const seed = vi.fn(never)
    renderToday({ loadToday: () => Promise.resolve(null), seedInitialRoutine: seed })
    fireEvent.click(await screen.findByRole('button', { name: 'Cargar rutina inicial' }))

    const button = screen.getByRole('button', { name: 'Cargando rutina…' })
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(seed).toHaveBeenCalledTimes(1)
  })
})

describe('TodayPage: deshacer un swipe', () => {
  const ITEM = 'd1-i1'
  const NAME = 'Movilidad de hombros'

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 300 } as DOMRect)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const withSession = (manual: TodayView['manual'] = new Map()): TodayView => ({
    ...viewOf(dayA),
    session: { id: 's1', routineDayId: 'd1', startedAt: '2026-12-23T10:00:00Z' },
    manual,
  })

  function renderWithUndo(view: TodayView = withSession()) {
    const resolveItem = vi.fn(async () => {})
    const restoreItemResolution = vi.fn(async () => {})
    const startSession = vi.fn(async () => ({ id: 's9', routineDayId: 'd1', startedAt: '2026-12-23T10:00:00Z' }))
    renderToday({ loadToday: async () => view, resolveItem, restoreItemResolution, startSession })
    return { resolveItem, restoreItemResolution, startSession }
  }

  const pointer = (clientX: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX, clientY: 100 })

  async function swipe(dx: number) {
    const card = await screen.findByRole('article', { name: NAME })
    fireEvent.pointerDown(card, pointer(200))
    fireEvent.pointerMove(card, pointer(200 + Math.sign(dx) * 20))
    fireEvent.pointerMove(card, pointer(200 + dx))
    fireEvent.pointerUp(card, pointer(200 + dx))
  }

  const undoRegion = () => document.querySelector('.undo')!

  it('después de un swipe aparece "Deshacer" con lo que pasó, en una región que se anuncia', async () => {
    const { resolveItem } = renderWithUndo()
    await swipe(200)
    expect(resolveItem).toHaveBeenCalledWith('s1', ITEM, 'done')
    const button = await screen.findByRole('button', { name: 'Deshacer' })
    expect(undoRegion().getAttribute('aria-live')).toBe('polite')
    expect(undoRegion().contains(button)).toBe(true)
    expect(undoRegion().textContent).toContain(`«${NAME}» hecho.`)
  })

  it('a la izquierda dice que lo salteó', async () => {
    renderWithUndo()
    await swipe(-200)
    await screen.findByRole('button', { name: 'Deshacer' })
    expect(undoRegion().textContent).toContain(`«${NAME}» salteado.`)
  })

  it('"Deshacer" lo vuelve a la resolución manual que tenía y el foco va a su tilde', async () => {
    const { restoreItemResolution } = renderWithUndo(withSession(new Map([[ITEM, 'skipped']])))
    await swipe(200)
    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull())
    expect(restoreItemResolution).toHaveBeenCalledWith('s1', ITEM, 'skipped')
    const card = screen.getByRole('article', { name: NAME })
    await waitFor(() => expect(document.activeElement).toBe(within(card).getByRole('checkbox', { name: 'Hecho' })))
  })

  it('sin resolución manual previa, deshacer la quita (vuelve el tilde automático), también en una sesión recién empezada', async () => {
    const { restoreItemResolution, startSession } = renderWithUndo(viewOf(dayA))
    await swipe(200)
    fireEvent.click(await screen.findByRole('button', { name: 'Deshacer' }))
    await waitFor(() => expect(restoreItemResolution).toHaveBeenCalledWith('s9', ITEM, undefined))
    expect(startSession).toHaveBeenCalledTimes(1)
  })

  it('a los 5 s la barra se va', async () => {
    renderWithUndo()
    await swipe(200)
    await screen.findByRole('button', { name: 'Deshacer' })
    // Que la barra termine de montarse (y arranque su reloj) antes de contar: si no, en una máquina cargada el
    // reloj arranca unos 100 ms tarde y a los 5,1 s todavía no se fue.
    await act(async () => {})
    // El reloj falso también avanza con el tiempo real (shouldAdvanceTime): se deja margen para una máquina lenta.
    act(() => vi.advanceTimersByTime(3000))
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeNull()
    act(() => vi.advanceTimersByTime(2100))
    expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull()
  })

  it('mientras el foco está en la barra no se va', async () => {
    renderWithUndo()
    await swipe(200)
    const button = await screen.findByRole('button', { name: 'Deshacer' })
    act(() => button.focus())
    act(() => vi.advanceTimersByTime(10_000))
    expect(screen.queryByRole('button', { name: 'Deshacer' })).not.toBeNull()
  })

  it('tildar o saltear con los botones después de un swipe cierra "Deshacer": no pisa lo más nuevo', async () => {
    const { restoreItemResolution } = renderWithUndo()
    await swipe(200)
    await screen.findByRole('button', { name: 'Deshacer' })
    const card = screen.getByRole('article', { name: NAME })
    fireEvent.click(await within(card).findByRole('button', { name: 'Saltear' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull())
    expect(restoreItemResolution).not.toHaveBeenCalled()
  })

  it('terminar la sesión cierra "Deshacer"', async () => {
    const finishSession = vi.fn(async () => {})
    const restoreItemResolution = vi.fn(async () => {})
    renderToday({ loadToday: async () => withSession(), resolveItem: async () => {}, restoreItemResolution, finishSession })
    await swipe(200)
    await screen.findByRole('button', { name: 'Deshacer' })
    fireEvent.click(screen.getByRole('button', { name: 'Terminar sesión' }))
    await waitFor(() => expect(finishSession).toHaveBeenCalledWith('s1'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull())
  })

  it('tildar o saltear con los botones no muestra "Deshacer": se revierten con el mismo botón', async () => {
    const { resolveItem } = renderWithUndo()
    const card = await screen.findByRole('article', { name: NAME })
    fireEvent.click(within(card).getByRole('checkbox', { name: 'Hecho' }))
    await waitFor(() => expect(resolveItem).toHaveBeenCalledTimes(1))
    fireEvent.click(await within(card).findByRole('button', { name: 'Saltear' }))
    await waitFor(() => expect(resolveItem).toHaveBeenCalledTimes(2))
    expect(screen.queryByRole('button', { name: 'Deshacer' })).toBeNull()
  })
})

describe('TodayPage: amago de swipe', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    localStorage.clear()
    vi.unstubAllGlobals()
  })

  const twoItems: RoutineDay = {
    ...dayA,
    items: [dayA.items[0]!, { ...dayA.items[0]!, id: 'd1-i2', position: 2, name: 'Plancha' }],
  }
  const peeking = () => [...document.querySelectorAll('.swipe--peek')]

  it('la primera vez, la primera tarjeta hace el amago una sola vez, sin resolver ni mover el foco', async () => {
    const resolveItem = vi.fn(async () => {})
    renderToday({ loadToday: async () => viewOf(twoItems), resolveItem })
    const first = await screen.findByRole('article', { name: 'Movilidad de hombros' })
    expect(peeking()).toEqual([first.parentElement])
    expect(document.activeElement).toBe(document.body)

    fireEvent.animationEnd(first)
    expect(peeking()).toEqual([])
    expect(resolveItem).not.toHaveBeenCalled()

    cleanup()
    renderToday({ loadToday: async () => viewOf(twoItems), resolveItem })
    await screen.findByRole('article', { name: 'Movilidad de hombros' })
    expect(peeking()).toEqual([])
  })

  it('con prefers-reduced-motion no hay amago', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query }))
    renderToday({ loadToday: async () => viewOf(twoItems) })
    await screen.findByRole('article', { name: 'Movilidad de hombros' })
    expect(peeking()).toEqual([])
  })

  it('sin tarjetas todavía (cargando o sin rutina) no se gasta el amago', async () => {
    renderToday({ loadToday: async () => null })
    await screen.findByText('Todavía no tenés rutina')
    cleanup()
    renderToday({ loadToday: async () => viewOf(twoItems) })
    await screen.findByRole('article', { name: 'Movilidad de hombros' })
    expect(peeking()).toHaveLength(1)
  })
})
