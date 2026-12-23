import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatPrescription, type RoutineItem } from '@domain/routine/routine'
import { prefillSet, STEP, type LastPerformance, type SetDraft, type SetKind, type SetLog } from '@domain/session/session'
import type { ItemStatus } from '@domain/session/progress'
import { swipeResolution, swipeTarget } from '@domain/session/swipe'
import { useSwipe } from '../hooks/use-swipe'
import { BusyButton } from './BusyButton'
import { Spinner } from './Spinner'
import { Stepper } from './Stepper'
import { formatDate, formatSet } from './format'

interface ExerciseCardProps {
  readonly item: RoutineItem
  readonly last?: LastPerformance
  readonly logs: readonly SetLog[]
  readonly status?: ItemStatus
  readonly disabled: boolean
  readonly onLog: (draft: SetDraft, kind: SetKind, setNumber: number) => Promise<void>
  readonly onResolve: (status: ItemStatus | null) => Promise<void>
  /** Resolver con swipe; sin esto va por `onResolve`. Va aparte para que la pantalla ofrezca deshacerlo. */
  readonly onSwipe?: (status: ItemStatus) => Promise<void>
  /** Amago de swipe (descubrimiento): la tarjeta se corre un poco a la derecha y vuelve, mostrando "Hecho" detrás. */
  readonly peek?: boolean
  readonly onPeekEnd?: () => void
}

/** Vibración corta al resolver con swipe, donde el navegador la soporta (Android); en iOS el feedback es visual. */
const SWIPE_VIBRATION_MS = 15

type PendingAction = SetKind | 'done' | 'skip'

/** Id del tilde de un ítem: la pantalla le devuelve el foco al deshacer un swipe. */
export const checkboxId = (itemId: string) => `hecho-${itemId}`

export function ExerciseCard({
  item,
  last,
  logs,
  status,
  disabled,
  onLog,
  onResolve,
  onSwipe = onResolve,
  peek = false,
  onPeekEnd,
}: ExerciseCardProps) {
  const mine = logs.filter((l) => l.exerciseId === item.exerciseId)
  const workDone = mine.filter((l) => l.kind === 'work').length
  const warmupPending = item.warmup !== undefined && !mine.some((l) => l.kind === 'warmup')
  const nextSet = workDone + 1
  const [draft, setDraft] = useState<SetDraft>(() => prefillSet(item, nextSet, last))
  const [pending, setPending] = useState<PendingAction | null>(null)
  const blocked = disabled || pending !== null
  const titleId = `item-${item.id}`

  /** Corre una acción por vez: mientras hay una en curso, las demás se ignoran. */
  async function track(action: PendingAction, effect: () => Promise<void>) {
    if (pending) return
    setPending(action)
    try {
      await effect()
    } finally {
      setPending(null)
    }
  }

  const log = (kind: SetKind) =>
    track(kind, async () => {
      const values = kind === 'warmup' ? { ...draft, reps: item.warmup?.reps } : draft
      await onLog(values, kind, kind === 'warmup' ? 1 : nextSet)
      if (kind === 'work') setDraft(prefillSet(item, nextSet + 1, last))
    })

  // Swipe: atajo para resolver sin apuntar (a la derecha, hecho; a la izquierda, salteado). El tilde y "Saltear"
  // siguen siendo la vía accesible; el gesto no se anuncia (el texto del resultado es aria-hidden).
  const swipe = useSwipe({
    enabled: !blocked,
    // La animación del amago le gana al desplazamiento en línea: si empieza un swipe, el amago termina.
    onStart: () => {
      if (peek) onPeekEnd?.()
    },
    onRelease: (dx, width) => {
      const next = swipeResolution(dx, width, status)
      if (!next) return
      navigator.vibrate?.(SWIPE_VIBRATION_MS)
      void track(next === 'done' ? 'done' : 'skip', () => onSwipe(next))
    },
  })
  // Fin del amago, también si la animación se cancela (si no, quedaría para siempre). Con listeners nativos: React traduce
  // animationend a un nombre con prefijo donde no hay AnimationEvent. Solo cuenta la animación de la tarjeta: las de
  // adentro (spinner, skeleton) también burbujean.
  const cardRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const card = cardRef.current
    if (!peek || !card) return
    const end = (event: Event) => {
      if (event.target === card) onPeekEnd?.()
    }
    card.addEventListener('animationend', end)
    card.addEventListener('animationcancel', end)
    return () => {
      card.removeEventListener('animationend', end)
      card.removeEventListener('animationcancel', end)
    }
  }, [peek, onPeekEnd])

  // Mientras se arrastra manda el gesto; si no, el amago muestra hacia dónde se desliza para marcarlo hecho.
  const swipeHint = swipeTarget(swipe.offset) ?? (peek ? 'done' : undefined)

  const isNote = item.kind === 'note'
  const loadType = item.load.type

  return (
    <div className={['swipe', swipeHint && `swipe--${swipeHint}`, peek && 'swipe--peek'].filter(Boolean).join(' ')}>
      {swipeHint && (
        <div className="swipe__hint" aria-hidden="true">
          {swipeHint === 'done' ? 'Hecho' : 'Saltear'}
        </div>
      )}
      <article
        className={`card${status ? ` card--${status}` : ''}`}
        aria-labelledby={titleId}
        style={swipe.offset ? { transform: `translateX(${swipe.offset}px)` } : undefined}
        ref={cardRef}
        {...swipe.handlers}
      >
        <header className="card__header">
          <div>
            <h2 id={titleId} className="card__title">
              {item.name}
              {item.supersetGroup !== undefined && <span className="badge">Superserie</span>}
            </h2>
            <p className="card__prescription">{formatPrescription(item)}</p>
            {/* Hecho lo dice el tilde; salteado, este texto: el borde de color nunca va solo */}
            {status === 'skipped' && (
              <p className="card__status">
                <span className="badge">Salteado</span>
              </p>
            )}
          </div>
          <label className="check">
            <input
              id={checkboxId(item.id)}
              type="checkbox"
              checked={status === 'done'}
              disabled={disabled && pending !== 'done'}
              aria-disabled={pending === 'done' || undefined}
              onChange={(e) => {
                const next = e.target.checked ? 'done' : null
                void track('done', () => onResolve(next))
              }}
            />
            <span>Hecho</span>
            {pending === 'done' && <Spinner />}
          </label>
        </header>

        {!isNote && (
          <>
            <p className="card__last">
              {last ? (
                <>
                  <span className="card__last-label">Última vez ({formatDate(last.date)}):</span>{' '}
                  {last.sets
                    .filter((s) => s.kind === 'work')
                    .map(formatSet)
                    .join(' · ')}
                </>
              ) : (
                'Primera vez con este ejercicio.'
              )}
            </p>

            {mine.length > 0 && (
              <ol className="card__sets" aria-label="Series registradas hoy">
                {mine.map((s) => (
                  <li key={s.id ?? `${s.kind}-${s.setNumber}`}>
                    {s.kind === 'warmup' ? 'Aproximación' : `Serie ${s.setNumber}`}: {formatSet(s)}
                  </li>
                ))}
              </ol>
            )}

            {status !== 'skipped' && (
              <div className="card__form">
                {loadType === 'kg' && (
                  <Stepper label="Peso" unit="kg" value={draft.load} step={STEP.kg} onChange={(load) => setDraft({ ...draft, load })} />
                )}
                {loadType === 'band' && <p className="card__band">Banda: {draft.loadLabel ?? item.load.label ?? 'sin indicar'}</p>}
                {item.durationS ? (
                  <Stepper label="Tiempo" unit="s" value={draft.durationS} step={STEP.durationS} onChange={(durationS) => setDraft({ ...draft, durationS })} />
                ) : (
                  <Stepper label="Reps" value={draft.reps} step={STEP.reps} onChange={(reps) => setDraft({ ...draft, reps })} />
                )}
                <div className="card__actions">
                  {warmupPending && (
                    <BusyButton
                      className="btn"
                      pending={pending === 'warmup'}
                      pendingLabel="Guardando…"
                      disabled={blocked}
                      onClick={() => log('warmup')}
                    >
                      Aproximación ({item.warmup?.sets}×{item.warmup?.reps})
                    </BusyButton>
                  )}
                  <BusyButton
                    className="btn btn--primary"
                    pending={pending === 'work'}
                    pendingLabel="Guardando…"
                    disabled={blocked}
                    onClick={() => log('work')}
                  >
                    Registrar serie {nextSet}
                  </BusyButton>
                </div>
              </div>
            )}
          </>
        )}

        <footer className="card__footer">
          {item.exerciseId && <Link to={`/ejercicio/${item.exerciseId}`}>Ver evolución</Link>}
          <BusyButton
            className="btn btn--ghost"
            pending={pending === 'skip'}
            pendingLabel="Guardando…"
            disabled={blocked}
            onClick={() => track('skip', () => onResolve(status === 'skipped' ? null : 'skipped'))}
          >
            {status === 'skipped' ? 'Deshacer salteo' : 'Saltear'}
          </BusyButton>
        </footer>
      </article>
    </div>
  )
}
