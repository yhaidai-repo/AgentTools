/// <reference path="./gifenc.d.ts" />
import gifenc, { type Encoder, type Palette } from "gifenc";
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

type Frame = { raster: Raster; delayMs: number };

/** Encodes already sanitized, composited frames of one size; a frame's delay is in milliseconds. Loops forever, no metadata. */
export function encodeGif(frames: Frame[]): Buffer {
  const gif = GIFEncoder();
  let scene: Palette | null = null;

  frames.forEach((frame, index) => {
    scene = writeFrame(gif, frame, frames[index - 1]?.raster ?? null, scene);
  });
  gif.finish();

  return Buffer.from(gif.bytes());
}

// The palette the frame was drawn with, which the frames after it share until the next whole frame.
function writeFrame(gif: Encoder, frame: Frame, previous: Raster | null, scene: Palette | null): Palette {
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
function writeWhole(gif: Encoder, frame: Frame): Palette {
  const rgba = rgbaOf(frame.raster);
  const palette = quantize(rgba, MAX_COLORS - 1);

  gif.writeFrame(applyPalette(rgba, palette), frame.raster.width, frame.raster.height, { palette, delay: frame.delayMs, repeat: 0 });

  return palette;
}

// Only the changed pixels are drawn, in the scene's palette: a pixel the cursor leaves gets back the exact colour it had,
// where a palette of its own would leave a faint trail. Every other pixel is transparent.
function writeChanges(gif: Encoder, frame: Frame, changed: { mask: Uint8Array; count: number }, scene: Palette): void {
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
