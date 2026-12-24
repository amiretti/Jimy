import { useId, useState, type FormEvent } from 'react'
import { useServices } from '../hooks/services'
import { useRetryableAsync } from '../hooks/use-async'
import { LoadError } from '../components/LoadError'
import { BusyButton } from '../components/BusyButton'
import { LineChartWithTable } from '../components/LineChartWithTable'
import { ChartSkeleton, Loading } from '../components/Skeleton'

const today = () => new Date().toLocaleDateString('sv-SE') // YYYY-MM-DD en hora local

/** Peso corporal: opcional, sin recordatorios. */
export function BodyWeightPage() {
  const { progress } = useServices()
  const { state, reload, refresh } = useRetryableAsync(progress.bodyWeightTrend)
  const [saving, setSaving] = useState(false)
  const [weight, setWeight] = useState('')
  const [date, setDate] = useState(today)
  // Lo que salió bien es un aviso; lo que falló, un error que se anuncia enseguida.
  const [feedback, setFeedback] = useState<{ readonly ok: boolean; readonly text: string } | null>(null)
  const weightId = useId()
  const dateId = useId()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    setFeedback(null)
    try {
      await progress.logBodyWeight({ date, weightKg: Number(weight.replace(',', '.')) })
      setFeedback({ ok: true, text: 'Peso guardado.' })
      setWeight('')
      refresh()
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'No se pudo guardar.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="page">
      <h1>Peso corporal</h1>
      <form className="form form--log" onSubmit={submit}>
        <div className="form__row">
          <label htmlFor={weightId}>Peso (kg)</label>
          <input id={weightId} inputMode="decimal" required value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
        <div className="form__row">
          <label htmlFor={dateId}>Fecha</label>
          <input id={dateId} type="date" required value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
        </div>
        <BusyButton type="submit" className="btn btn--primary btn--block" pending={saving} pendingLabel="Guardando…">
          Guardar
        </BusyButton>
        <p aria-live="polite" className="notice">
          {feedback?.ok && feedback.text}
        </p>
        {feedback && !feedback.ok && (
          <p role="alert" className="error">
            {feedback.text}
          </p>
        )}
      </form>

      {state.status === 'loading' ? (
        <Loading label="Cargando tu tendencia de peso…">
          <ChartSkeleton />
        </Loading>
      ) : state.status === 'error' ? (
        <LoadError message="No se pudo cargar tu tendencia de peso." onRetry={reload} />
      ) : (
        <LineChartWithTable
          title="Tendencia (media móvil de 7 días)"
          unit="kg"
          data={state.value}
          series={[
            { key: 'movingAvg7', label: 'Media 7 días' },
            { key: 'weightKg', label: 'Peso del día' },
          ]}
        />
      )}
    </main>
  )
}
