// What a look into one shared package cache found.
export interface PackageCacheProbe {
  /** No file of it was written or read within the idle days. */
  idle: boolean;
  sizeKb: number;
}
