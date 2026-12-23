import { afterEach, describe, expect, it, vi } from 'vitest'
import { markSwipeHintSeen, shouldShowSwipeHint } from './swipe-hint'

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const reducedMotion = (matches: boolean) =>
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: matches && query.includes('reduce'), media: query }))

describe('amago de swipe', () => {
  it('se muestra la primera vez y, una vez visto, ya no', () => {
    expect(shouldShowSwipeHint()).toBe(true)
    markSwipeHintSeen()
    expect(shouldShowSwipeHint()).toBe(false)
  })

  it('con prefers-reduced-motion no se muestra', () => {
    reducedMotion(true)
    expect(shouldShowSwipeHint()).toBe(false)
  })

  it('sin reduced motion se muestra', () => {
    reducedMotion(false)
    expect(shouldShowSwipeHint()).toBe(true)
  })

  it('si el almacenamiento no está disponible (navegación privada), no se muestra ni falla', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    expect(shouldShowSwipeHint()).toBe(false)
    expect(() => markSwipeHintSeen()).not.toThrow()
  })
})
