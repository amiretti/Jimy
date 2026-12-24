import { BusyButton } from './BusyButton'

interface LoadErrorProps {
  /** Qué no se pudo cargar, por ejemplo "No se pudieron cargar las rutinas.". */
  readonly message: string
  readonly onRetry: () => void
  /** Mientras reintenta, si la pantalla lo sigue de cerca (Hoy). */
  readonly pending?: boolean
}

/** Error de carga: lo dice y deja reintentar. Es el mismo bloque en todas las pantallas. */
export function LoadError({ message, onRetry, pending = false }: LoadErrorProps) {
  return (
    <div className="load-error">
      {message && (
        <p role="alert" className="error">
          {message}
        </p>
      )}
      <BusyButton className="btn btn--secondary" pending={pending} pendingLabel="Reintentando…" onClick={onRetry}>
        Reintentar
      </BusyButton>
    </div>
  )
}
