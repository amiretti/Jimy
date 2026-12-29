import { useRef, useState, type MouseEvent, type PointerEvent } from 'react'

/** Desplazamiento mínimo antes de decidir el eje: hasta acá, un toque o un temblor del dedo no es gesto. */
const SLOP = 10
/** Cerca del borde de la pantalla, el gesto es el "atrás" de iOS y Android. */
const EDGE = 24
/**
 * Un gesto que empieza sobre un campo que se está editando es de ese campo (mover el cursor, seleccionar). Desde
 * cualquier otro lugar de la tarjeta, controles incluidos, un arrastre horizontal es swipe; un toque sigue siendo toque.
 */
const EXCLUDED = 'input:focus, textarea:focus, select'

interface Drag {
  readonly pointerId: number
  readonly x: number
  readonly y: number
  axis?: 'x' | 'y'
}

/**
 * Swipe horizontal con pointer events nativos. Al soltar, `onRelease` recibe el desplazamiento y el ancho del
 * elemento; qué significa lo decide quien lo usa (la regla vive en domain). Si el movimiento arranca vertical, es
 * scroll y se abandona (con `touch-action: pan-y` el navegador además lo cancela). Si deja de estar habilitado en el
 * medio del gesto, al soltar no hace nada.
 */
export function useSwipe({
  enabled,
  onStart,
  onRelease,
}: {
  readonly enabled: boolean
  /** El gesto se confirmó horizontal: desde acá la tarjeta sigue al dedo. */
  readonly onStart?: () => void
  readonly onRelease: (dx: number, width: number) => void
}) {
  const drag = useRef<Drag | null>(null)
  /** El último gesto fue un swipe: el click que el navegador pueda mandar al soltar no es del control de abajo. */
  const swiped = useRef(false)
  const [offset, setOffset] = useState(0)

  function reset() {
    drag.current = null
    setOffset(0)
  }

  /** Abandona el gesto del puntero que se cancela o pierde la captura (otro puntero no lo corta). */
  function release(event: PointerEvent<HTMLElement>) {
    if (drag.current?.pointerId === event.pointerId) reset()
  }

  /**
   * Con touch, el navegador captura el puntero en el elemento tocado (el título, un texto); al tomar la captura la
   * tarjeta, ese hijo recibe lostpointercapture, que burbujea. Solo corta el gesto la captura que pierde la tarjeta.
   */
  function onLostPointerCapture(event: PointerEvent<HTMLElement>) {
    if (event.target === event.currentTarget) release(event)
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    swiped.current = false
    if (!enabled || !event.isPrimary || event.button !== 0) return
    if (event.target instanceof Element && event.target.closest(EXCLUDED)) return
    if (event.clientX < EDGE || event.clientX > window.innerWidth - EDGE) return
    drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    // Si la tarjeta se bloqueó en el medio (otra acción en curso), el gesto se abandona.
    if (!enabled) {
      reset()
      return
    }
    const dx = event.clientX - current.x
    const dy = event.clientY - current.y
    if (!current.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) return
      current.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (current.axis === 'y') {
        drag.current = null
        return
      }
      // Ya es un swipe: el elemento sigue recibiendo el movimiento aunque el dedo salga de él.
      event.currentTarget.setPointerCapture?.(event.pointerId)
      onStart?.()
    }
    setOffset(dx)
  }

  function onPointerUp(event: PointerEvent<HTMLElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    const horizontal = current.axis === 'x'
    const dx = event.clientX - current.x
    reset()
    swiped.current = horizontal
    if (horizontal && enabled) onRelease(dx, event.currentTarget.getBoundingClientRect().width)
  }

  /** El click de puntero que sigue a un swipe se descarta; el del teclado (Enter, Espacio: `detail` 0) no. */
  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (!swiped.current || event.detail === 0) return
    swiped.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  return {
    offset,
    // Si el navegador cancela el gesto o la captura se pierde sin un pointerup, la tarjeta vuelve sin resolver.
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: release, onLostPointerCapture, onClickCapture },
  }
}
