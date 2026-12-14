type Png = typeof import("pngjs").PNG;

let library: Promise<Png> | undefined;

/** The PNG codec, loaded on first use: only a demonstration run reads or writes screenshots. */
export function loadPng(): Promise<Png> {
  library ??= import("pngjs").then((module) => module.PNG);

  return library;
}
