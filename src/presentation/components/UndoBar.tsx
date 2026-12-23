import { useEffect, useState } from 'react'
import { BusyButton } from './BusyButton'

/** Cuánto queda a la vista "Deshacer" después de un swipe. */
export const UNDO_MS = 5000

interface UndoBarProps {
  /** Qué pasó, por ejemplo "«Remo» hecho.". */
  readonly message: string
  readonly pending: boolean
  readonly disabled: boolean
  readonly onUndo: () => void
  /** Pasaron los 5 s sin deshacer. */
  readonly onExpire: () => void
}

/**
 * Barra de "Deshacer" (va dentro de una región `aria-live` que la anuncia). Se va a los 5 s, salvo mientras tiene el
 * foco: quien llega con el teclado no la pierde en el camino. Para empezar de nuevo los 5 s, montala con otra `key`.
 */
export function UndoBar({ message, pending, disabled, onUndo, onExpire }: UndoBarProps) {
  const [focused, setFocused] = useState(false)

  useEffect(() => {
    if (focused) return
    const timer = setTimeout(onExpire, UNDO_MS)
    return () => clearTimeout(timer)
  }, [focused, onExpire])

  return (
    <div className="undo__bar">
      <p className="undo__message">{message}</p>
      <BusyButton
        className="btn btn--secondary undo__button"
        pending={pending}
        pendingLabel="Deshaciendo…"
        disabled={disabled}
        onClick={onUndo}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        Deshacer
      </BusyButton>
    </div>
  )
}
