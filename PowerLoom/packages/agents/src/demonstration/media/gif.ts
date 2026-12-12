/// <reference path="./gifenc.d.ts" />
import gifenc, { type Encoder, type Palette } from "gifenc";
import type { GifEncoding } from "./models/GifEncoding";
import type { GifFrame } from "./models/GifFrame";
import type { GifRun } from "./models/GifRun";
import type { Raster } from "./models/Raster";

// gifenc is CommonJS bundled by esbuild: Node's ESM loader sees no named exports, only the default.
const { GIFEncoder, applyPalette, quantize } = gifenc;
// After the first frame only the pixels that changed are drawn, over the frame before (dispose 1 = keep it): a cursor
// glide over one screenshot costs a few hundred bytes per frame instead of a whole image.
const KEEP_PREVIOUS = 1;
const MAX_COLORS = 256;
// Above this share of changed pixels (a new page, not a cursor step or a caption) the whole frame is drawn: a pixel both
// pages share would otherwise keep the earlier palette's colour, and the old page shows through as a faint ghost.
const WHOLE_FRAME_SHARE = 0.2;

/**
 * Encodes already sanitized, composited frames of one size, streamed one at a time; a frame's delay is in milliseconds. A frame
 * identical to the one before is merged into it (a longer delay instead of a repeated image). Stops without a GIF once more than
 * `maxFrames` merged frames are seen. Loops forever, no metadata.
 */
export async function encodeGif(frames: AsyncIterable<GifFrame>, maxFrames: number): Promise<GifEncoding> {
  const gif = GIFEncoder();
  const run: GifRun = { pending: null, written: null, scene: null, frames: 0, durationMs: 0, width: 0, height: 0 };

  for await (const frame of frames) {
    absorb(gif, run, frame);

    if (run.frames > maxFrames) {
      return summary(run, null);
    }
  }

  flush(gif, run);
  gif.finish();

  return summary(run, Buffer.from(gif.bytes()));
}

function absorb(gif: Encoder, run: GifRun, frame: GifFrame): void {
  run.durationMs += frame.delayMs;

  if (run.pending && isRepeat(run.pending.raster, frame.raster)) {
    run.pending.delayMs += frame.delayMs;

    return;
  }

  flush(gif, run);
  run.pending = frame;
  run.frames++;

  if (run.frames === 1) {
    run.width = frame.raster.width;
    run.height = frame.raster.height;
  }
}

function flush(gif: Encoder, run: GifRun): void {
  if (!run.pending) {
    return;
  }

  run.scene = writeFrame(gif, run.pending, run.written, run.scene);
  run.written = run.pending.raster;
  run.pending = null;
}

function isRepeat(previous: Raster, next: Raster): boolean {
  return previous.width === next.width && previous.data.equals(next.data);
}

function summary(run: GifRun, gif: Buffer | null): GifEncoding {
  return { gif, frames: run.frames, durationMs: run.durationMs, width: run.width, height: run.height };
}

// The palette the frame was drawn with, which the frames after it share until the next whole frame.
function writeFrame(gif: Encoder, frame: GifFrame, previous: Raster | null, scene: Palette | null): Palette {
  const changed = previous && previous.width === frame.raster.width && previous.height === frame.raster.height ? changedPixels(previous, frame.raster) : null;

  if (!scene || !changed || changed.count === 0 || isNewPage(changed)) {
    return writeWhole(gif, frame);
  }

  writeChanges(gif, frame, changed, scene);

  return scene;
}

function isNewPage(changed: { mask: Uint8Array; count: number }): boolean {
  return changed.count > changed.mask.length * WHOLE_FRAME_SHARE;
}

// One entry stays free for the transparent colour of the frames that follow.
function writeWhole(gif: Encoder, frame: GifFrame): Palette {
  const rgba = rgbaOf(frame.raster);
  const palette = quantize(rgba, MAX_COLORS - 1);

  gif.writeFrame(applyPalette(rgba, palette), frame.raster.width, frame.raster.height, { palette, delay: frame.delayMs, repeat: 0 });

  return palette;
}

// Only the changed pixels are drawn, in the scene's palette: a pixel the cursor leaves gets back the exact colour it had,
// where a palette of its own would leave a faint trail. Every other pixel is transparent.
function writeChanges(gif: Encoder, frame: GifFrame, changed: { mask: Uint8Array; count: number }, scene: Palette): void {
  const index = applyPalette(rgbaOf(frame.raster), scene);
  const transparentIndex = scene.length;

  changed.mask.forEach((isChanged, pixel) => {
    if (!isChanged) {
      index[pixel] = transparentIndex;
    }
  });

  gif.writeFrame(index, frame.raster.width, frame.raster.height, { palette: [...scene, [0, 0, 0]], delay: frame.delayMs, transparent: true, transparentIndex, dispose: KEEP_PREVIOUS });
}

function changedPixels(previous: Raster, next: Raster): { mask: Uint8Array; count: number } {
  const mask = new Uint8Array(next.width * next.height);
  let count = 0;

  for (let pixel = 0; pixel < mask.length; pixel++) {
    mask[pixel] = previous.data.readUInt32LE(pixel * 4) === next.data.readUInt32LE(pixel * 4) ? 0 : 1;
    count += mask[pixel];
  }

  return { mask, count };
}

function rgbaOf(raster: Raster): Uint8Array {
  return new Uint8Array(raster.data.buffer, raster.data.byteOffset, raster.data.length);
}
