import type { Raster } from "../../media/models/Raster";
import type { PlannedShot } from "./PlannedShot";

// A screenshot the renderer took through the capture boundary, with the frames planned on it and how many regions the
// boundary had to mask (the gate requires none) and how many sensitive values it hid with solid blur (the gate allows them).
// The raster is released (null) once the GIF frames are drawn from it, except the last shot's; width and height stay for the gate.
export interface RenderedShot extends PlannedShot {
  raster: Raster | null;
  width: number;
  height: number;
  masks: number;
  hidden: number;
  sha256: string;
}
