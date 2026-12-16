import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router-dom'
import type { Routine } from '@domain/routine/routine'
import { ServicesProvider, type Services } from '../hooks/services'
import { RoutinesPage } from './RoutinesPage'

afterEach(cleanup)

const day = (id: string, label: string, position: number) => ({ id, label, position, items: [] })

const routines: Routine[] = [
  {
    id: 'r2',
    number: 2,
    name: 'Rutina diciembre',
    startedOn: '2026-12-13',
    trainer: 'Juan',
    active: true,
    days: [day('d1', 'A', 0), day('d2', 'B', 1), day('d3', 'C', 2)],
  },
  { id: 'r3', number: 3, name: 'Rutina #3', active: false, days: [day('d4', 'A', 0)] },
  {
    id: 'r1',
    number: 1,
    name: 'Rutina noviembre',
    startedOn: '2026-11-23',
    endedOn: '2026-12-13',
    active: false,
    days: [day('d5', 'A', 0), day('d6', 'B', 1)],
  },
]

/** Lo que queda guardado en el historial para esta entrada. */
function HistoryState() {
  return <p data-testid="historial">{JSON.stringify(useLocation().state)}</p>
}

function renderPage(listRoutines: () => Promise<Routine[]>, entry: InitialEntry = '/rutinas') {
  const services = { routines: { listRoutines } } as unknown as Services
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path="/rutinas"
            element={
              <>
                <RoutinesPage />
                <HistoryState />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
}

describe('RoutinesPage', () => {
  it('muestra un skeleton mientras carga', () => {
    renderPage(() => new Promise(() => {}))
    expect(screen.getByRole('status').textContent).toBe('Cargando rutinas…')
  })

  it('lista las rutinas en el orden recibido, cada una con su estado escrito', async () => {
    renderPage(async () => routines)
    const items = await screen.findAllByRole('listitem')
    expect(items.map((li) => within(li).getByRole('heading').textContent)).toEqual([
      'Rutina diciembre',
      'Rutina #3',
      'Rutina noviembre',
    ])
    expect(within(items[0]!).getByText('Activa')).toBeDefined()
    expect(within(items[1]!).getByText('Planificada')).toBeDefined()
    expect(within(items[2]!).getByText('Finalizada')).toBeDefined()
  })

  it('cada rutina muestra profe, inicio, fin y cantidad de días', async () => {
    renderPage(async () => routines)
    const [active, planned, ended] = await screen.findAllByRole('listitem')
    expect(within(active!).getByText('Juan')).toBeDefined()
    expect(within(active!).getByText('13/12/26')).toBeDefined()
    expect(within(active!).getByText('3 días')).toBeDefined()
    expect(within(planned!).getByText('1 día')).toBeDefined()
    expect(within(planned!).getAllByText('Sin fecha')).toHaveLength(2)
    expect(within(ended!).getByText('23/11/26')).toBeDefined()
    expect(within(ended!).getByText('13/12/26')).toBeDefined()
  })

  it('cada rutina abre su detalle', async () => {
    renderPage(async () => routines)
    const link = await screen.findByRole('link', { name: 'Rutina diciembre' })
    expect(link.getAttribute('href')).toBe('/rutinas/r2')
  })

  it('sin rutinas lo dice', async () => {
    renderPage(async () => [])
    expect(await screen.findByText('Todavía no tenés rutinas.')).toBeDefined()
  })

  it('con rutinas, "Nueva rutina" lleva a crear una', async () => {
    renderPage(async () => routines)
    await screen.findByRole('link', { name: 'Rutina diciembre' })
    const link = screen.getByRole('link', { name: 'Nueva rutina' })
    expect(link.getAttribute('href')).toBe('/rutinas/nueva')
    expect(link.className).not.toContain('btn--primary')
  })

  it('sin rutinas, "Nueva rutina" es la acción principal', async () => {
    renderPage(async () => [])
    await screen.findByText('Todavía no tenés rutinas.')
    const link = screen.getByRole('link', { name: 'Nueva rutina' })
    expect(link.getAttribute('href')).toBe('/rutinas/nueva')
    expect(link.className).toContain('btn--primary')
  })

  it('si falla la carga lo avisa y se puede crear una rutina igual', async () => {
    renderPage(() => Promise.reject(new Error('sin conexión')))
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudieron cargar las rutinas.')
    expect(screen.getByRole('link', { name: 'Nueva rutina' }).getAttribute('href')).toBe('/rutinas/nueva')
  })

  it('al volver de eliminar una rutina, lo anuncia y no lo deja en el historial', async () => {
    renderPage(async () => routines, { pathname: '/rutinas', state: { notice: 'Rutina eliminada.' } })
    await screen.findByRole('link', { name: 'Rutina diciembre' })
    const notice = screen.getByText('Rutina eliminada.')
    expect(notice.getAttribute('aria-live')).toBe('polite')
    // Recargar o volver a esta entrada no repite el aviso.
    expect(screen.getByTestId('historial').textContent).toBe('null')
  })

  it('deja en el historial el estado que no es un aviso', async () => {
    renderPage(async () => routines, { pathname: '/rutinas', state: { desde: 'otra' } })
    await screen.findByRole('link', { name: 'Rutina diciembre' })
    expect(screen.getByTestId('historial').textContent).toBe('{"desde":"otra"}')
  })

  it('tiene un link discreto a las rutinas eliminadas', async () => {
    renderPage(async () => routines)
    await screen.findByRole('link', { name: 'Rutina diciembre' })
    const link = screen.getByRole('link', { name: 'Eliminadas' })
    expect(link.getAttribute('href')).toBe('/rutinas/eliminadas')
    expect(link.className).not.toContain('btn--primary')
  })

  it('el link a eliminadas también está sin rutinas', async () => {
    renderPage(async () => [])
    await screen.findByText('Todavía no tenés rutinas.')
    expect(screen.getByRole('link', { name: 'Eliminadas' }).getAttribute('href')).toBe('/rutinas/eliminadas')
  })

  it('sin aviso no anuncia nada', async () => {
    const { container } = renderPage(async () => routines)
    await screen.findByRole('link', { name: 'Rutina diciembre' })
    expect(container.querySelector('[aria-live="polite"]')?.textContent ?? '').toBe('')
  })
})
