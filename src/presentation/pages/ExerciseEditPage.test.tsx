import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import type { ExerciseDraft, OwnExercise } from '@domain/catalog/exercise'
import { ExerciseNotEditableError, InvalidExerciseDraftError } from '@application/use-cases/routine-use-cases'
import { ServicesProvider, type Services } from '../hooks/services'
import { ExerciseEditPage } from './ExerciseEditPage'

afterEach(cleanup)

const curl: OwnExercise = {
  id: 'e1',
  name: 'Curl martillo',
  slug: 'curl-martillo-u-0a1b2c3d',
  aliases: [],
  muscleGroups: ['bíceps', 'antebrazo'],
  equipment: 'mancuernas',
  defaultLoadType: 'band',
  published: false,
}

const never = () => new Promise<never>(() => {})

/** Mis ejercicios, con el estado de la navegación a la vista. */
function ExercisesProbe() {
  return <p data-testid="ejercicios">{JSON.stringify(useLocation().state)}</p>
}

function renderPage({
  getMyExercise = async (): Promise<OwnExercise | null> => curl,
  updateExercise = async (): Promise<OwnExercise> => curl,
}: {
  getMyExercise?: (id: string) => Promise<OwnExercise | null>
  updateExercise?: (id: string, draft: ExerciseDraft) => Promise<OwnExercise>
} = {}) {
  const get = vi.fn(getMyExercise)
  const update = vi.fn(updateExercise)
  const services = { routines: { getMyExercise: get, updateExercise: update } } as unknown as Services
  render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={['/ejercicios/e1/editar']}>
        <Routes>
          <Route path="/ejercicios/:exerciseId/editar" element={<ExerciseEditPage />} />
          <Route path="/ejercicios" element={<ExercisesProbe />} />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
  return { get, update }
}

const nameField = () => screen.getByRole('textbox', { name: 'Nombre' }) as HTMLInputElement
const saveButton = () => screen.getByRole('button', { name: 'Guardar cambios' })
const PUBLISHED = 'Este ejercicio ya está publicado: solo lo puede modificar el admin.'

describe('ExerciseEditPage', () => {
  it('mientras carga muestra el skeleton y lo anuncia', () => {
    renderPage({ getMyExercise: never })
    expect(screen.getByRole('status').textContent).toBe('Cargando ejercicio…')
    expect(document.querySelector('.skeleton')).not.toBeNull()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('carga el ejercicio de la URL', async () => {
    const { get } = renderPage()
    await screen.findByRole('textbox', { name: 'Nombre' })
    expect(get).toHaveBeenCalledWith('e1')
  })

  it('si no es mío o no existe, lo dice y ofrece volver', async () => {
    renderPage({ getMyExercise: async () => null })
    expect(await screen.findByText('No encontramos ese ejercicio.')).toBeDefined()
    expect(screen.getByRole('link', { name: 'Volver a mis ejercicios' }).getAttribute('href')).toBe('/ejercicios')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('si falla la carga lo avisa', async () => {
    renderPage({ getMyExercise: () => Promise.reject(new Error('sin red')) })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo cargar el ejercicio.')
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('uno publicado ya no lo modifica su autor: lo explica en vez del formulario', async () => {
    renderPage({ getMyExercise: async () => ({ ...curl, published: true }) })
    expect(await screen.findByText(PUBLISHED)).toBeDefined()
    expect(screen.getByRole('heading', { level: 1, name: 'Modificar ejercicio' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Volver a mis ejercicios' }).getAttribute('href')).toBe('/ejercicios')
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull()
  })

  it('muestra el formulario con los datos del ejercicio, sin mover el foco', async () => {
    renderPage()
    expect((await screen.findByRole('textbox', { name: 'Nombre' }) as HTMLInputElement).value).toBe('Curl martillo')
    expect(screen.getByRole('heading', { level: 1, name: 'Modificar ejercicio' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Volver a mis ejercicios' }).getAttribute('href')).toBe('/ejercicios')
    expect((screen.getByRole('textbox', { name: /^Grupos musculares/ }) as HTMLInputElement).value).toBe('bíceps, antebrazo')
    expect((screen.getByRole('textbox', { name: /^Equipamiento/ }) as HTMLInputElement).value).toBe('mancuernas')
    expect((screen.getByRole('combobox', { name: 'Tipo de carga' }) as HTMLSelectElement).value).toBe('band')
    // Al llegar a una página, el foco no salta al primer campo.
    expect(document.activeElement).toBe(document.body)
    for (const button of screen.getAllByRole('button')) expect(button.getAttribute('type')).toBe('button')
  })

  it('"Guardar cambios" guarda lo cargado y vuelve a Mis ejercicios con el aviso "Ejercicio modificado."', async () => {
    const { update } = renderPage()
    await screen.findByRole('textbox', { name: 'Nombre' })
    fireEvent.change(nameField(), { target: { value: 'Curl martillo en polea' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Equipamiento/ }), { target: { value: 'polea' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de carga' }), { target: { value: 'kg' } })
    fireEvent.click(saveButton())

    expect((await screen.findByTestId('ejercicios')).textContent).toBe('{"notice":"Ejercicio modificado."}')
    // La limpieza (espacios, vacíos, repetidos) la hace el dominio.
    expect(update).toHaveBeenCalledWith('e1', {
      name: 'Curl martillo en polea',
      muscleGroups: ['bíceps', ' antebrazo'],
      equipment: 'polea',
      defaultLoadType: 'kg',
    })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('mientras guarda lo indica en el botón y no guarda dos veces', async () => {
    const { update } = renderPage({ updateExercise: never })
    await screen.findByRole('textbox', { name: 'Nombre' })
    fireEvent.click(saveButton())
    const busy = screen.getByRole('button', { name: 'Guardando…' })
    expect(busy.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(busy)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('sin nombre muestra "Poné un nombre." junto al nombre y lo enfoca', async () => {
    renderPage({ updateExercise: () => Promise.reject(new InvalidExerciseDraftError({ name: 'required' })) })
    await screen.findByRole('textbox', { name: 'Nombre' })
    fireEvent.change(nameField(), { target: { value: '  ' } })
    fireEvent.click(saveButton())
    expect(await screen.findByText('Poné un nombre.')).toBeDefined()
    expect(nameField().getAttribute('aria-invalid')).toBe('true')
    await waitFor(() => expect(document.activeElement).toBe(nameField()))
    expect(screen.queryByTestId('ejercicios')).toBeNull()
  })

  it('si mientras tanto lo publicaron o lo eliminaron, lo avisa sin suponer cuál de los dos y no sale de la página', async () => {
    renderPage({ updateExercise: () => Promise.reject(new ExerciseNotEditableError()) })
    await screen.findByRole('textbox', { name: 'Nombre' })
    fireEvent.click(saveButton())
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Este ejercicio ya no se puede modificar: lo publicaron o lo eliminaron mientras lo editabas.',
    )
    expect(screen.queryByTestId('ejercicios')).toBeNull()
  })

  it('si falla por otra cosa, avisa que no se guardó y deja reintentar', async () => {
    renderPage({ updateExercise: () => Promise.reject(new Error('sin red')) })
    await screen.findByRole('textbox', { name: 'Nombre' })
    fireEvent.click(saveButton())
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudieron guardar los cambios. Probá de nuevo.')
    expect(saveButton().getAttribute('aria-disabled')).not.toBe('true')
  })

  it('"Cancelar" vuelve a Mis ejercicios sin guardar ni avisar', async () => {
    const { update } = renderPage()
    await screen.findByRole('textbox', { name: 'Nombre' })
    fireEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Cancelar' }))
    expect((await screen.findByTestId('ejercicios')).textContent).toBe('null')
    expect(update).not.toHaveBeenCalled()
  })
})
