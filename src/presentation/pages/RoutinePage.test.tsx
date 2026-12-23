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

/** El editor, reducido a la ruta a la que llegó. */
function EditorProbe() {
  return <p data-testid="editor">{useLocation().pathname}</p>
}

/** La URL actual del detalle, para ver qué día queda guardado. */
function SearchProbe() {
  return <p data-testid="busqueda">{useLocation().search}</p>
}

function renderPage(
  getRoutine: (id: string) => Promise<Routine | null>,
  activateRoutine: (id: string) => Promise<Routine | null> = async () => null,
  deleteRoutine: (id: string) => Promise<void> = async () => {},
  entry = '/rutinas/r1',
  duplicateRoutine: (routine: Routine) => Promise<Routine> = async (r) => ({ ...r, id: 'r9', name: `Copia de ${r.name}`, active: false }),
) {
  const services = { routines: { getRoutine, activateRoutine, deleteRoutine, duplicateRoutine } } as unknown as Services
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path="/rutinas/:routineId"
            element={
              <>
                <RoutinePage />
                <SearchProbe />
              </>
            }
          />
          <Route path="/rutinas" element={<RoutinesProbe />} />
          <Route path="/rutinas/:routineId/editar" element={<EditorProbe />} />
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

  describe('días', () => {
    const tabs = async () => within(await screen.findByRole('tablist', { name: 'Días de la rutina' })).getAllByRole('tab')

    it('muestra un día a la vez, con una pestaña por día y el primero elegido', async () => {
      renderPage(async () => routine)
      const [a, b] = await tabs()
      expect([a!.textContent, b!.textContent]).toEqual(['Día A', 'Día B'])
      expect(a!.getAttribute('aria-selected')).toBe('true')
      expect(b!.getAttribute('aria-selected')).toBe('false')
      const panel = screen.getByRole('tabpanel', { name: 'Día A' })
      expect(a!.getAttribute('aria-controls')).toBe(panel.id)
      expect(screen.queryByText('Este día no tiene ejercicios.')).toBeNull()
    })

    it('cada ejercicio es una card con sus series, reps y carga rotuladas, y cuántos ejercicios tiene el día', async () => {
      renderPage(async () => routine)
      const panel = await screen.findByRole('tabpanel', { name: 'Día A' })
      expect(within(panel).getByText('1 ejercicio')).toBeDefined()
      const [exercise, note] = within(panel).getAllByRole('listitem')
      expect(within(exercise!).getByText('Cuádriceps')).toBeDefined()
      const values = (term: string) => within(exercise!).getByText(term).nextElementSibling?.textContent
      expect(values('Series')).toBe('4')
      expect(values('Reps')).toBe('10-13')
      expect(values('Carga')).toBe('25-65 kg')
      expect(within(note!).getByText('Foam + elongo')).toBeDefined()
      expect(within(note!).getByText('Espalda y piernas')).toBeDefined()
      expect(within(note!).queryByText('Series')).toBeNull()
    })

    it('al tocar otra pestaña muestra ese día y lo guarda en la URL', async () => {
      renderPage(async () => routine)
      const [a, b] = await tabs()
      fireEvent.click(b!)
      expect(b!.getAttribute('aria-selected')).toBe('true')
      expect(a!.getAttribute('aria-selected')).toBe('false')
      expect(within(screen.getByRole('tabpanel', { name: 'Día B' })).getByText('Este día no tiene ejercicios.')).toBeDefined()
      expect(screen.getByTestId('busqueda').textContent).toBe('?dia=B')
    })

    it('"Modificar" lleva el día elegido, para volver al mismo día', async () => {
      renderPage(async () => routine)
      const [, b] = await tabs()
      fireEvent.click(b!)
      expect(screen.getByRole('link', { name: 'Modificar' }).getAttribute('href')).toBe('/rutinas/r1/editar?dia=B')
    })

    it('abre el día que dice la URL; si no existe, el primero', async () => {
      renderPage(async () => routine, undefined, undefined, '/rutinas/r1?dia=B')
      expect(await screen.findByRole('tabpanel', { name: 'Día B' })).toBeDefined()
      cleanup()
      renderPage(async () => routine, undefined, undefined, '/rutinas/r1?dia=Z')
      expect(await screen.findByRole('tabpanel', { name: 'Día A' })).toBeDefined()
    })

    it('con el teclado: solo la pestaña elegida es tabulable y las flechas, Inicio y Fin cambian de día', async () => {
      renderPage(async () => ({ ...routine, days: [...routine.days, { id: 'd3', label: 'C', position: 2, items: [] }] }))
      const [a, b, c] = await tabs()
      expect([a, b, c].map((t) => t!.tabIndex)).toEqual([0, -1, -1])
      a!.focus()
      fireEvent.keyDown(a!, { key: 'ArrowRight' })
      expect(document.activeElement).toBe(b)
      expect(b!.getAttribute('aria-selected')).toBe('true')
      expect([a, b, c].map((t) => t!.tabIndex)).toEqual([-1, 0, -1])
      fireEvent.keyDown(b!, { key: 'End' })
      expect(document.activeElement).toBe(c)
      fireEvent.keyDown(c!, { key: 'ArrowRight' })
      expect(document.activeElement).toBe(a)
      fireEvent.keyDown(a!, { key: 'ArrowLeft' })
      expect(document.activeElement).toBe(c)
      fireEvent.keyDown(c!, { key: 'Home' })
      expect(document.activeElement).toBe(a)
      expect(a!.getAttribute('aria-selected')).toBe('true')
    })

    it('sin días no muestra pestañas', async () => {
      renderPage(async () => ({ ...routine, days: [] }))
      await screen.findByRole('heading', { level: 1 })
      expect(screen.queryByRole('tablist')).toBeNull()
    })

    it('no tiene problemas de accesibilidad (axe) con las pestañas', async () => {
      const { container } = renderPage(async () => routine)
      await screen.findByRole('tabpanel', { name: 'Día A' })
      const result = await axe.run(container, { rules: { 'color-contrast': { enabled: false } } }) // jsdom no calcula estilos
      expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([])
    })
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

  it('"Duplicar" crea la copia y abre su editor; ya no ofrece la rutina nueva precargada', async () => {
    const duplicate = vi.fn(async (r: Routine) => ({ ...r, id: 'r9', name: `Copia de ${r.name}`, active: false }))
    renderPage(async () => routine, undefined, undefined, undefined, duplicate)
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicar' }))
    expect((await screen.findByTestId('editor')).textContent).toBe('/rutinas/r9/editar')
    expect(duplicate).toHaveBeenCalledWith(routine)
  })

  it('el detalle no ofrece "Crear una rutina a partir de esta"', async () => {
    renderPage(async () => routine)
    await screen.findByRole('button', { name: 'Duplicar' })
    expect(screen.queryByRole('link', { name: 'Crear una rutina a partir de esta' })).toBeNull()
  })

  it('el id de la copia va escapado en la ruta del editor', async () => {
    renderPage(async () => routine, undefined, undefined, undefined, async (r) => ({ ...r, id: 'r9&x#y', active: false }))
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicar' }))
    expect((await screen.findByTestId('editor')).textContent).toBe('/rutinas/r9%26x%23y/editar')
  })

  it('mientras duplica lo indica y no admite otro toque', async () => {
    const duplicate = vi.fn(() => new Promise<Routine>(() => {}))
    renderPage(async () => routine, undefined, undefined, undefined, duplicate)
    const button = await screen.findByRole('button', { name: 'Duplicar' })
    fireEvent.click(button)
    expect(button.textContent).toBe('Duplicando…')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(button)
    expect(duplicate).toHaveBeenCalledTimes(1)
  })

  it('si falla al duplicar lo dice y deja probar de nuevo', async () => {
    const duplicate = vi.fn(() => Promise.reject(new Error('sin conexión')))
    renderPage(async () => routine, undefined, undefined, undefined, duplicate)
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicar' }))
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo duplicar la rutina. Probá de nuevo.')
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }))
    expect(duplicate).toHaveBeenCalledTimes(2)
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
