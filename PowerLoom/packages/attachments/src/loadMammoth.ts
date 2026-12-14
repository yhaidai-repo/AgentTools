type Mammoth = typeof import("mammoth");

let library: Promise<Mammoth> | undefined;

/** The Word reader, loaded on first use: it brings its zip and XML libraries with it. */
export function loadMammoth(): Promise<Mammoth> {
  library ??= import("mammoth").then((module) => module.default);

  return library;
}
