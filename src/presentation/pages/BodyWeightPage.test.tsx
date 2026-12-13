import { afterEach, describe, expect, it } from 'vitest'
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
  })
})
