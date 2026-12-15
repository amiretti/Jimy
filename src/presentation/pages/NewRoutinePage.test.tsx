import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { newRoutineDraft, type RoutineDraft } from '@domain/routine/routine-draft'
import { createRoutineUseCases } from '@application/use-cases/routine-use-cases'
import type { RoutineRepository } from '@application/ports/ports'
import { ServicesProvider, type Services } from '../hooks/services'
import { NewRoutinePage } from './NewRoutinePage'

afterEach(cleanup)

const TODAY = '2026-12-14'
const never = () => new Promise<never>(() => {})

/** Borrador con un ejercicio en el día A, para poder guardar mientras no exista el buscador (T5). */
const withExercise = (draft: RoutineDraft): RoutineDraft => ({
  ...draft,
  days: draft.days.map((day, i) =>
    i === 0
      ? {
          ...day,
          items: [
            { exerciseId: 'e1', name: 'Press de banco plano', sets: { min: 3, max: 3 }, reps: { min: 8, max: 8 }, load: { type: 'kg', min: 40 } },
          ],
        }
      : day,
  ),
})

interface Options {
  readonly draft?: () => Promise<RoutineDraft>
  readonly create?: (draft: RoutineDraft) => Promise<string>
}

/** Casos de uso reales (validan con el dominio) sobre un repositorio falso. */
function renderPage({ draft = async () => withExercise(newRoutineDraft(4, TODAY)), create = async () => 'r9' }: Options = {}) {
  const saved: RoutineDraft[] = []
  const repo = {
    nextNumber: async () => 4,
    get: async () => null,
    create: async (d: RoutineDraft) => {
      saved.push(d)
      return create(d)
    },
  } as unknown as RoutineRepository
  const routines = { ...createRoutineUseCases({ routines: repo, catalog: { search: async () => [] }, today: () => TODAY }), newRoutineDraft: draft }
  render(
    <ServicesProvider services={{ routines } as unknown as Services}>
      <MemoryRouter initialEntries={['/rutinas/nueva']}>
        <Routes>
          <Route path="/rutinas/nueva" element={<NewRoutinePage />} />
          <Route path="/rutinas/:routineId" element={<p>Detalle de la rutina</p>} />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
  return saved
}

const save = () => fireEvent.click(screen.getByRole('button', { name: 'Guardar rutina' }))
const dayLabels = () => screen.getAllByRole('textbox', { name: /^Día \d+$/ }).map((input) => (input as HTMLInputElement).value)

describe('NewRoutinePage', () => {
  it('muestra un skeleton mientras prepara la rutina', () => {
    renderPage({ draft: never })
    expect(screen.getByRole('status').textContent).toBe('Preparando la rutina…')
    expect(screen.queryByRole('button', { name: 'Guardar rutina' })).toBeNull()
  })

  it('si no puede preparar la rutina lo avisa', async () => {
    renderPage({ draft: () => Promise.reject(new Error('sin conexión')) })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo preparar la rutina.')
  })

  it('el nombre viene con "Rutina #N" y se puede cambiar', async () => {
    const saved = renderPage()
    const name = (await screen.findByLabelText('Nombre')) as HTMLInputElement
    expect(name.value).toBe('Rutina #4')
    fireEvent.change(name, { target: { value: 'Rutina diciembre' } })
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]!.name).toBe('Rutina diciembre')
  })

  it('arranca con los días A, B y C, y se pueden agregar y quitar', async () => {
    const saved = renderPage()
    await screen.findByLabelText('Nombre')
    expect(dayLabels()).toEqual(['A', 'B', 'C'])
    fireEvent.click(screen.getByRole('button', { name: 'Agregar día' }))
    expect(dayLabels()).toEqual(['A', 'B', 'C', 'D'])
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el día B' }))
    expect(dayLabels()).toEqual(['A', 'C', 'D'])
    fireEvent.change(screen.getByRole('textbox', { name: 'Día 3' }), { target: { value: 'Piernas' } })
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]!.days.map((day) => day.label)).toEqual(['A', 'C', 'Piernas'])
  })

  it('muestra los ejercicios de cada día', async () => {
    renderPage()
    const dayA = await screen.findByRole('list', { name: 'Ejercicios del día A' })
    expect(within(dayA).getByRole('listitem').textContent).toContain('Press de banco plano')
    expect(within(dayA).getByRole('listitem').textContent).toContain('3×8×40 kg')
    expect(screen.getAllByText('Todavía no tiene ejercicios.')).toHaveLength(2)
  })

  it('manda el profe, el objetivo y las notas', async () => {
    const saved = renderPage()
    fireEvent.change(await screen.findByLabelText('Profe'), { target: { value: 'Juan' } })
    fireEvent.change(screen.getByLabelText(/^Objetivo/), { target: { value: 'Fuerza' } })
    fireEvent.change(screen.getByLabelText(/^Notas/), { target: { value: 'Elongar al final' } })
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]).toMatchObject({ trainer: 'Juan', goal: 'Fuerza', notes: 'Elongar al final' })
  })

  it('si queda activa, la fecha de inicio es hoy y se puede cambiar', async () => {
    const saved = renderPage()
    await screen.findByLabelText('Nombre')
    expect(screen.queryByLabelText('Fecha de inicio')).toBeNull()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Queda como la rutina activa' }))
    const date = screen.getByLabelText('Fecha de inicio') as HTMLInputElement
    expect(date.type).toBe('date')
    expect(date.value).toBe(TODAY)
    fireEvent.change(date, { target: { value: '2026-12-15' } })
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]).toMatchObject({ active: true, startedOn: '2026-12-15' })
  })

  it('si no queda activa, queda planificada', async () => {
    const saved = renderPage()
    await screen.findByLabelText('Nombre')
    expect(screen.getByText('Queda como planificada.')).toBeDefined()
    save()
    await screen.findByText('Detalle de la rutina')
    expect(saved[0]!.active).toBe(false)
  })

  it('mientras guarda lo indica en el botón', async () => {
    renderPage({ create: never })
    await screen.findByLabelText('Nombre')
    save()
    expect((await screen.findByRole('button', { name: 'Guardando…' })).getAttribute('aria-disabled')).toBe('true')
  })

  it('al guardar abre la rutina creada', async () => {
    renderPage({ create: async () => 'r9' })
    await screen.findByLabelText('Nombre')
    save()
    expect(await screen.findByText('Detalle de la rutina')).toBeDefined()
  })

  it('sin nombre, el error aparece junto al nombre y lo enfoca', async () => {
    const saved = renderPage()
    const name = await screen.findByLabelText('Nombre')
    fireEvent.change(name, { target: { value: '  ' } })
    save()
    const message = await screen.findByText('Poné un nombre a la rutina.')
    expect(name.getAttribute('aria-invalid')).toBe('true')
    expect(name.getAttribute('aria-describedby')).toBe(message.id)
    expect(document.activeElement).toBe(name)
    expect(saved).toEqual([])
  })

  it('sin ejercicios, el error aparece junto a los días y los enfoca', async () => {
    renderPage({ draft: async () => newRoutineDraft(4, TODAY) })
    await screen.findByLabelText('Nombre')
    save()
    const message = await screen.findByText('Agregá al menos un ejercicio en algún día.')
    const days = screen.getByRole('group', { name: 'Días' })
    expect(days.getAttribute('aria-describedby')).toBe(message.id)
    expect(document.activeElement).toBe(days)
  })

  it('activa sin fecha de inicio, el error aparece junto a la fecha', async () => {
    renderPage()
    await screen.findByLabelText('Nombre')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Queda como la rutina activa' }))
    const date = screen.getByLabelText('Fecha de inicio')
    fireEvent.change(date, { target: { value: '' } })
    save()
    const message = await screen.findByText('Elegí la fecha de inicio.')
    expect(date.getAttribute('aria-invalid')).toBe('true')
    expect(date.getAttribute('aria-describedby')).toBe(message.id)
    expect(document.activeElement).toBe(date)
  })

  it('un día sin letra o con la letra repetida muestra el error junto a ese día y enfoca el primero', async () => {
    const saved = renderPage()
    await screen.findByLabelText('Nombre')
    const [, second, third] = screen.getAllByRole('textbox', { name: /^Día \d+$/ })
    fireEvent.change(second!, { target: { value: ' ' } })
    fireEvent.change(third!, { target: { value: 'a' } })
    save()
    const empty = await screen.findByText('Poné la letra del día.')
    const repeated = screen.getByText('Esa letra ya la usa otro día.')
    expect(second!.getAttribute('aria-invalid')).toBe('true')
    expect(second!.getAttribute('aria-describedby')).toBe(empty.id)
    expect(third!.getAttribute('aria-invalid')).toBe('true')
    expect(third!.getAttribute('aria-describedby')).toBe(repeated.id)
    expect(document.activeElement).toBe(second)
    expect(saved).toEqual([])
  })

  it('al quitar un día, sus errores de letra no pasan a otro día', async () => {
    renderPage()
    await screen.findByLabelText('Nombre')
    const [, second] = screen.getAllByRole('textbox', { name: /^Día \d+$/ })
    fireEvent.change(second!, { target: { value: '' } })
    save()
    await screen.findByText('Poné la letra del día.')
    fireEvent.click(screen.getByRole('button', { name: 'Quitar el día 2' }))
    expect(screen.queryByText('Poné la letra del día.')).toBeNull()
    for (const input of screen.getAllByRole('textbox', { name: /^Día \d+$/ })) {
      expect(input.getAttribute('aria-invalid')).toBeNull()
    }
  })

  it('si falla al guardar lo avisa en el formulario', async () => {
    renderPage({ create: () => Promise.reject(new Error('sin conexión')) })
    await screen.findByLabelText('Nombre')
    save()
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo guardar. Probá de nuevo.')
    expect(screen.getByRole('button', { name: 'Guardar rutina' })).toBeDefined()
  })
})
