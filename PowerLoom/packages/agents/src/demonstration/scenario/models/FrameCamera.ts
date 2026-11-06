import type { Raster } from "../../media/models/Raster";

// The screenshot side of the browser tool interface as the renderer uses it: the open case's viewport, through the
// capture boundary (masked, raw file kept on the browser host).
export interface FrameCamera {
  captureFrame(file: string): Promise<{ raster: Raster; masks: number; hidden: number; sha256: string } | { problem: string }>;
}
