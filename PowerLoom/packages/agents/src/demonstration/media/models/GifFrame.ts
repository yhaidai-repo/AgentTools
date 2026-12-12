import type { Raster } from "./Raster";

// One image of a GIF and how long it stays, in milliseconds.
export interface GifFrame {
  raster: Raster;
  delayMs: number;
}
