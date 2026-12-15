// The driver's server errors, told apart by name: an instanceof check would need the driver loaded.
const SERVER_ERROR_NAMES = new Set(["MongoServerError", "MongoBulkWriteError", "MongoClientBulkWriteError", "MongoWriteConcernError"]);

/** The code the server answered with, or NaN for an error that didn't come from the server. */
export function serverErrorCode(error: unknown): number {
  const { name, code } = error as { name?: string; code?: unknown };

  return SERVER_ERROR_NAMES.has(name ?? "") ? Number(code) : NaN;
}
