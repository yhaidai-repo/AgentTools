import { writeValueProblem } from "../mongoGuard";
import type { MongoDocument } from "./models/MongoDocument";
import type { MongoOperation } from "./models/MongoOperation";
import type { MongoWriteLimits } from "./models/MongoWriteLimits";

export const DEFAULT_LIMITS: MongoWriteLimits = { maxOperations: 20, maxDocuments: 1000 };

const DATABASE_NAME = /^[A-Za-z0-9_-]{1,63}$/;
const COLLECTION_NAME = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}$/;
// The server's own databases hold users, roles and the replica set's log: nothing here writes to them.
const SYSTEM_DATABASES = new Set(["admin", "local", "config"]);

/** Why a call may not run, or null: the database, the size of the list, and every operation. Nothing has been sent to the server yet. */
export function callProblem(database: string, operations: MongoOperation[], limits: MongoWriteLimits): string | null {
  return databaseProblem(database) ?? sizeProblem(operations, limits) ?? operations.map(operationProblem).find((problem) => problem !== null) ?? null;
}

export function databaseProblem(database: string): string | null {
  if (!DATABASE_NAME.test(database)) {
    return "Refused: a database name is 1 to 63 letters, digits, '_' or '-'.";
  }

  return SYSTEM_DATABASES.has(database) ? `Refused: ${database} is a database of the server itself; nothing here writes to it.` : null;
}

function sizeProblem(operations: MongoOperation[], limits: MongoWriteLimits): string | null {
  if (operations.length === 0) {
    return "Refused: the list of operations is empty.";
  }

  if (operations.length > limits.maxOperations) {
    return `Refused: ${operations.length} operations in one call; at most ${limits.maxOperations}. Split them over calls.`;
  }

  const inserted = operations.reduce((total, operation) => total + (operation.op === "insertMany" ? operation.documents.length : 0), 0);

  return inserted > limits.maxDocuments ? `Refused: ${inserted} documents to insert in one call; at most ${limits.maxDocuments}. Split them over calls.` : null;
}

function operationProblem(operation: MongoOperation, index: number): string | null {
  const where = `operation ${index + 1} (${operation.op} on ${operation.collection})`;

  return collectionProblem(operation.collection, where) ?? specificProblem(operation, where, index);
}

function specificProblem(operation: MongoOperation, where: string, index: number): string | null {
  switch (operation.op) {
    case "insertMany":
      return insertProblem(operation, where);
    case "updateMany":
      return updateProblem(operation, where);
    case "replaceOne":
      return replaceProblem(operation, where);
    case "deleteMany":
      return deleteProblem(operation, where);
    default:
      return `Refused: operation ${index + 1} is ${String((operation as { op?: unknown }).op)}; the operations are insertMany, updateMany, replaceOne and deleteMany.`;
  }
}

export function collectionProblem(collection: string, where: string): string | null {
  if (!COLLECTION_NAME.test(collection) || collection.startsWith("system.")) {
    return `Refused: ${where}: a collection name is letters, digits, '_', '-' and '.', starting with a letter, digit or '_', and not system.*.`;
  }

  return null;
}

function insertProblem(operation: Extract<MongoOperation, { op: "insertMany" }>, where: string): string | null {
  if (!Array.isArray(operation.documents) || operation.documents.length === 0) {
    return `Refused: ${where} has no documents.`;
  }

  return operation.documents.map((document) => documentProblem(document, where, "a document")).find((problem) => problem !== null) ?? null;
}

function updateProblem(operation: Extract<MongoOperation, { op: "updateMany" }>, where: string): string | null {
  return filterProblem(operation.filter, where) ?? updateDocumentProblem(operation.update, where) ?? writeValueProblem(operation.update, `the update of ${where}`);
}

function replaceProblem(operation: Extract<MongoOperation, { op: "replaceOne" }>, where: string): string | null {
  return filterProblem(operation.filter, where) ?? documentProblem(operation.replacement, where, "the replacement") ?? writeValueProblem(operation.replacement, `the replacement of ${where}`);
}

function deleteProblem(operation: Extract<MongoOperation, { op: "deleteMany" }>, where: string): string | null {
  return filterProblem(operation.filter, where);
}

// An empty filter would change or remove every document of the collection: to do that, say what they have in common.
function filterProblem(filter: MongoDocument, where: string): string | null {
  if (!isObject(filter) || Object.keys(filter).length === 0) {
    return `Refused: ${where} has an empty filter, which would reach every document of the collection. Name what the documents have in common.`;
  }

  return writeValueProblem(filter, `the filter of ${where}`);
}

function updateDocumentProblem(update: MongoDocument, where: string): string | null {
  const keys = isObject(update) ? Object.keys(update) : [];

  return keys.length > 0 && keys.every((key) => key.startsWith("$")) ? null : `Refused: the update of ${where} must be update operators such as { "$set": { … } }, not a document or a pipeline.`;
}

function documentProblem(document: MongoDocument, where: string, what: string): string | null {
  if (!isObject(document)) {
    return `Refused: ${what} of ${where} is not an object.`;
  }

  return Object.keys(document).some((key) => key.startsWith("$")) ? `Refused: ${what} of ${where} has a field that starts with '$'.` : null;
}

function isObject(value: unknown): value is MongoDocument {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
