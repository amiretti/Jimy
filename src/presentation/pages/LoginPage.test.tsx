import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LoginPage } from './LoginPage'

afterEach(cleanup)

describe('LoginPage', () => {
  it('mientras abre Google lo indica en el botón', () => {
    render(<LoginPage onSignIn={() => new Promise<void>(() => {})} />)
    fireEvent.click(screen.getByRole('button', { name: 'Entrar con Google' }))
    expect(screen.getByRole('button', { name: 'Abriendo Google…' }).getAttribute('aria-disabled')).toBe('true')
  })

  it('si falla muestra el error y vuelve a habilitar el botón, como antes', async () => {
    render(<LoginPage onSignIn={() => Promise.reject(new Error('popup bloqueado'))} />)
    fireEvent.click(screen.getByRole('button', { name: 'Entrar con Google' }))
    expect((await screen.findByRole('alert')).textContent).toBe('popup bloqueado')
    expect(screen.getByRole('button', { name: 'Entrar con Google' }).getAttribute('aria-disabled')).toBeNull()
  })
})
