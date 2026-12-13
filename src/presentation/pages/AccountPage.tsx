import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AuthUser } from '@application/ports/ports'
import { Avatar } from '../components/Avatar'
import { BusyButton } from '../components/BusyButton'

/** Mi cuenta: datos de Google (solo lectura) y cerrar sesión. */
export function AccountPage({ user, onSignOut }: { readonly user: AuthUser; readonly onSignOut: () => Promise<void> }) {
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signOut() {
    setError(null)
    setPending(true)
    try {
      await onSignOut()
      navigate('/', { replace: true }) // al volver a entrar, arranca en Hoy
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cerrar la sesión.')
      setPending(false)
    }
  }

  return (
    <main className="page account">
      <h1>Mi cuenta</h1>
      <section className="account__profile" aria-label="Tus datos de Google">
        <Avatar user={user} size={96} />
        <div>
          {user.name && <p className="account__name">{user.name}</p>}
          {user.email && <p className="account__email">{user.email}</p>}
        </div>
      </section>
      <p className="account__hint">Tu nombre y tu foto se cambian desde tu cuenta de Google.</p>

      <BusyButton className="btn btn--block account__signout" pending={pending} pendingLabel="Cerrando sesión…" onClick={signOut}>
        Cerrar sesión
      </BusyButton>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </main>
  )
}
