import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { LastPerformance } from '@domain/session/session'
import { ServicesProvider, type Services } from '../hooks/services'
import { ExercisePage } from './ExercisePage'

afterEach(cleanup)

function renderPage(history: (exerciseId: string) => Promise<LastPerformance[]>) {
  const services = { progress: { history } } as unknown as Services
  return render(
    <ServicesProvider services={services}>
      <MemoryRouter initialEntries={['/ejercicio/e1']}>
        <Routes>
          <Route path="/ejercicio/:exerciseId" element={<ExercisePage />} />
        </Routes>
      </MemoryRouter>
    </ServicesProvider>,
  )
}

describe('ExercisePage', () => {
  it('sin registros lo dice, y el link para volver es como en las demás pantallas', async () => {
    renderPage(async () => [])
    expect(await screen.findByText('Sin registros todavía.')).toBeDefined()
    const back = screen.getByRole('link', { name: 'Volver a Hoy' })
    expect(back.getAttribute('href')).toBe('/')
    expect(back.className).toBe('back-link')
  })

  it('si falla la carga lo dice (no queda cargando para siempre) y "Reintentar" vuelve a pedirla', async () => {
    const history = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValue([])
    renderPage(history)
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo cargar la evolución.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Sin registros todavía.')).toBeDefined()
    expect(history).toHaveBeenCalledTimes(2)
    expect(history).toHaveBeenCalledWith('e1')
  })
})
