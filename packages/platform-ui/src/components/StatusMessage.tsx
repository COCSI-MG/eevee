'use client';
import { forwardRef, type HTMLAttributes, type ReactNode } from 'react';
import { joinClassNames } from '../utils/classNames.js';

export type StatusKind = 'info' | 'loading' | 'error' | 'success';

export type StatusMessageProps = HTMLAttributes<HTMLDivElement> & {
  /** `error` is announced with `role="alert"`; others use `role="status"`. */
  kind?: StatusKind;
  /** Host-owned slot, e.g. a retry `Button`. */
  action?: ReactNode;
};

const statusKinds: readonly string[] = ['info', 'loading', 'error', 'success'];

function resolveStatusKind(kind: unknown): StatusKind {
  return typeof kind === 'string' && statusKinds.includes(kind)
    ? (kind as StatusKind)
    : 'info';
}

/**
 * Live-region feedback. The host controls localization, errors and retry
 * actions; the component never fetches data, starts timers or moves focus.
 */
export const StatusMessage = forwardRef<HTMLDivElement, StatusMessageProps>(
  function StatusMessage(
    { children, className, kind = 'info', action, ...props },
    ref,
  ) {
    const statusKind = resolveStatusKind(kind);

    return (
      <div
        {...props}
        ref={ref}
        role={statusKind === 'error' ? 'alert' : 'status'}
        aria-atomic={true}
        data-kind={statusKind}
        className={joinClassNames('ep-ui-status', className)}
      >
        <div className="ep-ui-status-content">{children}</div>
        {action !== null && action !== undefined ? (
          <div className="ep-ui-status-action">{action}</div>
        ) : null}
      </div>
    );
  },
);
