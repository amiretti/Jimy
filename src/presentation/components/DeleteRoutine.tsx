import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { Routine } from '@domain/routine/routine'
import { useServices } from '../hooks/services'
import { BusyButton } from './BusyButton'

interface DeleteRoutineProps {
  readonly routine: Routine
  /** Qué pasa cuando la rutina ya se eliminó (volver al listado, sacarla de la lista…). */
  readonly onDeleted: () => void
  /** Texto del botón que abre la confirmación. */
  readonly label?: ReactNode
  readonly className?: string
  readonly triggerClassName?: string
}

/**
 * Eliminar con confirmación en el lugar: el foco entra a la pregunta en "Cancelar" (la opción segura),
 * Escape o "Cancelar" la cierran y devuelven el foco al botón que la abrió.
 */
export function DeleteRoutine({
  routine,
  onDeleted,
  label = 'Eliminar rutina',
  className = 'delete-routine',
  triggerClassName = 'btn btn--danger btn--block',
}: DeleteRoutineProps) {
  const { routines } = useServices()
  const [state, setState] = useState<'closed' | 'confirming' | 'busy' | 'error'>('closed')
  const trigger = useRef<HTMLButtonElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const questionId = useId()
  const open = state !== 'closed'
  const busy = state === 'busy'

  useEffect(() => {
    if (open) cancel.current?.focus()
  }, [open])

  function close() {
    if (busy) return
    setState('closed')
    trigger.current?.focus()
  }

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape') close()
  }

  async function confirm() {
    setState('busy')
    try {
      await routines.deleteRoutine(routine.id)
    } catch {
      setState('error')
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
        onClick={() => (open ? close() : setState('confirming'))}
      >
        {label}
      </button>
      {open && (
        <div id={questionId} role="group" aria-labelledby={`${questionId}-pregunta`} className="delete-routine__confirm">
          <p id={`${questionId}-pregunta`} className="delete-routine__question">
            ¿Eliminar «{routine.name}»? Vas a poder restaurarla desde Eliminadas.
          </p>
          <div className="delete-routine__actions">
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
          {state === 'error' && (
            <p role="alert" className="error">
              No se pudo eliminar la rutina. Probá de nuevo.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
