import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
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

  it('salteado: lo dice en texto y la tarjeta lleva el borde teal, no el volt de hecho', () => {
    renderCard({ status: 'skipped' })
    expect(screen.getByText('Salteado')).toBeDefined()
    const card = screen.getByRole('article')
    expect(card.classList.contains('card--skipped')).toBe(true)
    expect(card.classList.contains('card--done')).toBe(false)
  })

  it('hecho: la tarjeta lleva el borde volt, el tilde queda marcado y no dice "Salteado"', () => {
    renderCard({ status: 'done' })
    expect(screen.getByRole('article').classList.contains('card--done')).toBe(true)
    expect((screen.getByRole('checkbox', { name: 'Hecho' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.queryByText('Salteado')).toBeNull()
  })

  it('con disabled deshabilita las acciones, como antes', () => {
    renderCard({ disabled: true })
    expect((screen.getByRole('button', { name: 'Registrar serie 1' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Saltear' }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('ExerciseCard: swipe', () => {
  const WIDTH = 300 // el umbral (40 %) es 120 px

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: WIDTH } as DOMRect)
  })
  afterEach(() => vi.restoreAllMocks())

  const card = () => screen.getByRole('article')
  const pointer = (clientX: number, clientY: number) => ({ pointerId: 1, isPrimary: true, button: 0, clientX, clientY })

  /** Arrastra desde (x, 100) en pasos: el primero decide el eje, como el dedo. */
  function drag(target: Element, steps: readonly (readonly [number, number])[], { x = 200, release = true } = {}) {
    fireEvent.pointerDown(target, pointer(x, 100))
    for (const [dx, dy] of steps) fireEvent.pointerMove(target, pointer(x + dx, 100 + dy))
    const [dx, dy] = steps[steps.length - 1]!
    if (release) fireEvent.pointerUp(target, pointer(x + dx, 100 + dy))
  }

  it('deslizar a la derecha pasado el 40 % del ancho lo marca hecho', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    drag(card(), [[20, 0], [130, 0]])
    expect(onResolve).toHaveBeenCalledWith('done')
  })

  it('deslizar a la izquierda pasado el 40 % lo saltea', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    drag(card(), [[-20, 0], [-130, 0]])
    expect(onResolve).toHaveBeenCalledWith('skipped')
  })

  it('soltando antes del 40 % no resuelve y la tarjeta vuelve a su lugar', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    drag(card(), [[20, 0], [110, 0]])
    expect(onResolve).not.toHaveBeenCalled()
    expect(card().style.transform).toBe('')
    expect(screen.queryByText('Saltear', { selector: '.swipe__hint' })).toBeNull()
  })

  it('mientras se arrastra, la tarjeta sigue al dedo y muestra en texto el resultado', () => {
    renderCard()
    drag(card(), [[20, 0], [60, 0]], { release: false })
    expect(card().style.transform).toBe('translateX(60px)')
    const hint = screen.getByText('Hecho', { selector: '.swipe__hint' })
    // Lectores de pantalla: el swipe no se ofrece; quedan el tilde y "Saltear".
    expect(hint.getAttribute('aria-hidden')).toBe('true')
    fireEvent.pointerMove(card(), pointer(140, 100))
    expect(screen.getByText('Saltear', { selector: '.swipe__hint' })).toBeDefined()
  })

  it('con touch, un gesto que empieza sobre el texto de la tarjeta también resuelve', () => {
    // El dedo queda capturado en el título; al confirmarse horizontal, la tarjeta toma la captura y el título recibe
    // lostpointercapture, que burbujea. Eso no es perder el gesto.
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    const title = screen.getByRole('heading', { name: /Press de banco plano/ })
    fireEvent.pointerDown(title, pointer(200, 100))
    fireEvent.pointerMove(title, pointer(220, 100))
    fireEvent(title, new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 1 }))
    fireEvent.pointerMove(card(), pointer(260, 100))
    expect(card().style.transform).toBe('translateX(60px)')
    fireEvent.pointerUp(card(), pointer(330, 100))
    expect(onResolve).toHaveBeenCalledWith('done')
  })

  it('si el movimiento arranca vertical es scroll: el swipe no se activa', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    drag(card(), [[5, 30], [200, 40]])
    expect(onResolve).not.toHaveBeenCalled()
    expect(card().style.transform).toBe('')
  })

  it('un arrastre horizontal desde un control también resuelve, y el control no se dispara', () => {
    const controls = [
      () => screen.getByRole('button', { name: 'Registrar serie 1' }),
      () => screen.getByRole('checkbox', { name: 'Hecho' }),
      () => screen.getByRole('spinbutton', { name: /Peso/ }),
      () => document.querySelector('.stepper button')!,
      () => screen.getByRole('link', { name: 'Ver evolución' }),
    ]
    for (const control of controls) {
      const onLog = vi.fn(async () => {})
      const onResolve = vi.fn(async () => {})
      const onSwipe = vi.fn(async () => {})
      renderCard({ onLog, onResolve, onSwipe })
      const start = control()
      drag(start, [[20, 0], [200, 0]])
      // Si el navegador igual manda el click del puntero al soltar, se cancela y no llega al control (ni navega el link).
      const notCanceled = fireEvent.click(start, { detail: 1 })
      expect(notCanceled).toBe(false)
      expect(onSwipe).toHaveBeenCalledWith('done')
      expect(onLog).not.toHaveBeenCalled()
      expect(onResolve).not.toHaveBeenCalled()
      cleanup()
    }
  })

  it('después de un swipe, el teclado sigue activando los controles', async () => {
    const onLog = vi.fn(async () => {})
    renderCard({ onLog, onSwipe: async () => {} })
    const button = screen.getByRole('button', { name: 'Registrar serie 1' })
    drag(button, [[20, 0], [200, 0]])
    await act(async () => {}) // termina de guardar el swipe
    fireEvent.click(button, { detail: 0 }) // Enter o Espacio
    expect(onLog).toHaveBeenCalledTimes(1)
  })

  it('un toque corto sobre un control sigue siendo un toque', () => {
    const onLog = vi.fn(async () => {})
    const onSwipe = vi.fn(async () => {})
    renderCard({ onLog, onSwipe })
    const button = screen.getByRole('button', { name: 'Registrar serie 1' })
    drag(button, [[4, 2]])
    fireEvent.click(button, { detail: 1 })
    expect(onLog).toHaveBeenCalledTimes(1)
    expect(onSwipe).not.toHaveBeenCalled()
  })

  it('un campo que se está editando (con foco) no arranca swipe', () => {
    const onSwipe = vi.fn(async () => {})
    renderCard({ onSwipe })
    const input = screen.getByRole('spinbutton', { name: /Peso/ })
    input.focus()
    drag(input, [[20, 0], [200, 0]])
    expect(onSwipe).not.toHaveBeenCalled()
  })

  it('un gesto que empieza a menos de 24 px del borde de la pantalla no es swipe', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    drag(card(), [[20, 0], [200, 0]], { x: 10 })
    drag(card(), [[-20, 0], [-200, 0]], { x: window.innerWidth - 10 })
    expect(onResolve).not.toHaveBeenCalled()
  })

  it('hacia el estado que ya tiene no hace nada', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ status: 'done', onResolve })
    drag(card(), [[20, 0], [200, 0]])
    expect(onResolve).not.toHaveBeenCalled()
    drag(card(), [[-20, 0], [-200, 0]])
    expect(onResolve).toHaveBeenCalledWith('skipped')
  })

  it('con disabled no hay swipe', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ disabled: true, onResolve })
    drag(card(), [[20, 0], [200, 0]])
    expect(onResolve).not.toHaveBeenCalled()
    expect(card().style.transform).toBe('')
  })

  it('si la tarjeta se bloquea mientras se arrastra (otra acción en curso), al soltar no resuelve', () => {
    const onResolve = vi.fn(async () => {})
    const { rerender } = renderCard({ onResolve })
    drag(card(), [[20, 0], [200, 0]], { release: false })
    rerender(
      <MemoryRouter>
        <ExerciseCard item={item} logs={[]} disabled onLog={async () => {}} onResolve={onResolve} />
      </MemoryRouter>,
    )
    fireEvent.pointerUp(card(), pointer(400, 100))
    expect(onResolve).not.toHaveBeenCalled()
    expect(card().style.transform).toBe('')
  })

  it('si el navegador cancela el gesto o se pierde la captura, la tarjeta vuelve a su lugar sin resolver', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    drag(card(), [[20, 0], [200, 0]], { release: false })
    fireEvent.pointerCancel(card(), pointer(400, 100))
    expect(card().style.transform).toBe('')
    drag(card(), [[20, 0], [200, 0]], { release: false })
    fireEvent(card(), new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 1 }))
    expect(card().style.transform).toBe('')
    fireEvent.pointerUp(card(), pointer(400, 100))
    expect(onResolve).not.toHaveBeenCalled()
  })

  it('si la tarjeta se bloquea, el próximo movimiento la devuelve a su lugar', () => {
    const onResolve = vi.fn(async () => {})
    const { rerender } = renderCard({ onResolve })
    drag(card(), [[20, 0], [100, 0]], { release: false })
    rerender(
      <MemoryRouter>
        <ExerciseCard item={item} logs={[]} disabled onLog={async () => {}} onResolve={onResolve} />
      </MemoryRouter>,
    )
    fireEvent.pointerMove(card(), pointer(400, 100))
    expect(card().style.transform).toBe('')
    fireEvent.pointerUp(card(), pointer(400, 100))
    expect(onResolve).not.toHaveBeenCalled()
  })

  it('perder la captura de otro puntero no corta el gesto', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    drag(card(), [[20, 0], [200, 0]], { release: false })
    fireEvent(card(), new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 2 }))
    expect(card().style.transform).toBe('translateX(200px)')
    fireEvent.pointerUp(card(), pointer(400, 100))
    expect(onResolve).toHaveBeenCalledWith('done')
  })

  it('con onSwipe, el swipe resuelve por ahí (para poder deshacerlo) y el tilde sigue por onResolve', () => {
    const onResolve = vi.fn(async () => {})
    const onSwipe = vi.fn(async () => {})
    renderCard({ onResolve, onSwipe })
    drag(card(), [[-20, 0], [-200, 0]])
    expect(onSwipe).toHaveBeenCalledWith('skipped')
    expect(onResolve).not.toHaveBeenCalled()
  })

  it('al resolver con swipe vibra corto donde el navegador lo soporta', () => {
    const vibrate = vi.fn(() => true)
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
    try {
      renderCard()
      drag(card(), [[20, 0], [100, 0]])
      expect(vibrate).not.toHaveBeenCalled()
      drag(card(), [[20, 0], [200, 0]])
      expect(vibrate).toHaveBeenCalledTimes(1)
    } finally {
      delete (navigator as { vibrate?: unknown }).vibrate
    }
  })

  it('sin vibración en el navegador (iOS), el swipe resuelve igual', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ onResolve })
    expect('vibrate' in navigator).toBe(false)
    drag(card(), [[20, 0], [200, 0]])
    expect(onResolve).toHaveBeenCalledWith('done')
  })

  it('el amago muestra "Hecho" detrás de la tarjeta, sin anunciarlo, y avisa cuando termina', () => {
    const onPeekEnd = vi.fn()
    const onResolve = vi.fn(async () => {})
    const { container } = renderCard({ peek: true, onPeekEnd, onResolve })
    expect(container.querySelector('.swipe')?.classList.contains('swipe--peek')).toBe(true)
    expect(screen.getByText('Hecho', { selector: '.swipe__hint' }).getAttribute('aria-hidden')).toBe('true')
    fireEvent.animationEnd(card())
    expect(onPeekEnd).toHaveBeenCalledTimes(1)
    expect(onResolve).not.toHaveBeenCalled()
  })

  it('empezar a arrastrar durante el amago lo termina, para que la tarjeta siga al dedo', () => {
    const onPeekEnd = vi.fn()
    renderCard({ peek: true, onPeekEnd })
    fireEvent.pointerDown(card(), pointer(200, 100))
    expect(onPeekEnd).not.toHaveBeenCalled()
    fireEvent.pointerMove(card(), pointer(220, 100))
    expect(onPeekEnd).toHaveBeenCalledTimes(1)
  })

  it('si la animación del amago se cancela, el amago termina igual', () => {
    const onPeekEnd = vi.fn()
    renderCard({ peek: true, onPeekEnd })
    fireEvent(card(), new Event('animationcancel'))
    expect(onPeekEnd).toHaveBeenCalledTimes(1)
  })

  it('una nota también se resuelve con swipe', () => {
    const onResolve = vi.fn(async () => {})
    renderCard({ item: { ...item, kind: 'note', exerciseId: undefined, name: 'Elongar' }, onResolve })
    drag(card(), [[20, 0], [200, 0]])
    expect(onResolve).toHaveBeenCalledWith('done')
  })
})
