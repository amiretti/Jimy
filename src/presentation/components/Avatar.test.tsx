import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { Avatar } from './Avatar'

afterEach(cleanup)

const photo = 'https://lh3.googleusercontent.com/a/foto'

describe('Avatar', () => {
  it('muestra la foto de Google como decorativa y sin referrer', () => {
    const { container } = render(<Avatar user={{ id: 'u1', name: 'Ana Pérez', avatarUrl: photo }} size={40} />)
    const img = container.querySelector('img')!
    expect(img.getAttribute('src')).toBe(photo)
    expect(img.getAttribute('alt')).toBe('')
    expect(img.getAttribute('referrerpolicy')).toBe('no-referrer')
  })

  it('sin foto muestra las iniciales del nombre', () => {
    const { container } = render(<Avatar user={{ id: 'u1', name: 'Ana María Pérez' }} size={40} />)
    expect(container.textContent).toBe('AP')
  })

  it('sin nombre usa la inicial del email', () => {
    const { container } = render(<Avatar user={{ id: 'u1', email: 'cuervo@example.com' }} size={40} />)
    expect(container.textContent).toBe('C')
  })

  it('si la foto no carga muestra las iniciales', () => {
    const { container } = render(<Avatar user={{ id: 'u1', name: 'Ana Pérez', avatarUrl: photo }} size={40} />)
    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toBeNull()
    expect(container.textContent).toBe('AP')
  })
})
