import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { BusyButton } from './BusyButton'

interface ConfirmActionProps {
  /** Texto del botón que abre la confirmación. */
  readonly label: ReactNode
  /** La pregunta, con lo que pasa después de confirmar. */
  readonly question: ReactNode
  /** Texto del botón que confirma ("Sí, eliminar") y mientras trabaja ("Eliminando…"). */
  readonly confirmLabel: string
  readonly pendingLabel: string
  /** Una acción destructiva (eliminar) se marca en rojo; las demás confirman con la acción principal. */
  readonly danger?: boolean
  /** Hace la acción; si falla, la confirmación queda abierta con `errorMessage(error)`. */
  readonly onConfirm: () => Promise<void>
  /** Qué pasa cuando ya se hizo (volver al listado, sacarlo de la lista…). */
  readonly onDone: () => void
  readonly errorMessage: (error: unknown) => string
  readonly className: string
  readonly triggerClassName: string
}

/**
 * Una acción con confirmación en el lugar (eliminar, publicar): el foco entra a la pregunta en "Cancelar" (la opción
 * segura), Escape o "Cancelar" la cierran y devuelven el foco al botón que la abrió.
 */
export function ConfirmAction({
  label,
  question,
  confirmLabel,
  pendingLabel,
  danger = false,
  onConfirm,
  onDone,
  errorMessage,
  className,
  triggerClassName,
}: ConfirmActionProps) {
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
    onDone()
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
        <div id={questionId} role="group" aria-labelledby={`${questionId}-pregunta`} className={danger ? 'confirm-action confirm-action--danger' : 'confirm-action'}>
          <p id={`${questionId}-pregunta`} className="confirm-action__question">
            {question}
          </p>
          <div className="confirm-action__actions">
            <BusyButton
              className={danger ? 'btn btn--danger' : 'btn btn--primary'}
              pending={busy}
              pendingLabel={pendingLabel}
              onClick={confirm}
              onKeyDown={closeOnEscape}
            >
              {confirmLabel}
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
