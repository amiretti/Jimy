import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { BusyButton } from './BusyButton'

interface ConfirmDeleteProps {
  /** Texto del botón que abre la confirmación. */
  readonly label: ReactNode
  /** La pregunta, con lo que pasa después de eliminar. */
  readonly question: ReactNode
  /** Elimina; si falla, la confirmación queda abierta con `errorMessage(error)`. */
  readonly onConfirm: () => Promise<void>
  /** Qué pasa cuando ya se eliminó (volver al listado, sacarlo de la lista…). */
  readonly onDeleted: () => void
  readonly errorMessage: (error: unknown) => string
  readonly className: string
  readonly triggerClassName: string
}

/**
 * Eliminar con confirmación en el lugar: el foco entra a la pregunta en "Cancelar" (la opción segura),
 * Escape o "Cancelar" la cierran y devuelven el foco al botón que la abrió.
 */
export function ConfirmDelete({
  label,
  question,
  onConfirm,
  onDeleted,
  errorMessage,
  className,
  triggerClassName,
}: ConfirmDeleteProps) {
  const [state, setState] = useState<{ step: 'closed' | 'confirming' | 'busy' } | { step: 'error'; message: string }>({
    step: 'closed',
  })
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const questionId = useId()
  const open = state.step !== 'closed'
  const busy = state.step === 'busy'

  useEffect(() => {
    if (open) cancel.current?.focus()
  }, [open])

  function close() {
    if (busy) return
    setState({ step: 'closed' })
    trigger.current?.focus()
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') close()
  }

  async function confirm() {
    setState({ step: 'busy' })
    try {
      await onConfirm()
    } catch (error) {
      setState({ step: 'error', message: errorMessage(error) })
      return
    }
    onDeleted()
  }

  return (
    <div className={className}>
      <button
        ref={trigger}
        type="button"
        className={triggerClassName}
        aria-expanded={open}
        aria-controls={open ? questionId : undefined}
        onClick={() => (open ? close() : setState({ step: 'confirming' }))}
      >
        {label}
      </button>
      {open && (
        <div id={questionId} role="group" aria-labelledby={`${questionId}-pregunta`} className="confirm-delete">
          <p id={`${questionId}-pregunta`} className="confirm-delete__question">
            {question}
          </p>
          <div className="confirm-delete__actions">
            <BusyButton
              className="btn btn--danger"
              pending={busy}
              pendingLabel="Eliminando…"
              onClick={confirm}
              onKeyDown={closeOnEscape}
            >
              Sí, eliminar
            </BusyButton>
            <button ref={cancel} type="button" className="btn btn--secondary" onClick={close} onKeyDown={closeOnEscape} disabled={busy}>
              Cancelar
            </button>
          </div>
          {state.step === 'error' && (
            <p role="alert" className="error">
              {state.message}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
