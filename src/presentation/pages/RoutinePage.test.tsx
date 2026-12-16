import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import axe from 'axe-core'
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

/** Mis rutinas, reducida a lo que le llega al volver: el aviso que le pasa el detalle. */
function RoutinesProbe() {
  const { state } = useLocation()
  return <p data-testid="listado">{(state as { notice?: string } | null)?.notice ?? 'sin aviso'}</p>
}

function renderPage(
  getRoutine: (id: string) => Promise<Routine | null>,
  activateRoutine: (id: string) => Promise<Routine | null> = async () => null,
  deleteRoutine: (id: string) => Promise<void> = async () => {},
) {
  const services = { routines: { getRoutine, activateRoutine, deleteRoutine } } as unknown as Services
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={['/rutinas/r1']}>
        <Routes>
          <Route path="/rutinas/:routineId" element={<RoutinePage />} />
          <Route path="/rutinas" element={<RoutinesProbe />} />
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

  describe('activar', () => {
    const planned: Routine = { ...routine, active: false, startedOn: undefined }

    it('ofrece activar una rutina que no es la activa y avisa que la otra activa termina hoy', async () => {
      renderPage(async () => planned)
      expect(await screen.findByRole('button', { name: 'Activar esta rutina' })).toBeDefined()
      expect(screen.getByText('Si tenés otra rutina activa, termina hoy.')).toBeDefined()
    })

    it('no ofrece activar la rutina activa', async () => {
      renderPage(async () => routine)
      await screen.findByRole('heading', { level: 1 })
      expect(screen.queryByRole('button', { name: 'Activar esta rutina' })).toBeNull()
    })

    it('al activarla muestra su nuevo estado y lo anuncia', async () => {
      const activateRoutine = vi.fn(async () => ({ ...routine, startedOn: '2026-12-15' }))
      renderPage(async () => planned, activateRoutine)
      fireEvent.click(await screen.findByRole('button', { name: 'Activar esta rutina' }))
      expect(await screen.findByText('Rutina activada.')).toBeDefined()
      expect(activateRoutine).toHaveBeenCalledWith('r1')
      expect(within(screen.getByRole('heading', { level: 1 })).getByText('Activa')).toBeDefined()
      expect(screen.queryByRole('button', { name: 'Activar esta rutina' })).toBeNull()
    })

    it('si la rutina vuelve sin activar, lo avisa y deja volver a intentar', async () => {
      renderPage(async () => planned, async () => planned)
      fireEvent.click(await screen.findByRole('button', { name: 'Activar esta rutina' }))
      expect((await screen.findByRole('alert')).textContent).toBe('No se pudo activar la rutina. Probá de nuevo.')
      expect((screen.getByRole('button', { name: 'Activar esta rutina' }) as HTMLButtonElement).disabled).toBe(false)
    })

    it('si no se puede activar, lo avisa y deja volver a intentar', async () => {
      renderPage(async () => planned, async () => Promise.reject(new Error('red')))
      fireEvent.click(await screen.findByRole('button', { name: 'Activar esta rutina' }))
      expect((await screen.findByRole('alert')).textContent).toBe('No se pudo activar la rutina. Probá de nuevo.')
      expect((screen.getByRole('button', { name: 'Activar esta rutina' }) as HTMLButtonElement).disabled).toBe(false)
    })
  })

  describe('eliminar', () => {
    const planned: Routine = { ...routine, active: false, startedOn: undefined }
    const ended: Routine = { ...routine, active: false, endedOn: '2026-12-13' }
    const QUESTION = '¿Eliminar «Rutina noviembre»? Vas a poder restaurarla desde Eliminadas.'

    async function openConfirmation() {
      const trigger = await screen.findByRole('button', { name: 'Eliminar rutina' })
      fireEvent.click(trigger)
      return { trigger, confirmation: screen.getByRole('group', { name: QUESTION }) }
    }

    it('la rutina activa no se puede eliminar y lo explica con texto', async () => {
      renderPage(async () => routine)
      await screen.findByRole('heading', { level: 1 })
      expect(screen.queryByRole('button', { name: 'Eliminar rutina' })).toBeNull()
      expect(screen.getByText('Para eliminarla, primero activá otra rutina.')).toBeDefined()
    })

    it('ofrece eliminar una rutina planificada o finalizada, sin la aclaración de la activa', async () => {
      for (const current of [planned, ended]) {
        renderPage(async () => current)
        expect(await screen.findByRole('button', { name: 'Eliminar rutina' })).toBeDefined()
        expect(screen.queryByText('Para eliminarla, primero activá otra rutina.')).toBeNull()
        cleanup()
      }
    })

    it('eliminar no es la acción principal', async () => {
      renderPage(async () => planned)
      const { confirmation } = await openConfirmation()
      expect(screen.getByRole('button', { name: 'Eliminar rutina' }).className).not.toContain('btn--primary')
      expect(within(confirmation).getByRole('button', { name: 'Sí, eliminar' }).className).not.toContain('btn--primary')
    })

    it('antes de eliminar pide confirmación, con el foco adentro, y todavía no elimina', async () => {
      const deleteRoutine = vi.fn(async () => {})
      renderPage(async () => planned, undefined, deleteRoutine)
      const { trigger, confirmation } = await openConfirmation()
      expect(trigger.getAttribute('aria-expanded')).toBe('true')
      expect(within(confirmation).getByRole('button', { name: 'Sí, eliminar' })).toBeDefined()
      expect(confirmation.contains(document.activeElement)).toBe(true)
      expect(deleteRoutine).not.toHaveBeenCalled()
    })

    it('cancelar cierra la confirmación sin eliminar y devuelve el foco a "Eliminar rutina"', async () => {
      const deleteRoutine = vi.fn(async () => {})
      renderPage(async () => planned, undefined, deleteRoutine)
      const { trigger, confirmation } = await openConfirmation()
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Cancelar' }))
      expect(screen.queryByRole('group', { name: QUESTION })).toBeNull()
      expect(trigger.getAttribute('aria-expanded')).toBe('false')
      expect(document.activeElement).toBe(trigger)
      expect(deleteRoutine).not.toHaveBeenCalled()
    })

    it('Escape cancela igual que "Cancelar"', async () => {
      const deleteRoutine = vi.fn(async () => {})
      renderPage(async () => planned, undefined, deleteRoutine)
      const { trigger } = await openConfirmation()
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
      expect(screen.queryByRole('group', { name: QUESTION })).toBeNull()
      expect(document.activeElement).toBe(trigger)
      expect(deleteRoutine).not.toHaveBeenCalled()
    })

    it('al confirmar la elimina y vuelve a Mis rutinas con el aviso "Rutina eliminada."', async () => {
      const deleteRoutine = vi.fn(async () => {})
      renderPage(async () => ended, undefined, deleteRoutine)
      const { confirmation } = await openConfirmation()
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Sí, eliminar' }))
      expect((await screen.findByTestId('listado')).textContent).toBe('Rutina eliminada.')
      expect(deleteRoutine).toHaveBeenCalledWith('r1')
      expect(deleteRoutine).toHaveBeenCalledTimes(1)
    })

    it('mientras elimina, "Sí, eliminar" no responde a otro toque', async () => {
      const deleteRoutine = vi.fn(() => new Promise<void>(() => {}))
      renderPage(async () => planned, undefined, deleteRoutine)
      const { confirmation } = await openConfirmation()
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Sí, eliminar' }))
      const busy = within(confirmation).getByRole('button', { name: 'Eliminando…' })
      expect(busy.getAttribute('aria-disabled')).toBe('true')
      fireEvent.click(busy)
      expect(deleteRoutine).toHaveBeenCalledTimes(1)
      expect((within(confirmation).getByRole('button', { name: 'Cancelar' }) as HTMLButtonElement).disabled).toBe(true)
    })

    it('si no se puede eliminar, lo avisa y deja volver a intentar en la misma página', async () => {
      const deleteRoutine = vi.fn(async () => Promise.reject(new Error('red')))
      renderPage(async () => planned, undefined, deleteRoutine)
      const { confirmation } = await openConfirmation()
      fireEvent.click(within(confirmation).getByRole('button', { name: 'Sí, eliminar' }))
      expect((await screen.findByRole('alert')).textContent).toBe('No se pudo eliminar la rutina. Probá de nuevo.')
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Rutina noviembre')
      const retry = within(confirmation).getByRole('button', { name: 'Sí, eliminar' })
      expect(retry.getAttribute('aria-disabled')).toBeNull()
      fireEvent.click(retry)
      expect(deleteRoutine).toHaveBeenCalledTimes(2)
    })

    it('no tiene problemas de accesibilidad (axe) con la confirmación abierta', async () => {
      const { container } = renderPage(async () => planned)
      await openConfirmation()
      const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } }) // jsdom no calcula estilos
      expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
    })
  })
})
