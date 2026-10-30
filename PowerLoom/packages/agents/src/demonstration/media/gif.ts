/// <reference path="./gifenc.d.ts" />
import gifenc, { type Encoder } from "gifenc";
import type { Raster } from "./models/Raster";

// gifenc is CommonJS bundled by esbuild: Node's ESM loader sees no named exports, only the default.
const { GIFEncoder, applyPalette, quantize } = gifenc;
// After the first frame only the pixels that changed are drawn, over the frame before (dispose 1 = keep it): a cursor
// glide over one screenshot costs a few hundred bytes per frame instead of a whole image.
const KEEP_PREVIOUS = 1;
const MAX_COLORS = 256;

type Frame = { raster: Raster; delayMs: number };

/** Encodes already sanitized, composited frames of one size; a frame's delay is in milliseconds. Loops forever, no metadata. */
export function encodeGif(frames: Frame[]): Buffer {
  const gif = GIFEncoder();

  frames.forEach((frame, index) => writeFrame(gif, frame, frames[index - 1]?.raster ?? null));
  gif.finish();

  return Buffer.from(gif.bytes());
}

function writeFrame(gif: Encoder, frame: Frame, previous: Raster | null): void {
  const changed = previous && previous.width === frame.raster.width && previous.height === frame.raster.height ? changedPixels(previous, frame.raster) : null;

  if (!changed || changed.count === 0) {
    writeWhole(gif, frame);

    return;
  }

  writeChanges(gif, frame, changed);
}

function writeWhole(gif: Encoder, frame: Frame): void {
  const rgba = rgbaOf(frame.raster);
  const palette = quantize(rgba, MAX_COLORS);

  gif.writeFrame(applyPalette(rgba, palette), frame.raster.width, frame.raster.height, { palette, delay: frame.delayMs, repeat: 0 });
}

// The changed pixels get their own palette (one entry kept for transparency); every other pixel is transparent.
function writeChanges(gif: Encoder, frame: Frame, changed: { mask: Uint8Array; count: number }): void {
  const rgba = rgbaOf(frame.raster);
  const palette = quantize(onlyChanged(rgba, changed), MAX_COLORS - 1);
  const index = applyPalette(rgba, palette);
  const transparentIndex = palette.length;

  changed.mask.forEach((isChanged, pixel) => {
    if (!isChanged) {
      index[pixel] = transparentIndex;
    }
  });

  gif.writeFrame(index, frame.raster.width, frame.raster.height, { palette: [...palette, [0, 0, 0]], delay: frame.delayMs, transparent: true, transparentIndex, dispose: KEEP_PREVIOUS });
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

function onlyChanged(rgba: Uint8Array, changed: { mask: Uint8Array; count: number }): Uint8Array {
  const compact = new Uint8Array(changed.count * 4);
  let at = 0;

  changed.mask.forEach((isChanged, pixel) => {
    if (!isChanged) {
      return;
    }

    compact.set(rgba.subarray(pixel * 4, pixel * 4 + 4), at);
    at += 4;
  });

  return compact;
}

function rgbaOf(raster: Raster): Uint8Array {
  return new Uint8Array(raster.data.buffer, raster.data.byteOffset, raster.data.length);
}
