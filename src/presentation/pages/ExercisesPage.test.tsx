import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, type InitialEntry } from 'react-router-dom'
import type { Exercise, ExerciseDraft, OwnExercise } from '@domain/catalog/exercise'
import { ServicesProvider, type Services } from '../hooks/services'
import { ExercisesPage } from './ExercisesPage'

afterEach(cleanup)

const exercise = (id: string, name: string, over: Partial<OwnExercise> = {}): OwnExercise => ({
  id,
  name,
  slug: id,
  aliases: [],
  muscleGroups: [],
  defaultLoadType: 'kg',
  published: false,
  ...over,
})

const mine: OwnExercise[] = [
  exercise('e1', 'Curl martillo', { muscleGroups: ['bíceps', 'antebrazo'], equipment: 'mancuernas' }),
  exercise('e2', 'Remo Gironda', { published: true }),
]

const never = () => new Promise<never>(() => {})

function HistoryState() {
  return <p data-testid="historial">{JSON.stringify(useLocation().state)}</p>
}

function renderPage({
  entry = '/ejercicios',
  listMyExercises = async (): Promise<OwnExercise[]> => mine,
  createExercise = async (draft: ExerciseDraft): Promise<Exercise> => ({
    id: 'e9',
    name: draft.name,
    slug: 'e9',
    aliases: [],
    muscleGroups: [],
    defaultLoadType: 'kg',
  }),
}: {
  entry?: InitialEntry
  listMyExercises?: () => Promise<OwnExercise[]>
  createExercise?: (draft: ExerciseDraft) => Promise<Exercise>
} = {}) {
  const create = vi.fn(createExercise)
  const services = { routines: { listMyExercises, createExercise: create } } as unknown as Services
  render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route
            path="/ejercicios"
            element={
              <>
                <ExercisesPage />
                <HistoryState />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
  return { create }
}

const items = () => within(screen.getByRole('list')).getAllByRole('listitem')

describe('ExercisesPage', () => {
  it('se titula "Mis ejercicios"', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Mis ejercicios' })).toBeDefined()
    await screen.findByRole('list')
  })

  it('lista los propios, publicados o no, con el estado en texto', async () => {
    renderPage()
    await screen.findByRole('list')
    expect(items().map((li) => within(li).getByRole('heading', { level: 2 }).textContent)).toEqual(['Curl martillo', 'Remo Gironda'])
    expect(within(items()[0]!).getByText('Sin publicar')).toBeDefined()
    expect(within(items()[1]!).getByText('Publicado')).toBeDefined()
  })

  it('el estado describe el link del ejercicio, así se oye al recorrer los links', async () => {
    renderPage()
    const link = await screen.findByRole('link', { name: 'Remo Gironda' })
    expect(link.getAttribute('aria-describedby')).toBeTruthy()
    expect(document.getElementById(link.getAttribute('aria-describedby')!)?.textContent).toBe('Publicado')
  })

  it('muestra los grupos musculares y el equipamiento si los tiene', async () => {
    renderPage()
    await screen.findByRole('list')
    expect(items()[0]!.textContent).toContain('bíceps, antebrazo')
    expect(items()[0]!.textContent).toContain('mancuernas')
  })

  it('cada ejercicio abre su detalle', async () => {
    renderPage()
    expect((await screen.findByRole('link', { name: 'Curl martillo' })).getAttribute('href')).toBe('/ejercicio/e1')
    expect(screen.getByRole('link', { name: 'Remo Gironda' }).getAttribute('href')).toBe('/ejercicio/e2')
  })

  it('"Modificar" aparece solo en los sin publicar y abre su edición', async () => {
    renderPage()
    await screen.findByRole('list')
    const edit = within(items()[0]!).getByRole('link', { name: 'Modificar Curl martillo' })
    expect(edit.getAttribute('href')).toBe('/ejercicios/e1/editar')
    // Uno publicado ya no lo modifica su autor, solo el admin: no se ofrece la acción.
    expect(within(items()[1]!).queryByRole('link', { name: /^Modificar/ })).toBeNull()
    expect(within(items()[1]!).getAllByRole('link')).toHaveLength(1)
  })

  it('al volver de modificar un ejercicio, lo anuncia y saca solo el aviso del historial', async () => {
    renderPage({ entry: { pathname: '/ejercicios', state: { notice: 'Ejercicio modificado.', otro: 1 } } })
    await screen.findByRole('list')
    expect(screen.getByText('Ejercicio modificado.').getAttribute('aria-live')).toBe('polite')
    // Recargar o volver a esta entrada no repite el aviso; el resto del estado queda.
    await waitFor(() => expect(screen.getByTestId('historial').textContent).toBe('{"otro":1}'))
  })

  it('mientras carga muestra el skeleton y lo anuncia', () => {
    renderPage({ listMyExercises: never })
    expect(screen.getByRole('status').textContent).toBe('Cargando tus ejercicios…')
    expect(document.querySelector('.card--skeleton')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Nuevo ejercicio' })).toBeNull()
  })

  it('si falla la carga lo avisa', async () => {
    renderPage({ listMyExercises: () => Promise.reject(new Error('sin red')) })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudieron cargar tus ejercicios.')
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('sin ejercicios muestra el aviso y la acción para crear el primero', async () => {
    renderPage({ listMyExercises: async () => [] })
    expect(await screen.findByText('Todavía no creaste ejercicios.')).toBeDefined()
    expect(screen.getAllByRole('button', { name: 'Nuevo ejercicio' })).toHaveLength(1)
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('"Nuevo ejercicio" abre el alta en el lugar, con el nombre vacío y enfocado', async () => {
    renderPage()
    const open = await screen.findByRole('button', { name: 'Nuevo ejercicio' })
    expect(open.getAttribute('type')).toBe('button')
    fireEvent.click(open)
    expect(screen.getByRole('group', { name: 'Nuevo ejercicio' })).toBeDefined()
    const name = screen.getByRole('textbox', { name: 'Nombre del ejercicio nuevo' }) as HTMLInputElement
    expect(name.value).toBe('')
    expect(document.activeElement).toBe(name)
    // El botón que lo abrió no queda repetido mientras el alta está abierta.
    expect(screen.queryByRole('button', { name: 'Nuevo ejercicio' })).toBeNull()
    for (const button of within(screen.getByRole('group', { name: 'Nuevo ejercicio' })).getAllByRole('button')) {
      expect(button.getAttribute('type')).toBe('button')
    }
  })

  it('al crear, el ejercicio entra en orden y sin publicar, se anuncia y el foco va a su link', async () => {
    const { create } = renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo ejercicio' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Nombre del ejercicio nuevo' }), { target: { value: 'Peso muerto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear ejercicio' }))

    const link = await screen.findByRole('link', { name: 'Peso muerto' })
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Peso muerto' }))
    expect(items().map((li) => within(li).getByRole('heading', { level: 2 }).textContent)).toEqual([
      'Curl martillo',
      'Peso muerto',
      'Remo Gironda',
    ])
    expect(within(items()[1]!).getByText('Sin publicar')).toBeDefined()
    expect(screen.getByText('Ejercicio creado.').getAttribute('aria-live')).toBe('polite')
    expect(screen.queryByRole('group', { name: 'Nuevo ejercicio' })).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(link))
  })

  it('abrir otra alta limpia el aviso, así el siguiente "Ejercicio creado." se vuelve a anunciar', async () => {
    renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo ejercicio' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Nombre del ejercicio nuevo' }), { target: { value: 'Peso muerto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear ejercicio' }))
    await screen.findByText('Ejercicio creado.')

    fireEvent.click(screen.getByRole('button', { name: 'Nuevo ejercicio' }))
    expect(screen.queryByText('Ejercicio creado.')).toBeNull()
  })

  it('desde la lista vacía, el primero creado reemplaza el aviso', async () => {
    renderPage({ listMyExercises: async () => [] })
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo ejercicio' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Nombre del ejercicio nuevo' }), { target: { value: 'Peso muerto' } })
    fireEvent.click(screen.getByRole('button', { name: 'Crear ejercicio' }))
    await screen.findByRole('link', { name: 'Peso muerto' })
    expect(screen.queryByText('Todavía no creaste ejercicios.')).toBeNull()
  })

  it('"Cancelar" cierra el alta sin crear y devuelve el foco a "Nuevo ejercicio"', async () => {
    const { create } = renderPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo ejercicio' }))
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByRole('group', { name: 'Nuevo ejercicio' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Nuevo ejercicio' }))
    expect(create).not.toHaveBeenCalled()
  })
})
