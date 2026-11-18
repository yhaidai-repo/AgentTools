import { MongoServerError } from "mongodb";
import type { MongoWriteAnswer } from "./models/MongoWriteAnswer";

// The server answers these for a wrong or rotated login, or a user without the right: Unauthorized, AuthenticationFailed.
const DENIED_CODES = [13, 18];
const ILLEGAL_OPERATION = 20;
const STANDALONE = /Transaction numbers are only allowed on a replica set member or mongos/i;
const STANDALONE_TEXT = "mongo_write needs a server that is a replica set, because its operations run in one transaction: this one is a standalone. PowerLoom's managed Local Mongo (started from Configuration → Data → Local Mongo) is a one-node replica set. Nothing was changed.";

/** The answer for an error thrown before the commit. */
export function failureOf(error: unknown): MongoWriteAnswer {
  const code = error instanceof MongoServerError ? Number(error.code) : NaN;

  return { ok: false, message: failureText(error as Error, code), denied: DENIED_CODES.includes(code) };
}

// Everything that fails before the commit has aborted the transaction, so nothing was changed.
function failureText(error: Error, code: number): string {
  return isStandalone(error, code) ? STANDALONE_TEXT : `${sentence(error.message)} Nothing was changed.`;
}

function isStandalone(error: Error, code: number): boolean {
  return code === ILLEGAL_OPERATION && STANDALONE.test(error.message);
}

function sentence(text: string): string {
  const trimmed = text.trim();

  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}
