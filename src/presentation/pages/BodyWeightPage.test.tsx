import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ServicesProvider, type Services } from '../hooks/services'
import { BodyWeightPage } from './BodyWeightPage'

afterEach(cleanup)

const never = () => new Promise<never>(() => {})

function renderPage(progress: Partial<Services['progress']>) {
  return render(
    <ServicesProvider services={{ progress } as unknown as Services}>
      <BodyWeightPage />
    </ServicesProvider>,
  )
}

function submit(weight: string) {
  fireEvent.change(screen.getByLabelText('Peso (kg)'), { target: { value: weight } })
  fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
}

describe('BodyWeightPage', () => {
  it('mientras carga la tendencia muestra un skeleton y lo anuncia', () => {
    renderPage({ bodyWeightTrend: never })
    expect(screen.getByRole('status').textContent).toBe('Cargando tu tendencia de peso…')
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeDefined()
  })

  it('mientras guarda el peso lo indica en el botón', async () => {
    renderPage({ bodyWeightTrend: async () => [], logBodyWeight: never })
    await screen.findByText('Todavía no hay datos para graficar.')
    submit('80')
    expect(screen.getByRole('button', { name: 'Guardando…' }).getAttribute('aria-disabled')).toBe('true')
  })

  it('al guardar confirma "Peso guardado.", como antes', async () => {
    renderPage({ bodyWeightTrend: async () => [], logBodyWeight: async () => {} })
    await screen.findByText('Todavía no hay datos para graficar.')
    submit('80')
    expect(await screen.findByText('Peso guardado.')).toBeDefined()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('después de guardar, la tendencia que se veía queda a la vista mientras se actualiza', async () => {
    const trend = vi
      .fn()
      .mockResolvedValueOnce([{ date: '2026-12-20', weightKg: 80, movingAvg7: 80 }])
      .mockReturnValue(never())
    renderPage({ bodyWeightTrend: trend, logBodyWeight: async () => {} })
    expect(await screen.findByText('Tendencia (media móvil de 7 días)')).toBeDefined()
    submit('79')
    await screen.findByText('Peso guardado.')
    expect(trend).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Tendencia (media móvil de 7 días)')).toBeDefined()
    expect(screen.queryByRole('status', { name: 'Cargando tu tendencia de peso…' })).toBeNull()
  })

  it('si falla al guardar lo muestra como error', async () => {
    renderPage({ bodyWeightTrend: async () => [], logBodyWeight: () => Promise.reject(new Error('El peso tiene que ser mayor a 0.')) })
    await screen.findByText('Todavía no hay datos para graficar.')
    submit('0')
    expect((await screen.findByRole('alert')).textContent).toBe('El peso tiene que ser mayor a 0.')
  })

  it('si falla la carga de la tendencia lo dice y "Reintentar" vuelve a pedirla', async () => {
    const trend = vi.fn().mockRejectedValueOnce(new Error('sin red')).mockResolvedValue([])
    renderPage({ bodyWeightTrend: trend })
    expect((await screen.findByRole('alert')).textContent).toBe('No se pudo cargar tu tendencia de peso.')
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(await screen.findByText('Todavía no hay datos para graficar.')).toBeDefined()
    expect(trend).toHaveBeenCalledTimes(2)
  })
})
