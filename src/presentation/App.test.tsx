import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ServicesProvider, type Services } from './hooks/services'
import { newRoutineDraft } from '@domain/routine/routine-draft'
import { App } from './App'

afterEach(cleanup)

const services = {
  auth: {
    currentUser: async () => ({ id: 'u1', name: 'Ana Pérez', email: 'ana@example.com' }),
    onChange: () => () => {},
    signInWithGoogle: async () => {},
    signOut: async () => {},
  },
  session: { loadToday: () => new Promise(() => {}) },
  routines: {
    getRoutine: async () => ({ id: 'r1', number: 1, name: 'Rutina noviembre', active: false, days: [] }),
    newRoutineDraft: async () => newRoutineDraft(4, '2026-12-14'),
    listRoutines: async () => [],
    listMyExercises: async () => [],
    getMyExercise: async () => ({
      id: 'e1',
      name: 'Curl martillo',
      slug: 'curl-martillo-u-0a1b2c3d',
      aliases: [],
      muscleGroups: [],
      defaultLoadType: 'kg',
      published: false,
    }),
  },
} as unknown as Services

function renderApp(path = '/') {
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </ServicesProvider>,
  )
}

describe('App', () => {
  it('el header muestra el avatar con un enlace a Mi cuenta', async () => {
    renderApp()
    const link = await screen.findByRole('link', { name: 'Tu cuenta: Ana Pérez' })
    expect(link.getAttribute('href')).toBe('/cuenta')
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Tu cuenta: Ana Pérez' })).toBe(link)
  })

  it('la navegación inferior queda solo para navegar: Hoy, Rutinas, Ejercicios y Peso, sin Salir', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Principal' })
    expect(within(nav).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Hoy', '/'],
      ['Rutinas', '/rutinas'],
      ['Ejercicios', '/ejercicios'],
      ['Peso', '/peso'],
    ])
    expect(within(nav).queryByRole('button', { name: 'Salir' })).toBeNull()
  })

  it('la pestaña Ejercicios abre Mis ejercicios y queda marcada como la actual', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Principal' })
    fireEvent.click(within(nav).getByRole('link', { name: 'Ejercicios' }))
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Mis ejercicios')
    expect(within(nav).getByRole('link', { name: 'Ejercicios' }).getAttribute('aria-current')).toBe('page')
    expect(within(nav).getByRole('link', { name: 'Hoy' }).getAttribute('aria-current')).toBeNull()
  })

  it('las otras pestañas siguen abriendo su pantalla', async () => {
    renderApp('/ejercicios')
    const nav = await screen.findByRole('navigation', { name: 'Principal' })
    fireEvent.click(within(nav).getByRole('link', { name: 'Rutinas' }))
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Mis rutinas')
    expect(within(nav).getByRole('link', { name: 'Rutinas' }).getAttribute('aria-current')).toBe('page')
    expect(within(nav).getByRole('link', { name: 'Ejercicios' }).getAttribute('aria-current')).toBeNull()
  })

  it('/ejercicios/:exerciseId/editar abre la edición del ejercicio, con la pestaña Ejercicios marcada', async () => {
    renderApp('/ejercicios/e1/editar')
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Modificar ejercicio')
    const nav = screen.getByRole('navigation', { name: 'Principal' })
    expect(within(nav).getByRole('link', { name: 'Ejercicios' }).getAttribute('aria-current')).toBe('page')
  })

  it('/rutinas/nueva abre el formulario de una rutina nueva', async () => {
    renderApp('/rutinas/nueva')
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('Nueva rutina')
  })

  it('/rutinas/:routineId sigue mostrando el detalle de la rutina', async () => {
    renderApp('/rutinas/r1')
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toContain('Rutina noviembre')
  })
})
