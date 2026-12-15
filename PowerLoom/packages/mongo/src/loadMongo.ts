type Mongo = typeof import("mongodb");

let driver: Promise<Mongo> | undefined;

/** The MongoDB driver, loaded on first use: its BSON library allocates a 17 MB buffer as soon as it is imported. */
export function loadMongo(): Promise<Mongo> {
  driver ??= import("mongodb");

  return driver;
}
