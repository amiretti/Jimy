import { useState } from 'react'
import type { AuthUser } from '@application/ports/ports'

/** "Ana María Pérez" → "AP"; sin nombre, la inicial del email; sin nada, "?". */
function initials({ name, email }: Pick<AuthUser, 'name' | 'email'>): string {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? []
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words.length === 1 ? [words[0]] : [email]
  return letters.map((w) => w?.charAt(0) ?? '').join('').toLocaleUpperCase('es') || '?'
}

/**
 * Foto de Google recortada en círculo, decorativa: quien la usa da el nombre accesible.
 * Sin foto, o si no carga (por ejemplo, sin conexión), muestra las iniciales.
 */
export function Avatar({ user, size }: { readonly user: AuthUser; readonly size: number }) {
  const [failedUrl, setFailedUrl] = useState<string | undefined>(undefined)
  const style = { width: size, height: size, fontSize: size * 0.4 }

  if (user.avatarUrl && user.avatarUrl !== failedUrl) {
    return (
      <img
        className="avatar"
        src={user.avatarUrl}
        alt=""
        width={size}
        height={size}
        style={style}
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(user.avatarUrl)}
      />
    )
  }
  return (
    <span className="avatar avatar--initials" style={style} aria-hidden="true">
      {initials(user)}
    </span>
  )
}
