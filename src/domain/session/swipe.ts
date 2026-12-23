import type { ItemStatus } from './progress'

/** Fracción del ancho de la tarjeta que hay que pasar para que el swipe resuelva el ítem. */
export const SWIPE_THRESHOLD = 0.4

/** Estado al que apunta un swipe según su dirección: a la derecha, hecho; a la izquierda, salteado. */
export function swipeTarget(dx: number): ItemStatus | undefined {
  if (dx > 0) return 'done'
  if (dx < 0) return 'skipped'
  return undefined
}

/**
 * Estado que deja un swipe al soltarlo, con `dx` px de desplazamiento sobre una tarjeta de `width` px. Resuelve solo
 * pasado el 40 % del ancho; antes, la tarjeta vuelve a su lugar. Hacia el estado que el ítem ya tiene no hace nada:
 * para dejarlo sin resolver quedan el tilde y "Deshacer salteo". `undefined` = no cambia nada.
 */
export function swipeResolution(dx: number, width: number, current: ItemStatus | undefined): ItemStatus | undefined {
  if (width <= 0 || Math.abs(dx) <= width * SWIPE_THRESHOLD) return undefined
  const target = swipeTarget(dx)
  return target === current ? undefined : target
}
