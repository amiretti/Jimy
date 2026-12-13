import { Link } from 'react-router-dom'
import type { AuthUser } from '@application/ports/ports'
import { Avatar } from './Avatar'
import { Logo } from './Logo'

/** Header de todas las pantallas: logo y acceso a Mi cuenta con el avatar. */
export function AppHeader({ user }: { readonly user: AuthUser }) {
  const who = user.name ?? user.email
  return (
    <header className="app-header">
      <Logo height={32} />
      <Link to="/cuenta" className="app-header__account" aria-label={who ? `Tu cuenta: ${who}` : 'Tu cuenta'}>
        <Avatar user={user} size={40} />
      </Link>
    </header>
  )
}
