import { useState } from 'react'
import { Logo } from '../components/Logo'
import { BusyButton } from '../components/BusyButton'

export function LoginPage({ onSignIn }: { onSignIn: () => Promise<void> }) {
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function handleClick() {
    setError(null)
    setPending(true)
    try {
      await onSignIn() // si sale bien, el navegador se va a Google: el botón queda en curso
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo iniciar sesión.')
      setPending(false)
    }
  }

  return (
    <main className="login">
      <h1 className="login__logo">
        <Logo height={96} />
      </h1>
      <p className="login__tagline">Tu compañero de gym. Se acuerda de lo que levantaste.</p>
      <BusyButton className="btn btn--primary btn--block" pending={pending} pendingLabel="Abriendo Google…" onClick={handleClick}>
        Entrar con Google
      </BusyButton>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </main>
  )
}
