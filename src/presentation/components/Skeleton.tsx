import type { ReactNode } from 'react'

/** Bloque que reserva el lugar de un contenido que todavía no llegó. */
export function Skeleton({ width = '100%', height = '1rem' }: { readonly width?: string; readonly height?: string }) {
  return <span className="skeleton" style={{ width, height }} />
}

/**
 * Región en carga: anuncia `label` a lectores de pantalla y oculta los bloques.
 * Aparece con un breve retraso para no parpadear en cargas casi instantáneas.
 */
export function Loading({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="loading">
      <p role="status" className="visually-hidden">
        {label}
      </p>
      <div className="loading__placeholder" aria-hidden="true">
        {children}
      </div>
    </div>
  )
}

/** Forma de una tarjeta de ejercicio. */
export function CardSkeleton() {
  return (
    <div className="card card--skeleton">
      <Skeleton width="65%" height="1.5rem" />
      <Skeleton width="40%" />
      <Skeleton height="var(--touch-target)" />
    </div>
  )
}

/** Forma de un gráfico de 220 px con su título (mismo alto que LineChartWithTable). */
export function ChartSkeleton() {
  return (
    <div className="chart">
      <Skeleton width="50%" />
      <Skeleton height="220px" />
    </div>
  )
}

/** Pantalla de evolución en carga: título, selector y gráfico. */
export function ChartPageSkeleton({ label }: { readonly label: string }) {
  return (
    <main className="page">
      <Loading label={label}>
        <Skeleton width="45%" height="2rem" />
        <Skeleton height="var(--touch-min)" />
        <ChartSkeleton />
      </Loading>
    </main>
  )
}
