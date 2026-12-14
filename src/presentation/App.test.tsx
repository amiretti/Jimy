import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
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

  it('la navegación inferior queda solo para navegar: Hoy, Rutinas y Peso, sin Salir', async () => {
    renderApp()
    const nav = await screen.findByRole('navigation', { name: 'Principal' })
    expect(within(nav).getAllByRole('link').map((a) => a.textContent)).toEqual(['Hoy', 'Rutinas', 'Peso'])
    expect(within(nav).queryByRole('button', { name: 'Salir' })).toBeNull()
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
