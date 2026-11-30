'use client';
import { forwardRef, useId, type HTMLAttributes, type ReactNode } from 'react';
import { joinClassNames } from '../utils/classNames.js';

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type PanelProps = Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  /** Required textual title; it names the article for assistive technology. */
  title: string;
  /** Optional supporting text, linked through `aria-describedby`. */
  description?: ReactNode;
  /** Heading element used for the title. Defaults to `2`. */
  headingLevel?: HeadingLevel;
  footer?: ReactNode;
};

const headingTags = {
  1: 'h1',
  2: 'h2',
  3: 'h3',
  4: 'h4',
  5: 'h5',
  6: 'h6',
} as const satisfies Record<HeadingLevel, string>;
const defaultHeadingLevel: HeadingLevel = 2;

function resolveHeadingLevel(level: unknown): HeadingLevel {
  return typeof level === 'number' && Object.hasOwn(headingTags, level)
    ? (level as HeadingLevel)
    : defaultHeadingLevel;
}

/**
 * Titled `<article>` with useId-based accessible name/description. It has no
 * implicit click interaction.
 */
export const Panel = forwardRef<HTMLElement, PanelProps>(function Panel(
  {
    title,
    description,
    headingLevel = defaultHeadingLevel,
    footer,
    children,
    className,
    ...props
  },
  ref,
) {
  const instanceId = useId();
  const titleId = `ep-panel-title-${instanceId}`;
  const descriptionId = `ep-panel-description-${instanceId}`;
  const HeadingTag = headingTags[resolveHeadingLevel(headingLevel)];
  const hasDescription = description !== null && description !== undefined;

  return (
    <article
      {...props}
      ref={ref}
      className={joinClassNames('ep-ui-panel', className)}
      aria-labelledby={titleId}
      aria-describedby={hasDescription ? descriptionId : undefined}
    >
      <header className="ep-ui-panel-header">
        <HeadingTag id={titleId} className="ep-ui-panel-title">
          {title}
        </HeadingTag>
        {hasDescription ? (
          <div id={descriptionId} className="ep-ui-panel-description">
            {description}
          </div>
        ) : null}
      </header>
      <div className="ep-ui-panel-content">{children}</div>
      {footer !== null && footer !== undefined ? (
        <footer className="ep-ui-panel-footer">{footer}</footer>
      ) : null}
    </article>
  );
});
