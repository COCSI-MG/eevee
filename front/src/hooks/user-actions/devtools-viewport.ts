export interface WindowDimensions {
  outerWidth: number;
  outerHeight: number;
  innerWidth: number;
  innerHeight: number;
}

const DEVTOOLS_VIEWPORT_WIDTH_THRESHOLD_PX = 160;
const DEVTOOLS_VIEWPORT_HEIGHT_THRESHOLD_PX = 320;
const WINDOW_FRAME_TOLERANCE_PX = 32;
const BROWSER_ZOOM_LEVELS = [
  0.25, 1 / 3, 0.5, 2 / 3, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3,
  4, 5,
];

export function estimatePageZoom({
  outerWidth,
  innerWidth,
}: Pick<WindowDimensions, "outerWidth" | "innerWidth">): number {
  let bestZoom = 1;
  let bestGap = Number.POSITIVE_INFINITY;

  for (const zoom of BROWSER_ZOOM_LEVELS) {
    const gap = Math.abs(outerWidth - innerWidth * zoom);

    if (gap < bestGap) {
      bestGap = gap;
      bestZoom = zoom;
    }
  }

  return bestGap <= WINDOW_FRAME_TOLERANCE_PX ? bestZoom : 1;
}

export function isDevToolsViewport(dimensions: WindowDimensions): boolean {
  const { outerWidth, outerHeight, innerWidth, innerHeight } = dimensions;

  if (outerWidth <= 0 || outerHeight <= 0 || innerWidth <= 0 || innerHeight <= 0) {
    return false;
  }

  const zoom = estimatePageZoom(dimensions);
  const widthDiff = outerWidth - innerWidth * zoom;
  const heightDiff = outerHeight - innerHeight * zoom;

  if (
    widthDiff > DEVTOOLS_VIEWPORT_WIDTH_THRESHOLD_PX ||
    heightDiff > DEVTOOLS_VIEWPORT_HEIGHT_THRESHOLD_PX
  ) {
    return true;
  }

  return zoom !== 1 && heightDiff < -WINDOW_FRAME_TOLERANCE_PX;
}
