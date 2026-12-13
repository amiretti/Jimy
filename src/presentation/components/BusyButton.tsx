import type { ButtonHTMLAttributes } from 'react'
import { Spinner } from './Spinner'

interface BusyButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  readonly pending: boolean
  readonly pendingLabel: string
  readonly type?: 'button' | 'submit'
}

/**
 * Botón con estado "en curso". Mientras `pending`, muestra un spinner y `pendingLabel`,
 * ignora los toques y usa aria-disabled en lugar de disabled para no perder el foco.
 */
export function BusyButton({ pending, pendingLabel, type = 'button', disabled, onClick, children, ...rest }: BusyButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled && !pending}
      aria-disabled={pending || undefined}
      onClick={(e) => {
        if (pending) e.preventDefault()
        else onClick?.(e)
      }}
    >
      {pending ? (
        <>
          <Spinner />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  )
}
