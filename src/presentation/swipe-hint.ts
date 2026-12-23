/** Clave en localStorage: el amago de swipe ya se mostró en este navegador. */
const SEEN_KEY = 'jimy.amago-swipe-visto'

/**
 * El amago de swipe se muestra una sola vez, la primera vez que se abre Hoy, y nunca con prefers-reduced-motion. Sin
 * almacenamiento disponible (navegación privada estricta) no se muestra: si no, se repetiría en cada visita.
 */
export function shouldShowSwipeHint(): boolean {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  try {
    return localStorage.getItem(SEEN_KEY) === null
  } catch {
    return false
  }
}

export function markSwipeHintSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    // Sin almacenamiento, el amago ya no se muestra igual (shouldShowSwipeHint da false).
  }
}
