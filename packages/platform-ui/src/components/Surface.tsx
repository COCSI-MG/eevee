'use client';
import { forwardRef, type HTMLAttributes } from 'react';
import { joinClassNames } from '../utils/classNames.js';

export type SurfaceProps = HTMLAttributes<HTMLElement>;

/**
 * Opt-in themed `<section>` that activates the foundation tokens for its
 * subtree. Typography and host identity remain inherited; the host supplies
 * the accessible label or heading.
 */
export const Surface = forwardRef<HTMLElement, SurfaceProps>(function Surface(
  { children, className, ...props },
  ref,
) {
  return (
    <section
      data-platform-theme="foundation"
      {...props}
      ref={ref}
      className={joinClassNames('ep-ui-surface', className)}
    >
      {children}
    </section>
  );
});
