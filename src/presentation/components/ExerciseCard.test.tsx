import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { RoutineItem } from '@domain/routine/routine'
import { ExerciseCard } from './ExerciseCard'

afterEach(cleanup)

const item: RoutineItem = {
  id: 'i1',
  position: 1,
  kind: 'exercise',
  exerciseId: 'e1',
  name: 'Press de banco plano',
  sets: { min: 3, max: 3 },
  reps: { min: 6, max: 8 },
  load: { type: 'kg', min: 30, max: 60 },
  perSide: false,
}

function renderCard(props: Partial<Parameters<typeof ExerciseCard>[0]> = {}) {
  return render(
    <MemoryRouter>
      <ExerciseCard item={item} logs={[]} disabled={false} onLog={async () => {}} onResolve={async () => {}} {...props} />
    </MemoryRouter>,
  )
}

describe('ExerciseCard', () => {
  it('mientras registra la serie muestra "Guardando…", conserva el foco y no admite otro toque', async () => {
    let finish = () => {}
    const onLog = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    renderCard({ onLog })

    const button = screen.getByRole('button', { name: 'Registrar serie 1' })
    button.focus()
    fireEvent.click(button)

    expect(button.textContent).toBe('Guardando…')
    expect(button.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(button)
    fireEvent.click(button)
    expect(onLog).toHaveBeenCalledTimes(1)

    finish()
    expect(await screen.findByRole('button', { name: 'Registrar serie 1' })).toBe(button)
  })

  it('mientras saltea el ejercicio lo indica en el botón', () => {
    renderCard({ onResolve: () => new Promise<void>(() => {}) })
    fireEvent.click(screen.getByRole('button', { name: 'Saltear' }))
    expect(screen.getByRole('button', { name: 'Guardando…' }).getAttribute('aria-disabled')).toBe('true')
  })

  it('con disabled deshabilita las acciones, como antes', () => {
    renderCard({ disabled: true })
    expect((screen.getByRole('button', { name: 'Registrar serie 1' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Saltear' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
