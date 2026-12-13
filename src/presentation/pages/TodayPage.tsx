import { useCallback, useEffect, useState } from 'react'
import type { TodayView } from '@application/use-cases/session-use-cases'
import type { SetDraft, SetKind } from '@domain/session/session'
import type { ItemStatus } from '@domain/session/progress'
import { useServices } from '../hooks/services'
import { BusyButton } from '../components/BusyButton'
import { ExerciseCard } from '../components/ExerciseCard'
import { ProgressBar } from '../components/ProgressBar'
import { Logo } from '../components/Logo'
import { CardSkeleton, Loading, Skeleton } from '../components/Skeleton'

/** Acción en curso; mientras hay una, el resto de la pantalla no admite otra. */
type PendingAction = 'retry' | 'seed' | 'item' | 'finish'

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
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <BusyButton
          className="btn btn--primary btn--block"
          pending={pending === 'retry'}
          pendingLabel="Reintentando…"
          onClick={() => run('retry', async () => {})}
        >
          Reintentar
        </BusyButton>
      </main>
    ) : (
      <main className="page">
        <header className="page__header">
          <div className="brand-header">
            <Logo height={32} />
          </div>
        </header>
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
        <p>Cargá la rutina inicial para arrancar.</p>
        <BusyButton
          className="btn btn--primary btn--block"
          pending={pending === 'seed'}
          pendingLabel="Cargando rutina…"
          onClick={() => run('seed', uc.seedInitialRoutine)}
        >
          Cargar rutina inicial
        </BusyButton>
        {error && <p role="alert" className="error">{error}</p>}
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

  const onResolve = (itemId: string) => (status: ItemStatus | null) =>
    run('item', async () => {
      const s = await ensureSession()
      await uc.resolveItem(s.id, itemId, status)
    })

  return (
    <main className="page">
      <header className="page__header">
        <div className="brand-header">
          <Logo height={32} />
          <span className="page__subtitle">{routine.name}</span>
        </div>
        <h1>Hoy · Día {selectedLabel}</h1>
        <nav aria-label="Día de la rutina">
          <ul className="tabs">
            {routine.days.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  className={`tab${d.id === selectedId ? ' tab--active' : ''}`}
                  aria-pressed={d.id === selectedId}
                  disabled={busy || (session !== null && d.id !== day.id)}
                  onClick={() => setDayId(d.id)}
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
                />
              </li>
            ))}
          </ol>

          {session && (
            <BusyButton
              className="btn btn--primary btn--block"
              pending={pending === 'finish'}
              pendingLabel="Terminando…"
              disabled={busy}
              onClick={() => run('finish', () => uc.finishSession(session.id))}
            >
              Terminar sesión
            </BusyButton>
          )}
        </>
      )}
    </main>
  )
}
