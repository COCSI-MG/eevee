'use client';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { joinClassNames } from '../utils/classNames.js';

export type ButtonVariant = 'primary' | 'secondary';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Visual style. Defaults to `'primary'`. */
  variant?: ButtonVariant;
  /** Disables activation and sets `aria-busy` while true. */
  loading?: boolean;
  /** Localized label shown while loading; falls back to `children`. */
  loadingLabel?: ReactNode;
};

/**
 * Native `<button>` (default `type="button"`), so Enter/Space, form behavior
 * and the disabled state keep their built-in semantics.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      children,
      className,
      type = 'button',
      variant = 'primary',
      disabled = false,
      loading = false,
      loadingLabel,
      ...props
    },
    ref,
  ) {
    return (
      <button
        {...props}
        ref={ref}
        type={type}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        data-variant={variant === 'secondary' ? 'secondary' : 'primary'}
        className={joinClassNames('ep-ui-button', className)}
      >
        {loading ? (loadingLabel ?? children) : children}
      </button>
    );
  },
);
