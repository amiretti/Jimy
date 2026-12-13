import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AccountPage } from './AccountPage'

afterEach(cleanup)

const user = { id: 'u1', name: 'Ana Pérez', email: 'ana@example.com' }

function renderPage(onSignOut: () => Promise<void>) {
  return render(
    <MemoryRouter>
      <AccountPage user={user} onSignOut={onSignOut} />
    </MemoryRouter>,
  )
}

describe('AccountPage', () => {
  it('muestra el nombre y el email de Google', () => {
    renderPage(async () => {})
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Mi cuenta')
    expect(screen.getByText('Ana Pérez')).toBeDefined()
    expect(screen.getByText('ana@example.com')).toBeDefined()
  })

  it('mientras cierra sesión lo indica en el botón', () => {
    renderPage(() => new Promise<void>(() => {}))
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(screen.getByRole('button', { name: 'Cerrando sesión…' }).getAttribute('aria-disabled')).toBe('true')
  })

  it('si falla muestra el error y vuelve a habilitar el botón', async () => {
    renderPage(() => Promise.reject(new Error('sin conexión')))
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect((await screen.findByRole('alert')).textContent).toBe('sin conexión')
    expect(screen.getByRole('button', { name: 'Cerrar sesión' }).getAttribute('aria-disabled')).toBeNull()
  })
})
