import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ServicesProvider, type Services } from './hooks/services'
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
} as unknown as Services

function renderApp() {
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter>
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
})
