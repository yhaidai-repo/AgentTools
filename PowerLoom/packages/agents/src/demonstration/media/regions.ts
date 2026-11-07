import type { GuideRegion } from "@powerloom/core";
import type { Raster } from "./models/Raster";
import type { PixelBox } from "./models/PixelBox";

const SOLID = [32, 32, 32, 255];
const MID_GREY = 128;
const RING_WIDTH = 4;
/** How far the solid blur fill moves from the surrounding colour toward mid grey, so a reader sees something was hidden. */
export const SOLID_BLUR_SHIFT = 0.15;
// Blur here is a coarse mosaic: it hides detail but is not removal; passwords, OTPs, QR codes and identifiers use solid.
const BLUR_BLOCK = 16;

/** Why the region does not fit the image in its own pixels (top-left origin), or null. */
export function regionProblem(region: PixelBox, width: number, height: number): string | null {
  const values = [region.x, region.y, region.width, region.height];

  if (!values.every(Number.isInteger)) {
    return "Region coordinates must be whole pixels.";
  }

  if (region.width < 1 || region.height < 1 || region.x < 0 || region.y < 0) {
    return "Region needs a positive size and a non-negative origin.";
  }

  if (region.x + region.width > width || region.y + region.height > height) {
    return `Region ${region.x},${region.y} ${region.width}×${region.height} leaves the ${width}×${height} image.`;
  }

  return null;
}

export function applyRegion(raster: Raster, region: PixelBox & { style: GuideRegion["style"] }): void {
  if (region.style === "solid") {
    applySolidBlur(raster, region);

    return;
  }

  mosaic(raster, region);
}

/** Hides the box with one colour taken only from the ring of pixels just outside it: nothing inside the box influences the result. */
export function applySolidBlur(raster: Raster, box: PixelBox): void {
  fillBox(raster, box, solidBlurColor(raster, box));
}

export function fillBox(raster: Raster, box: PixelBox, color: number[]): void {
  for (let pixel = 0; pixel < box.width * box.height; pixel++) {
    writePixel(raster, box.x + (pixel % box.width), box.y + Math.floor(pixel / box.width), color);
  }
}

function mosaic(raster: Raster, region: PixelBox): void {
  const columns = Math.ceil(region.width / BLUR_BLOCK);
  const rows = Math.ceil(region.height / BLUR_BLOCK);

  for (let block = 0; block < columns * rows; block++) {
    const x = region.x + (block % columns) * BLUR_BLOCK;
    const y = region.y + Math.floor(block / columns) * BLUR_BLOCK;
    const box = { x, y, width: Math.min(BLUR_BLOCK, region.x + region.width - x), height: Math.min(BLUR_BLOCK, region.y + region.height - y) };

    fillBox(raster, box, averageOf(raster, box));
  }
}

function averageOf(raster: Raster, box: PixelBox): number[] {
  const count = box.width * box.height;

  return channelSums(raster, box).map((value) => Math.round(value / count));
}

function channelSums(raster: Raster, box: PixelBox): number[] {
  const sum = [0, 0, 0, 0];

  for (let pixel = 0; pixel < box.width * box.height; pixel++) {
    const offset = ((box.y + Math.floor(pixel / box.width)) * raster.width + box.x + (pixel % box.width)) * 4;

    sum.forEach((_, channel) => { sum[channel] += raster.data[offset + channel]; });
  }

  return sum;
}

function solidBlurColor(raster: Raster, box: PixelBox): number[] {
  const ring = ringAround(raster, box);
  const count = ring.reduce((total, strip) => total + strip.width * strip.height, 0);

  if (count === 0) {
    return SOLID;
  }

  const sums = ring.map((strip) => channelSums(raster, strip));
  const average = [0, 1, 2].map((channel) => sums.reduce((total, sum) => total + sum[channel], 0) / count);

  return [...average.map(towardMidGrey), 255];
}

function towardMidGrey(value: number): number {
  return Math.round(value + (MID_GREY - value) * SOLID_BLUR_SHIFT);
}

function ringAround(raster: Raster, box: PixelBox): PixelBox[] {
  const wide = box.width + 2 * RING_WIDTH;
  const strips = [
    { x: box.x - RING_WIDTH, y: box.y - RING_WIDTH, width: wide, height: RING_WIDTH },
    { x: box.x - RING_WIDTH, y: box.y + box.height, width: wide, height: RING_WIDTH },
    { x: box.x - RING_WIDTH, y: box.y, width: RING_WIDTH, height: box.height },
    { x: box.x + box.width, y: box.y, width: RING_WIDTH, height: box.height },
  ];

  return strips.map((strip) => insideImage(raster, strip)).filter((strip): strip is PixelBox => strip !== null);
}

function insideImage(raster: Raster, box: PixelBox): PixelBox | null {
  const left = Math.max(0, box.x);
  const top = Math.max(0, box.y);
  const right = Math.min(raster.width, box.x + box.width);
  const bottom = Math.min(raster.height, box.y + box.height);

  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : null;
}

export function writePixel(raster: Raster, x: number, y: number, color: number[]): void {
  if (x < 0 || y < 0 || x >= raster.width || y >= raster.height) {
    return;
  }

  const offset = (y * raster.width + x) * 4;

  color.forEach((value, channel) => { raster.data[offset + channel] = value; });
}
