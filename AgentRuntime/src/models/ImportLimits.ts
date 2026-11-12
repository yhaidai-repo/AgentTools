/** The most a run's commits may bring into the shared clone: how many new objects, and how big they are once unpacked (a bundle is compressed). */
export interface ImportLimits {
  objects: number;
  bytes: number;
}
