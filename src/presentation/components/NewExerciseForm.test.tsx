import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Exercise, ExerciseDraft } from '@domain/catalog/exercise'
import { InvalidExerciseDraftError } from '@application/use-cases/routine-use-cases'
import { ServicesProvider, type Services } from '../hooks/services'
import { NewExerciseForm } from './NewExerciseForm'

afterEach(cleanup)

const never = () => new Promise<never>(() => {})
const created: Exercise = {
  id: 'u1',
  name: 'Remo Gironda',
  slug: 'remo-gironda-u-1a2b3c4d',
  aliases: [],
  muscleGroups: ['espalda'],
  defaultLoadType: 'kg',
}

function renderForm({ createExercise = async (): Promise<Exercise> => created }: { createExercise?: (draft: ExerciseDraft) => Promise<Exercise> } = {}) {
  const onCreated = vi.fn()
  const onCancel = vi.fn()
  const create = vi.fn(createExercise)
  render(
    <ServicesProvider services={{ routines: { createExercise: create } } as unknown as Services}>
      <NewExerciseForm initialName="Remo Gironda" context="para el día A" onCreated={onCreated} onCancel={onCancel} />
    </ServicesProvider>,
  )
  return { onCreated, onCancel, create }
}

const nameField = () => screen.getByRole('textbox', { name: 'Nombre del ejercicio nuevo' }) as HTMLInputElement
const createButton = () => screen.getByRole('button', { name: 'Crear y agregar' })

describe('NewExerciseForm', () => {
  it('es un grupo con nombre, con el nombre precargado y enfocado', () => {
    renderForm()
    expect(screen.getByRole('group', { name: 'Nuevo ejercicio para el día A' })).toBeDefined()
    expect(nameField().value).toBe('Remo Gironda')
    expect(nameField().required).toBe(true)
    expect(document.activeElement).toBe(nameField())
  })

  it('el tipo de carga ofrece los mismos tipos que el editor de la rutina y arranca en kilos', () => {
    renderForm()
    const select = screen.getByRole('combobox', { name: 'Tipo de carga' }) as HTMLSelectElement
    expect(select.value).toBe('kg')
    expect([...select.options].map((o) => o.textContent)).toEqual(['Kilos', 'Banda', 'Peso corporal', 'Tiempo', 'Sin carga'])
  })

  it('"Crear y agregar" crea el ejercicio con lo cargado y avisa con el ejercicio creado', async () => {
    const { create, onCreated } = renderForm()
    fireEvent.change(nameField(), { target: { value: 'Remo Gironda en polea' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Grupos musculares/ }), { target: { value: 'espalda, bíceps' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Equipamiento/ }), { target: { value: 'polea' } })
    fireEvent.change(screen.getByRole('combobox', { name: 'Tipo de carga' }), { target: { value: 'band' } })
    fireEvent.click(createButton())
    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created))
    // La limpieza (espacios, vacíos, repetidos) la hace el dominio.
    expect(create).toHaveBeenCalledWith({
      name: 'Remo Gironda en polea',
      muscleGroups: ['espalda', ' bíceps'],
      equipment: 'polea',
      defaultLoadType: 'band',
    })
  })

  it('mientras crea lo indica en el botón y no crea dos veces', () => {
    const { create } = renderForm({ createExercise: never })
    fireEvent.click(createButton())
    const busy = screen.getByRole('button', { name: 'Creando…' })
    expect(busy.getAttribute('aria-disabled')).toBe('true')
    fireEvent.click(busy)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('sin nombre muestra "Poné un nombre." junto al nombre y lo enfoca', async () => {
    renderForm({
      createExercise: () => Promise.reject(new InvalidExerciseDraftError({ name: 'required' })),
    })
    fireEvent.change(nameField(), { target: { value: '  ' } })
    fireEvent.click(createButton())
    const error = await screen.findByText('Poné un nombre.')
    expect(nameField().getAttribute('aria-invalid')).toBe('true')
    expect(nameField().getAttribute('aria-describedby')).toBe(error.id)
    await waitFor(() => expect(document.activeElement).toBe(nameField()))
  })

  it('un nombre demasiado largo muestra "Usá hasta 80 caracteres."', async () => {
    renderForm({
      createExercise: () => Promise.reject(new InvalidExerciseDraftError({ name: 'too-long' })),
    })
    fireEvent.click(createButton())
    expect(await screen.findByText('Usá hasta 80 caracteres.')).toBeDefined()
    expect(nameField().getAttribute('aria-invalid')).toBe('true')
  })

  it('si falla por otra causa lo avisa y el formulario sigue con lo cargado', async () => {
    const { onCreated } = renderForm({ createExercise: () => Promise.reject(new Error('sin conexión')) })
    fireEvent.change(screen.getByRole('textbox', { name: /^Equipamiento/ }), { target: { value: 'polea' } })
    fireEvent.click(createButton())
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo crear el ejercicio. Probá de nuevo.')
    expect(nameField().value).toBe('Remo Gironda')
    expect((screen.getByRole('textbox', { name: /^Equipamiento/ }) as HTMLInputElement).value).toBe('polea')
    expect(createButton()).toBeDefined()
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('"Cancelar" y Escape cierran sin crear', () => {
    const { onCancel, create } = renderForm()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(nameField(), { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(createButton(), { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(3)
    expect(create).not.toHaveBeenCalled()
  })

  it('Enter en los campos de texto no envía el formulario de afuera', () => {
    renderForm()
    for (const field of [nameField(), screen.getByRole('textbox', { name: /^Grupos musculares/ }), screen.getByRole('textbox', { name: /^Equipamiento/ })]) {
      const enter = createEvent.keyDown(field, { key: 'Enter' })
      fireEvent(field, enter)
      expect(enter.defaultPrevented).toBe(true)
      const letter = createEvent.keyDown(field, { key: 'a' })
      fireEvent(field, letter)
      expect(letter.defaultPrevented).toBe(false)
    }
  })
})
