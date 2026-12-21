import type { ReactNode } from 'react'
import type { Routine } from '@domain/routine/routine'
import { useServices } from '../hooks/services'
import { ConfirmAction } from './ConfirmAction'

interface DeleteRoutineProps {
  readonly routine: Routine
  /** Qué pasa cuando la rutina ya se eliminó (volver al listado, sacarla de la lista…). */
  readonly onDeleted: () => void
  /** Texto del botón que abre la confirmación. */
  readonly label?: ReactNode
  readonly className?: string
  readonly triggerClassName?: string
}

/** Eliminar una rutina, con confirmación en el lugar: se puede restaurar desde Eliminadas. */
export function DeleteRoutine({
  routine,
  onDeleted,
  label = 'Eliminar rutina',
  className = 'delete-routine',
  triggerClassName = 'btn btn--danger btn--block',
}: DeleteRoutineProps) {
  const { routines } = useServices()
  return (
    <ConfirmAction
      label={label}
      question={<>¿Eliminar «{routine.name}»? Vas a poder restaurarla desde Eliminadas.</>}
      confirmLabel="Sí, eliminar"
      pendingLabel="Eliminando…"
      danger
      onConfirm={() => routines.deleteRoutine(routine.id)}
      onDone={onDeleted}
      errorMessage={() => 'No se pudo eliminar la rutina. Probá de nuevo.'}
      className={className}
      triggerClassName={triggerClassName}
    />
  )
}
