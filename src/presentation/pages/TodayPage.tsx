import { useCallback, useEffect, useRef, useState } from 'react'
import type { RoutineItem } from '@domain/routine/routine'
import type { TodayView } from '@application/use-cases/session-use-cases'
import type { SetDraft, SetKind } from '@domain/session/session'
import type { ItemStatus } from '@domain/session/progress'
import { useServices } from '../hooks/services'
import { BusyButton } from '../components/BusyButton'
import { LoadError } from '../components/LoadError'
import { checkboxId, ExerciseCard } from '../components/ExerciseCard'
import { UndoBar } from '../components/UndoBar'
import { markSwipeHintSeen, shouldShowSwipeHint } from '../swipe-hint'
import { ProgressBar } from '../components/ProgressBar'
import { CardSkeleton, Loading, Skeleton } from '../components/Skeleton'

/** Acción en curso; mientras hay una, el resto de la pantalla no admite otra. */
type PendingAction = 'retry' | 'seed' | 'item' | 'undo' | 'finish'

/** Un swipe que todavía se puede deshacer: a qué resolución manual vuelve (`undefined` = ninguna, tilde automático). */
interface Undo {
  readonly id: number
  readonly sessionId: string
  readonly item: RoutineItem
  readonly status: ItemStatus
  readonly previous: ItemStatus | null | undefined
}

/** Forma del avance y de las tarjetas de un día. */
function DaySkeleton() {
  return (
    <>
      <Skeleton height="0.75rem" />
      <Skeleton width="35%" />
      <CardSkeleton />
      <CardSkeleton />
      <CardSkeleton />
    </>
  )
}

export function TodayPage() {
  const { session: uc } = useServices()
  const [view, setView] = useState<TodayView | null | undefined>(undefined)
  const [dayId, setDayId] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingAction | null>(null)
  const busy = pending !== null
  const [undo, setUndo] = useState<Undo | null>(null)
  const clearUndo = useCallback(() => setUndo(null), [])
  // Al deshacer, el foco vuelve al tilde del ítem, cuando ya no está deshabilitado por la acción en curso.
  // Amago de swipe: una sola vez, la primera vez que se ven tarjetas (no se gasta mientras carga o sin rutina).
  const [peek, setPeek] = useState(shouldShowSwipeHint)
  const peekItemId = peek && view ? view.day.items[0]?.id : undefined
  useEffect(() => {
    if (peekItemId) markSwipeHintSeen()
  }, [peekItemId])
  const focusAfterUndo = useRef<string | null>(null)
  useEffect(() => {
    if (busy || !focusAfterUndo.current) return
    document.getElementById(checkboxId(focusAfterUndo.current))?.focus()
    focusAfterUndo.current = null
  }, [busy])

  const reload = useCallback(
    async (id?: string) => {
      try {
        setView(await uc.loadToday(id))
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error al cargar la rutina.')
      }
    },
    [uc],
  )

  useEffect(() => {
    let alive = true
    uc.loadToday(dayId)
      .then((v) => alive && setView(v))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : 'Error al cargar la rutina.'))
    return () => {
      alive = false
    }
  }, [uc, dayId])

  async function run(kind: PendingAction, action: () => Promise<unknown>) {
    setError(null)
    setPending(kind)
    try {
      await action()
      await reload(dayId ?? view?.day.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal.')
    } finally {
      setPending(null)
    }
  }

  if (view === undefined) {
    return error || pending === 'retry' ? (
      <main className="page">
        <h1>No pudimos cargar tu rutina</h1>
        <LoadError message={error ?? ''} pending={pending === 'retry'} onRetry={() => run('retry', async () => {})} />
      </main>
    ) : (
      <main className="page">
        <Loading label="Cargando tu rutina…">
          <Skeleton width="60%" height="2rem" />
          <Skeleton width="70%" height="var(--touch-min)" />
          <DaySkeleton />
        </Loading>
      </main>
    )
  }

  if (view === null) {
    return (
      <main className="page">
        <h1>Todavía no tenés rutina</h1>
        <div className="empty">
          <p className="status">Cargá la rutina inicial para arrancar.</p>
          <BusyButton
            className="btn btn--primary"
            pending={pending === 'seed'}
            pendingLabel="Cargando rutina…"
            onClick={() => run('seed', uc.seedInitialRoutine)}
          >
            Cargar rutina inicial
          </BusyButton>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
      </main>
    )
  }

  const { routine, day, session } = view
  const selectedId = dayId ?? day.id
  const selectedLabel = routine.days.find((d) => d.id === selectedId)?.label ?? day.label
  const switching = selectedId !== day.id
  const errorAlert = error && (
    <p role="alert" className="error">
      {error}
    </p>
  )

  async function ensureSession() {
    return session ?? (await uc.startSession(day.id))
  }

  const onLog = (exerciseId: string) => (draft: SetDraft, kind: SetKind, setNumber: number) =>
    run('item', async () => {
      const s = await ensureSession()
      await uc.logSet({ sessionId: s.id, exerciseId, setNumber, kind, ...draft })
    })

  // Resolver a mano (o terminar) cierra "Deshacer": volver al estado de antes del swipe pisaría lo más nuevo.
  const onResolve = (itemId: string) => (status: ItemStatus | null) =>
    run('item', async () => {
      setUndo(null)
      const s = await ensureSession()
      await uc.resolveItem(s.id, itemId, status)
    })

  // El swipe se puede deshacer: se guarda la resolución manual que tenía el ítem antes (no la efectiva, que puede venir
  // del tilde automático), para volver exactamente a ella.
  const onSwipe = (item: RoutineItem) => (status: ItemStatus) =>
    run('item', async () => {
      const previous = view.manual.has(item.id) ? view.manual.get(item.id) : undefined
      const s = await ensureSession()
      await uc.resolveItem(s.id, item.id, status)
      setUndo((current) => ({ id: (current?.id ?? 0) + 1, sessionId: s.id, item, status, previous }))
    })

  function undoSwipe() {
    const u = undo
    if (!u) return
    void run('undo', async () => {
      await uc.restoreItemResolution(u.sessionId, u.item.id, u.previous)
      setUndo(null)
      focusAfterUndo.current = u.item.id
    })
  }

  return (
    <main className="page">
      {/* Rutina, título y días en filas propias: en una sola fila se apretaban y se separaban a los bordes */}
      <header className="today-header">
        <p className="page__subtitle">{routine.name}</p>
        <h1>Hoy · Día {selectedLabel}</h1>
        <nav aria-label="Día de la rutina">
          <ul className="day-tabs">
            {routine.days.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className="day-tab"
                  aria-pressed={d.id === selectedId}
                  disabled={busy || (session !== null && d.id !== day.id)}
                  onClick={() => {
                    // Lo que se podía deshacer era del otro día.
                    setUndo(null)
                    setDayId(d.id)
                  }}
                >
                  Día {d.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {switching ? (
        <>
          {errorAlert}
          <Loading label={`Cargando el día ${selectedLabel}…`}>
            <DaySkeleton />
          </Loading>
        </>
      ) : (
        <>
          <ProgressBar progress={view.progress} message={view.message} />
          {errorAlert}

          <ol className="items">
            {day.items.map((item) => (
              <li key={item.id}>
                <ExerciseCard
                  item={item}
                  last={item.exerciseId ? view.lastPerformances.get(item.exerciseId) : undefined}
                  logs={view.logs}
                  status={view.statuses.get(item.id)}
                  disabled={busy}
                  onLog={onLog(item.exerciseId ?? '')}
                  onResolve={onResolve(item.id)}
                  onSwipe={onSwipe(item)}
                  peek={item.id === peekItemId}
                  onPeekEnd={() => setPeek(false)}
                />
              </li>
            ))}
          </ol>

          {session && (
            <BusyButton
              className="btn btn--secondary btn--block"
              pending={pending === 'finish'}
              pendingLabel="Terminando…"
              disabled={busy}
              onClick={() =>
                run('finish', async () => {
                  setUndo(null)
                  await uc.finishSession(session.id)
                })
              }
            >
              Terminar sesión
            </BusyButton>
          )}
        </>
      )}

      {/* La región existe siempre, para que la barra se anuncie al aparecer. */}
      <div className="undo" aria-live="polite">
        {undo && (
          <UndoBar
            key={undo.id}
            message={`«${undo.item.name}» ${undo.status === 'done' ? 'hecho' : 'salteado'}.`}
            pending={pending === 'undo'}
            disabled={busy}
            onUndo={undoSwipe}
            onExpire={clearUndo}
          />
        )}
      </div>
    </main>
  )
}
