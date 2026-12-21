import { describe, expect, it } from 'vitest'
import { swipeResolution, swipeTarget } from './swipe'

describe('swipeTarget', () => {
  it('a la derecha apunta a hecho y a la izquierda a salteado', () => {
    expect(swipeTarget(10)).toBe('done')
    expect(swipeTarget(-10)).toBe('skipped')
  })

  it('sin desplazamiento no apunta a nada', () => {
    expect(swipeTarget(0)).toBeUndefined()
  })
})

describe('swipeResolution', () => {
  const width = 300 // el umbral es 120 px

  it('al soltar pasado el 40 % del ancho, a la derecha queda hecho y a la izquierda salteado', () => {
    expect(swipeResolution(121, width, undefined)).toBe('done')
    expect(swipeResolution(-121, width, undefined)).toBe('skipped')
  })

  it('antes del 40 % (o justo en el 40 %) no resuelve: la tarjeta vuelve a su lugar', () => {
    expect(swipeResolution(119, width, undefined)).toBeUndefined()
    expect(swipeResolution(120, width, undefined)).toBeUndefined()
    expect(swipeResolution(-120, width, undefined)).toBeUndefined()
  })

  it('cambia un ítem resuelto al otro estado', () => {
    expect(swipeResolution(200, width, 'skipped')).toBe('done')
    expect(swipeResolution(-200, width, 'done')).toBe('skipped')
  })

  it('hacia el estado que ya tiene no hace nada', () => {
    expect(swipeResolution(200, width, 'done')).toBeUndefined()
    expect(swipeResolution(-200, width, 'skipped')).toBeUndefined()
  })

  it('sin ancho conocido no resuelve', () => {
    expect(swipeResolution(200, 0, undefined)).toBeUndefined()
  })
})
