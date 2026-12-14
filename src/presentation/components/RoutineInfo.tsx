import { routineStatus, type Routine, type RoutineStatus } from '@domain/routine/routine'
import { daysLabel, formatDate } from './format'

const STATUS_LABEL: Record<RoutineStatus, string> = {
  active: 'Activa',
  planned: 'Planificada',
  ended: 'Finalizada',
}

/** Estado escrito: el color acompaña, nunca es la única señal. */
export function RoutineStatusBadge({ routine }: { readonly routine: Routine }) {
  const status = routineStatus(routine)
  return <span className={status === 'active' ? 'badge' : 'badge badge--muted'}>{STATUS_LABEL[status]}</span>
}

const NO_DATE = 'Sin fecha'

/** Profe, fechas y días; con `detail`, también objetivo y notas. */
export function RoutineMeta({ routine, detail = false }: { readonly routine: Routine; readonly detail?: boolean }) {
  return (
    <dl className="meta">
      <dt>Profe</dt>
      <dd>{routine.trainer ?? 'Sin cargar'}</dd>
      <dt>Inicio</dt>
      <dd>{routine.startedOn ? formatDate(routine.startedOn) : NO_DATE}</dd>
      <dt>Fin</dt>
      <dd>{routine.endedOn ? formatDate(routine.endedOn) : NO_DATE}</dd>
      <dt>Días</dt>
      <dd>{daysLabel(routine.days.length)}</dd>
      {detail && routine.goal && (
        <>
          <dt>Objetivo</dt>
          <dd>{routine.goal}</dd>
        </>
      )}
      {detail && routine.notes && (
        <>
          <dt>Notas</dt>
          <dd>{routine.notes}</dd>
        </>
      )}
    </dl>
  )
}
