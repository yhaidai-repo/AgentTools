import type { GuideRegion } from "@powerloom/core";
import type { PixelBox } from "./models/PixelBox";
import type { Raster } from "./models/Raster";
import { copyRaster, cropRaster } from "./raster";
import { applyRegion, regionProblem } from "./regions";

/** The derivative of a masked capture: the agent's regions (in the capture's pixels), then the crop. */
export function deriveImage(masked: Raster, regions: GuideRegion[], crop: PixelBox | null): { raster: Raster } | { problem: string } {
  const problem = regions.map((region) => regionProblem(region, masked.width, masked.height)).find(Boolean)
    ?? (crop ? regionProblem(crop, masked.width, masked.height) : null);

  if (problem) {
    return { problem };
  }

  const raster = copyRaster(masked);

  regions.forEach((region) => applyRegion(raster, region));

  return { raster: crop ? cropRaster(raster, crop) : raster };
}
