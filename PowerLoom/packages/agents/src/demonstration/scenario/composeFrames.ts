import type { GifFrame } from "../media/models/GifFrame";
import type { Raster } from "../media/models/Raster";
import { drawClickPulse, drawPointer } from "../media/overlay";
import { copyRaster, scaleDown } from "../media/raster";
import type { PlannedFrame } from "./models/PlannedFrame";
import type { RenderedShot } from "./models/RenderedShot";
import { GIF_WIDTH } from "./timing";

// The GIF's frames, one at a time: each screenshot scaled to the GIF width once, the cursor and pulse drawn per planned
// frame. A screenshot's full raster is released once it is scaled, except the last one, which the agent still gets.
// The event loop gets a turn between frames.
export async function* composeFrames(shots: RenderedShot[]): AsyncGenerator<GifFrame> {
  for (const [index, shot] of shots.entries()) {
    yield* framesOf(shot, index === shots.length - 1);
  }
}

async function* framesOf(shot: RenderedShot, isLast: boolean): AsyncGenerator<GifFrame> {
  const { raster, scale } = scaleDown(shot.raster!, GIF_WIDTH);

  if (!isLast) {
    shot.raster = null;
  }

  for (const frame of shot.frames) {
    await new Promise(setImmediate);

    yield { raster: drawn(raster, frame, scale), delayMs: frame.delayMs };
  }
}

function drawn(base: Raster, frame: PlannedFrame, scale: number): Raster {
  const raster = copyRaster(base);

  if (!frame.cursor) {
    return raster;
  }

  const x = frame.cursor.x * scale;
  const y = frame.cursor.y * scale;

  if (frame.pulse !== null) {
    drawClickPulse(raster, x, y, frame.pulse);
  }

  drawPointer(raster, x, y);

  return raster;
}
