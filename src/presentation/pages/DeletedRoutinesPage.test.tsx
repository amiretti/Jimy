import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import axe from 'axe-core'
import type { Routine } from '@domain/routine/routine'
import { ServicesProvider, type Services } from '../hooks/services'
import { App } from '../App'
import { DeletedRoutinesPage } from './DeletedRoutinesPage'

afterEach(cleanup)

// Mediodía UTC: cae en la misma fecha local en cualquier zona horaria habitual.
const deleted: Routine[] = [
  { id: 'r5', number: 5, name: 'Rutina noviembre 2026', startedOn: '2026-11-02', endedOn: '2026-12-01', active: false, days: [], deletedAt: '2026-12-15T12:00:00Z' },
  { id: 'r3', number: 3, name: 'Rutina #3', active: false, days: [], deletedAt: '2026-12-10T12:00:00Z' },
  { id: 'r1', number: 1, name: 'Rutina vieja', startedOn: '2026-09-01', endedOn: '2026-10-01', active: false, days: [], deletedAt: '2026-11-20T12:00:00Z' },
]

interface Fakes {
  readonly listDeletedRoutines?: () => Promise<Routine[]>
  readonly restoreRoutine?: (id: string) => Promise<void>
}

function renderPage({ listDeletedRoutines = async () => deleted, restoreRoutine = async () => {} }: Fakes = {}) {
  const services = { routines: { listDeletedRoutines, restoreRoutine } } as unknown as Services
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={['/rutinas/eliminadas']}>
        <Routes>
          <Route path="/rutinas/eliminadas" element={<DeletedRoutinesPage />} />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
}

const names = (items: HTMLElement[]) => items.map((li) => within(li).getByRole('heading').textContent)

describe('DeletedRoutinesPage', () => {
  it('muestra un skeleton mientras carga', () => {
    renderPage({ listDeletedRoutines: () => new Promise(() => {}) })
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Rutinas eliminadas')
    expect(screen.getByRole('status').textContent).toBe('Cargando rutinas eliminadas…')
  })

  it('lista las eliminadas en el orden recibido, con su número y la fecha en que se eliminaron', async () => {
    renderPage()
    const items = await screen.findAllByRole('listitem')
    expect(names(items)).toEqual(['Rutina noviembre 2026', 'Rutina #3', 'Rutina vieja'])
    expect(within(items[0]!).getByText('5')).toBeDefined()
    expect(within(items[0]!).getByText('15/12/26')).toBeDefined()
    expect(within(items[1]!).getByText('3')).toBeDefined()
    expect(within(items[1]!).getByText('10/12/26')).toBeDefined()
    expect(within(items[2]!).getByText('20/11/26')).toBeDefined()
    // El estado al que vuelve: nunca activa.
    expect(within(items[0]!).getByText('Finalizada')).toBeDefined()
    expect(within(items[1]!).getByText('Planificada')).toBeDefined()
  })

  it('tiene un link para volver a mis rutinas', async () => {
    renderPage()
    await screen.findAllByRole('listitem')
    expect(screen.getByRole('link', { name: 'Volver a mis rutinas' }).getAttribute('href')).toBe('/rutinas')
  })

  it('sin eliminadas lo dice', async () => {
    renderPage({ listDeletedRoutines: async () => [] })
    expect(await screen.findByText('No tenés rutinas eliminadas.')).toBeDefined()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('si falla la carga, "Reintentar" vuelve a pedir las eliminadas', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('sin conexión')).mockResolvedValue(deleted)
    renderPage({ listDeletedRoutines: list })
    fireEvent.click(await screen.findByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText(deleted[0]!.name)).toBeDefined()
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('si falla la carga lo avisa', async () => {
    renderPage({ listDeletedRoutines: () => Promise.reject(new Error('sin conexión')) })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudieron cargar las rutinas eliminadas.')
  })

  it('restaurar llama al caso de uso, saca la rutina de la lista, lo anuncia y deja el foco en la siguiente', async () => {
    const restoreRoutine = vi.fn(async () => {})
    renderPage({ restoreRoutine })
    const button = await screen.findByRole('button', { name: 'Restaurar Rutina noviembre 2026' })
    button.focus()
    fireEvent.click(button)
    expect(restoreRoutine).toHaveBeenCalledWith('r5')
    expect(await screen.findByText('Rutina restaurada.')).toBeDefined()
    expect(screen.getByText('Rutina restaurada.').getAttribute('aria-live')).toBe('polite')
    expect(names(screen.getAllByRole('listitem'))).toEqual(['Rutina #3', 'Rutina vieja'])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Restaurar Rutina #3' }))
  })

  it('al restaurar la última de la lista, el foco pasa a la anterior', async () => {
    renderPage()
    const button = await screen.findByRole('button', { name: 'Restaurar Rutina vieja' })
    button.focus()
    fireEvent.click(button)
    await screen.findByText('Rutina restaurada.')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Restaurar Rutina #3' }))
  })

  it('al restaurar la única, muestra la lista vacía y el foco pasa al título', async () => {
    renderPage({ listDeletedRoutines: async () => [deleted[0]!] })
    const button = await screen.findByRole('button', { name: 'Restaurar Rutina noviembre 2026' })
    button.focus()
    fireEvent.click(button)
    expect(await screen.findByText('No tenés rutinas eliminadas.')).toBeDefined()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Rutinas eliminadas' }))
  })

  it('si falla restaurar lo avisa y la rutina queda en la lista', async () => {
    renderPage({ restoreRoutine: () => Promise.reject(new Error('sin conexión')) })
    const button = await screen.findByRole('button', { name: 'Restaurar Rutina #3' })
    fireEvent.click(button)
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('No se pudo restaurar la rutina. Probá de nuevo.')
    const items = screen.getAllByRole('listitem')
    expect(names(items)).toEqual(['Rutina noviembre 2026', 'Rutina #3', 'Rutina vieja'])
    expect(within(items[1]!).getByRole('alert')).toBe(alert)
    expect(screen.queryByText('Rutina restaurada.')).toBeNull()
  })

  it('no tiene problemas de accesibilidad (axe)', async () => {
    const { container } = renderPage()
    await screen.findAllByRole('listitem')
    const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } }) // jsdom no calcula estilos
    expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
  })
})

describe('ruta /rutinas/eliminadas', () => {
  it('abre la papelera y no el detalle de una rutina con id "eliminadas"', async () => {
    const getRoutine = vi.fn(async () => null)
    const services = {
      auth: {
        currentUser: async () => ({ id: 'u1', name: 'Ana Pérez', email: 'ana@example.com' }),
        onChange: () => () => {},
        signInWithGoogle: async () => {},
        signOut: async () => {},
      },
      routines: { getRoutine, listDeletedRoutines: async () => [], restoreRoutine: async () => {} },
    } as unknown as Services
    render(
      <ServicesProvider services={services}>
        <MemoryRouter initialEntries={['/rutinas/eliminadas']}>
          <App />
        </MemoryRouter>
      </ServicesProvider>,
    )
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Rutinas eliminadas')
    expect(await screen.findByText('No tenés rutinas eliminadas.')).toBeDefined()
    expect(getRoutine).not.toHaveBeenCalled()
  })
})
