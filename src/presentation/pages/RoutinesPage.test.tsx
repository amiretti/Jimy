import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import axe from 'axe-core'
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

function renderPage(
  listRoutines: () => Promise<Routine[]>,
  entry: InitialEntry = '/rutinas',
  deleteRoutine: (id: string) => Promise<void> = async () => {},
) {
  const services = { routines: { listRoutines, deleteRoutine } } as unknown as Services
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

  it('si falla la carga, "Reintentar" vuelve a pedir las rutinas', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('sin conexión')).mockResolvedValue(routines)
    renderPage(list)
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect((await screen.findAllByRole('listitem')).length).toBe(3)
    expect(list).toHaveBeenCalledTimes(2)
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

  describe('acciones de cada tarjeta', () => {
    const QUESTION = '¿Eliminar «Rutina #3»? Vas a poder restaurarla desde Eliminadas.'

    async function openConfirmation() {
      const trigger = await screen.findByRole('button', { name: 'Eliminar Rutina #3' })
      fireEvent.click(trigger)
      return { trigger, confirmation: screen.getByRole('group', { name: QUESTION }) }
    }

    it('cada rutina ofrece modificarla, nombrándola y con el id escapado', async () => {
      renderPage(async () => [...routines, { ...routines[1]!, id: 'r 4', name: 'Rutina #4' }])
      const items = await screen.findAllByRole('listitem')
      expect(within(items[0]!).getByRole('link', { name: 'Modificar Rutina diciembre' }).getAttribute('href')).toBe('/rutinas/r2/editar')
      expect(within(items[3]!).getByRole('link', { name: 'Modificar Rutina #4' }).getAttribute('href')).toBe('/rutinas/r%204/editar')
    })

    it('ofrece eliminar las rutinas planificadas o finalizadas, pero no la activa', async () => {
      renderPage(async () => routines)
      const [active, planned, ended] = await screen.findAllByRole('listitem')
      expect(within(active!).queryByRole('button', { name: /^Eliminar/ })).toBeNull()
      expect(within(planned!).getByRole('button', { name: 'Eliminar Rutina #3' }).className).not.toContain('btn--primary')
      expect(within(ended!).getByRole('button', { name: 'Eliminar Rutina noviembre' })).toBeDefined()
    })

    it('antes de eliminar pide confirmación con el foco adentro; cancelar no elimina y devuelve el foco', async () => {
      const deleteRoutine = vi.fn(async () => {})
      renderPage(async () => routines, undefined, deleteRoutine)
      const { trigger, confirmation } = await openConfirmation()
      expect(trigger.getAttribute('aria-expanded')).toBe('true')
      expect(confirmation.contains(document.activeElement)).toBe(true)
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('group', { name: QUESTION })).toBeNull()
      expect(document.activeElement).toBe(trigger)
      expect(deleteRoutine).not.toHaveBeenCalled()
    })

    it('al confirmar la elimina, la saca de la lista, lo anuncia y lleva el foco al título', async () => {
      const deleteRoutine = vi.fn(async () => {})
      renderPage(async () => routines, undefined, deleteRoutine)
      const { confirmation } = await openConfirmation()
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Sí, eliminar' }))
      const notice = await screen.findByText('«Rutina #3» eliminada. Podés restaurarla desde Eliminadas.')
      expect(notice.getAttribute('aria-live')).toBe('polite')
      expect(deleteRoutine).toHaveBeenCalledWith('r3')
      expect(deleteRoutine).toHaveBeenCalledTimes(1)
      expect(screen.getAllByRole('listitem').map((li) => within(li).getByRole('heading').textContent)).toEqual([
        'Rutina diciembre',
        'Rutina noviembre',
      ])
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Mis rutinas' }))
    })

    it('si elimina la única rutina, muestra que no hay rutinas', async () => {
      renderPage(async () => [routines[1]!])
      const { confirmation } = await openConfirmation()
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Sí, eliminar' }))
      expect(await screen.findByText('Todavía no tenés rutinas.')).toBeDefined()
      expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    })

    it('si no se puede eliminar, lo avisa, la rutina queda y se puede reintentar', async () => {
      const deleteRoutine = vi.fn(async () => Promise.reject(new Error('red')))
      renderPage(async () => routines, undefined, deleteRoutine)
      const { confirmation } = await openConfirmation()
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Sí, eliminar' }))
      expect((await screen.findByRole('alert')).textContent).toBe('No se pudo eliminar la rutina. Probá de nuevo.')
      expect(screen.getAllByRole('listitem')).toHaveLength(3)
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Sí, eliminar' }))
      expect(deleteRoutine).toHaveBeenCalledTimes(2)
    })

    it('no tiene problemas de accesibilidad (axe) con la confirmación abierta', async () => {
      const { container } = renderPage(async () => routines)
      await openConfirmation()
      const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } }) // jsdom no calcula estilos
      expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
    })
  })
})
