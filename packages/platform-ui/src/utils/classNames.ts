/** Joins the truthy class names with single spaces, skipping empty values. */
export function joinClassNames(
  ...classNames: Array<string | false | null | undefined>
): string {
  return classNames.filter(Boolean).join(' ');
}
