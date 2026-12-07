import { estimatePageZoom, isDevToolsViewport } from "./devtools-viewport";

const SCREEN = { outerWidth: 1536, outerHeight: 864 };
const BROWSER_TOOLBAR_HEIGHT = 88;

function chromiumWindow({
  zoom = 1,
  sideDevTools = 0,
  bottomDevTools = 0,
  outerWidth = SCREEN.outerWidth,
  outerHeight = SCREEN.outerHeight,
  frame = 0,
} = {}) {
  return {
    outerWidth,
    outerHeight,
    innerWidth: Math.round((outerWidth - frame - sideDevTools) / zoom),
    innerHeight: Math.round(
      (outerHeight - BROWSER_TOOLBAR_HEIGHT - bottomDevTools) / zoom,
    ),
  };
}

describe("estimatePageZoom", () => {
  it.each([0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2])(
    "recognizes browser zoom of %p",
    (zoom) => {
      expect(estimatePageZoom(chromiumWindow({ zoom }))).toBeCloseTo(zoom, 1);
    },
  );

  it("falls back to 1 when the width does not match any zoom level", () => {
    expect(estimatePageZoom({ outerWidth: 1536, innerWidth: 1180 })).toBe(1);
  });
});

describe("isDevToolsViewport", () => {
  it.each([0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 3])(
    "does not flag a Chromium window with zoom of %p",
    (zoom) => {
      expect(isDevToolsViewport(chromiumWindow({ zoom }))).toBe(false);
    },
  );

  it.each([1, 1.25, 1.5])(
    "does not flag a non maximized window with frame and zoom of %p",
    (zoom) => {
      expect(
        isDevToolsViewport(
          chromiumWindow({ zoom, outerWidth: 1200, outerHeight: 800, frame: 16 }),
        ),
      ).toBe(false);
    },
  );

  it("does not flag Firefox zoom, which also scales the outer size", () => {
    expect(
      isDevToolsViewport({
        outerWidth: 1024,
        outerHeight: 576,
        innerWidth: 1024,
        innerHeight: 517,
      }),
    ).toBe(false);
  });

  it.each([1, 1.25, 1.5, 2])(
    "flags DevTools docked to the side with zoom of %p",
    (zoom) => {
      expect(
        isDevToolsViewport(chromiumWindow({ zoom, sideDevTools: 400 })),
      ).toBe(true);
    },
  );

  it.each([1, 1.25, 1.5, 2])(
    "flags DevTools docked to the bottom with zoom of %p",
    (zoom) => {
      expect(
        isDevToolsViewport(chromiumWindow({ zoom, bottomDevTools: 350 })),
      ).toBe(true);
    },
  );

  it("flags side DevTools whose width mimics a zoom level", () => {
    expect(
      isDevToolsViewport(chromiumWindow({ sideDevTools: 307 })),
    ).toBe(true);
  });

  it("ignores windows without dimensions", () => {
    expect(
      isDevToolsViewport({
        outerWidth: 0,
        outerHeight: 0,
        innerWidth: 1024,
        innerHeight: 768,
      }),
    ).toBe(false);
  });
});
