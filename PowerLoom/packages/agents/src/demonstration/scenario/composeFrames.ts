import type { Raster } from "../media/models/Raster";
import { drawClickPulse, drawPointer } from "../media/overlay";
import { copyRaster, scaleDown } from "../media/raster";
import type { PlannedFrame } from "./models/PlannedFrame";
import type { RenderedShot } from "./models/RenderedShot";
import { GIF_WIDTH } from "./timing";

type OutputFrame = { raster: Raster; delayMs: number };

// The GIF's frames: each screenshot scaled to the GIF width once, the cursor and pulse drawn per planned frame, and a
// frame identical to the one before merged into it (a longer delay instead of a repeated image).
export function composeFrames(shots: RenderedShot[]): OutputFrame[] {
  const frames = shots.flatMap((shot) => framesOf(shot));

  return frames.reduce<OutputFrame[]>(mergeRepeat, []);
}

function framesOf(shot: RenderedShot): OutputFrame[] {
  const { raster, scale } = scaleDown(shot.raster, GIF_WIDTH);

  return shot.frames.map((frame) => ({ raster: drawn(raster, frame, scale), delayMs: frame.delayMs }));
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

function mergeRepeat(frames: OutputFrame[], frame: OutputFrame): OutputFrame[] {
  const last = frames.at(-1);

  if (last && last.raster.width === frame.raster.width && last.raster.data.equals(frame.raster.data)) {
    last.delayMs += frame.delayMs;

    return frames;
  }

  frames.push(frame);

  return frames;
}
