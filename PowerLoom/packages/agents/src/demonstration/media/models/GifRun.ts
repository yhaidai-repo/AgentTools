import type { Palette } from "gifenc";
import type { GifFrame } from "./GifFrame";
import type { Raster } from "./Raster";

// The state of one encoding run: the frame waiting for a possible repeat, the picture written last, and the palette the
// frames after the last whole frame share.
export interface GifRun {
  pending: GifFrame | null;
  written: Raster | null;
  scene: Palette | null;
  frames: number;
  durationMs: number;
  width: number;
  height: number;
}
