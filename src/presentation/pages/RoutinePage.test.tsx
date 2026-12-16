import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Routine } from '@domain/routine/routine'
import { ServicesProvider, type Services } from '../hooks/services'
import { RoutinePage } from './RoutinePage'

afterEach(cleanup)

const routine: Routine = {
  id: 'r1',
  number: 1,
  name: 'Rutina noviembre',
  startedOn: '2026-11-23',
  trainer: 'Juan',
  goal: 'Fuerza',
  active: true,
  days: [
    {
      id: 'd1',
      label: 'A',
      position: 0,
      items: [
        {
          id: 'i1',
          position: 1,
          kind: 'exercise',
          name: 'Cuádriceps',
          sets: { min: 4, max: 4 },
          reps: { min: 10, max: 13 },
          load: { type: 'kg', min: 25, max: 65 },
          perSide: false,
        },
        { id: 'i2', position: 2, kind: 'note', name: 'Foam + elongo', load: { type: 'none' }, perSide: false, notes: 'Espalda y piernas' },
      ],
    },
    { id: 'd2', label: 'B', position: 1, items: [] },
  ],
}

function renderPage(getRoutine: (id: string) => Promise<Routine | null>) {
  const services = { routines: { getRoutine } } as unknown as Services
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={['/rutinas/r1']}>
        <Routes>
          <Route path="/rutinas/:routineId" element={<RoutinePage />} />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
}

describe('RoutinePage', () => {
  it('muestra un skeleton mientras carga', () => {
    renderPage(() => new Promise(() => {}))
    expect(screen.getByRole('status').textContent).toBe('Cargando rutina…')
  })

  it('muestra nombre, estado y datos de la rutina', async () => {
    renderPage(async () => routine)
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toContain('Rutina noviembre')
    expect(screen.getByText('Activa')).toBeDefined()
    expect(screen.getByText('Juan')).toBeDefined()
    expect(screen.getByText('Fuerza')).toBeDefined()
    expect(screen.getByText('23/11/26')).toBeDefined()
  })

  it('muestra cada día con sus ejercicios y prescripción', async () => {
    renderPage(async () => routine)
    const dayA = await screen.findByRole('region', { name: 'Día A' })
    const items = within(dayA).getAllByRole('listitem')
    expect(items[0]!.textContent).toContain('Cuádriceps')
    expect(items[0]!.textContent).toContain('4×10-13×25-65 kg')
    expect(items[1]!.textContent).toContain('Espalda y piernas')
    expect(within(screen.getByRole('region', { name: 'Día B' })).getByText('Este día no tiene ejercicios.')).toBeDefined()
  })

  it('pide la rutina de la URL', async () => {
    const asked: string[] = []
    renderPage(async (id) => {
      asked.push(id)
      return routine
    })
    await screen.findByRole('heading', { level: 1 })
    expect(asked).toEqual(['r1'])
  })

  it('si no existe lo dice y ofrece volver', async () => {
    renderPage(async () => null)
    expect(await screen.findByText('No encontramos esa rutina.')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Volver a mis rutinas' }).getAttribute('href')).toBe('/rutinas')
  })

  it('si falla la carga lo avisa', async () => {
    renderPage(() => Promise.reject(new Error('sin conexión')))
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo cargar la rutina.')
  })

  it('ofrece crear una rutina nueva a partir de esta', async () => {
    renderPage(async () => routine)
    const link = await screen.findByRole('link', { name: 'Crear una rutina a partir de esta' })
    expect(link.getAttribute('href')).toBe('/rutinas/nueva?desde=r1')
  })

  it('el id va escapado en el enlace, para que se lea completo del otro lado', async () => {
    renderPage(async () => ({ ...routine, id: 'r1&x#y' }))
    const link = await screen.findByRole('link', { name: 'Crear una rutina a partir de esta' })
    expect(link.getAttribute('href')).toBe('/rutinas/nueva?desde=r1%26x%23y')
  })

  it('ofrece modificar la rutina, con el id escapado', async () => {
    renderPage(async () => ({ ...routine, id: 'r1&x#y' }))
    const link = await screen.findByRole('link', { name: 'Modificar' })
    expect(link.getAttribute('href')).toBe('/rutinas/r1%26x%23y/editar')
  })
})
