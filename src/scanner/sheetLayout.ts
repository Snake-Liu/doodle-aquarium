export interface Point2D {
  readonly x: number;
  readonly y: number;
}

/**
 * Canonical coordinate system for the Coloring Sheet scan region (512 x 512).
 * Both the printable sheet renderer and the camera perspective-warp scanner share
 * these exact coordinates so no layout constant is ever duplicated.
 */
export const SHEET_LAYOUT = {
  canonicalSize: 512,
  markerSize: 42,
  markerModuleRatio: 7, // 1:1:3:1:1 finder pattern
  markers: {
    tl: { x: 34, y: 34 },
    tr: { x: 478, y: 34 },
    br: { x: 478, y: 478 },
    bl: { x: 34, y: 478 },
  },
  barcode: {
    x: 96,
    y: 20,
    width: 320,
    height: 28,
    cellCount: 11, // [1, 0, ...7 species bits (Hamming [7,4])..., 1, 1]
    dataBitCount: 7,
    startSync: [1, 0] as const,
    endSync: [1, 1] as const,
  },
  templateBox: {
    x: 64,
    y: 92,
    size: 384,
  },
  /** Printable A4 sheet dimensions at ~150 DPI (eco 2x2 quad layout: 4 creatures per A4) */
  printPage: {
    width: 1240,
    height: 1754,
    scanFrameX: 90,
    scanFrameY: 360,
    scanFrameSize: 1060,
    quadGrid: {
      cols: 2,
      rows: 2,
      marginX: 48,
      headerHeight: 138,
      footerHeight: 82,
      gapX: 36,
      gapY: 42,
      labelHeight: 50,
      scanFrameSize: 540,
    },
  },
} as const;
