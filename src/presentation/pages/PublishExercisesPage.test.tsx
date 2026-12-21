import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Exercise } from '@domain/catalog/exercise'
import { ExerciseNotPublishableError } from '@application/use-cases/routine-use-cases'
import { ServicesProvider, type Services } from '../hooks/services'
import { PublishExercisesPage } from './PublishExercisesPage'

afterEach(cleanup)

const exercise = (id: string, name: string, over: Partial<Exercise> = {}): Exercise => ({
  id,
  name,
  slug: id,
  aliases: [],
  muscleGroups: [],
  defaultLoadType: 'kg',
  ...over,
})

const pending: Exercise[] = [
  exercise('e1', 'Curl martillo', { muscleGroups: ['bíceps', 'antebrazo'], equipment: 'mancuernas' }),
  exercise('e2', 'Remo Gironda'),
]

function renderPage({
  isAdmin = true,
  listExercisesToPublish = async (): Promise<Exercise[]> => pending,
  publishExercise = async (): Promise<void> => {},
}: {
  isAdmin?: boolean
  listExercisesToPublish?: () => Promise<Exercise[]>
  publishExercise?: (id: string) => Promise<void>
} = {}) {
  const list = vi.fn(listExercisesToPublish)
  const publish = vi.fn(publishExercise)
  const services = { routines: { listExercisesToPublish: list, publishExercise: publish } } as unknown as Services
  render(
    <ServicesProvider services={services}>
      <MemoryRouter>
        <PublishExercisesPage isAdmin={isAdmin} />
      </MemoryRouter>
    </ServicesProvider>,
  )
  return { list, publish }
}

const items = () => within(screen.getByRole('list')).getAllByRole('listitem')

describe('PublishExercisesPage', () => {
  it('a quien no es admin no le muestra nada para publicar, ni lo pide', () => {
    const { list } = renderPage({ isAdmin: false })
    expect(screen.getByRole('heading', { level: 1, name: 'Ejercicios para publicar' })).toBeDefined()
    expect(screen.getByText('Esta sección es solo para el admin.')).toBeDefined()
    expect(list).not.toHaveBeenCalled()
  })

  it('al admin le lista los ejercicios sin publicar de todos, con sus datos', async () => {
    renderPage()
    await screen.findByRole('list')
    expect(items().map((li) => within(li).getByRole('heading', { level: 2 }).textContent)).toEqual([
      'Curl martillo',
      'Remo Gironda',
    ])
    expect(within(items()[0]!).getByText('bíceps, antebrazo · mancuernas')).toBeDefined()
  })

  it('sin ejercicios para publicar, lo dice', async () => {
    renderPage({ listExercisesToPublish: async () => [] })
    expect(await screen.findByText('No hay ejercicios para publicar.')).toBeDefined()
  })

  it('si no se pudieron cargar, lo dice', async () => {
    renderPage({ listExercisesToPublish: () => Promise.reject(new Error('sin red')) })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudieron cargar los ejercicios para publicar.')
  })

  it('"Publicar" pide confirmación y explica que el autor ya no lo va a poder cambiar', async () => {
    const { publish } = renderPage()
    await screen.findByRole('list')
    const trigger = within(items()[0]!).getByRole('button', { name: 'Publicar Curl martillo' })
    fireEvent.click(trigger)
    const question = screen.getByRole('group', { name: /¿Publicar «Curl martillo»\?/ })
    expect(question.textContent).toContain('Lo van a ver todos y su autor ya no lo va a poder modificar ni eliminar.')
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(within(question).getByRole('button', { name: 'Cancelar' }))
    expect(publish).not.toHaveBeenCalled()
  })

  it('al confirmar, lo publica, lo saca de la lista, lo anuncia y el foco va al título', async () => {
    const { publish } = renderPage()
    await screen.findByRole('list')
    fireEvent.click(screen.getByRole('button', { name: 'Publicar Curl martillo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, publicar' }))
    expect(await screen.findByText('«Curl martillo» publicado.')).toBeDefined()
    expect(publish).toHaveBeenCalledWith('e1')
    expect(items().map((li) => within(li).getByRole('heading', { level: 2 }).textContent)).toEqual(['Remo Gironda'])
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Ejercicios para publicar' }))
  })

  it('publicar el último que quedaba muestra que no hay más', async () => {
    renderPage({ listExercisesToPublish: async () => [pending[0]!] })
    await screen.findByRole('list')
    fireEvent.click(screen.getByRole('button', { name: 'Publicar Curl martillo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, publicar' }))
    expect(await screen.findByText('No hay ejercicios para publicar.')).toBeDefined()
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('si ya no se puede publicar (ya lo publicaron o lo eliminaron), lo dice y no lo saca de la lista', async () => {
    renderPage({ publishExercise: () => Promise.reject(new ExerciseNotPublishableError()) })
    await screen.findByRole('list')
    fireEvent.click(screen.getByRole('button', { name: 'Publicar Curl martillo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, publicar' }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Este ejercicio ya no se puede publicar: ya lo publicaron o lo eliminaron.',
    )
    expect(items()).toHaveLength(2)
  })

  it('si falla por otra causa, pide probar de nuevo', async () => {
    renderPage({ publishExercise: () => Promise.reject(new Error('sin red')) })
    await screen.findByRole('list')
    fireEvent.click(screen.getByRole('button', { name: 'Publicar Curl martillo' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sí, publicar' }))
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo publicar el ejercicio. Probá de nuevo.')
  })
})
