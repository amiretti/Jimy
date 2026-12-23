import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
