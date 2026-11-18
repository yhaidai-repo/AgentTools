import type { MongoOperation } from "@powerloom/mongo";

// The log's request line is cut here.
const MAX_REQUEST_CHARS = 500;
const MAX_SHAPE_ITEMS = 5;

// What the data access log keeps of a write: the operation kinds, the collections, the shape of the filters (their fields and
// operators, which say what the call reaches) and the number of documents or the names of the fields an update sets. Never a
// value: not a document's contents, not an update's values, not the values a filter compares with (an email, a social
// security number): they can hold personal or health data. A leaf shows as ?.
export function mongoWriteRequestText(database: string, operations: MongoOperation[], dryRun: boolean | undefined): string {
  return `${dryRun ? "[dry run] " : ""}${database}: ${operations.map(operationText).join("; ")}`.slice(0, MAX_REQUEST_CHARS);
}

/** The reason a failed call is logged with: the server's text without the values it quotes (a duplicate key error names the key's value). */
export function loggedReasonOf(message: string): string {
  return withoutBraces(message).replace(/\bindex: \S+/gi, "index: …").replace(/\bdup key: \S*/gi, "dup key: …");
}

function withoutBraces(message: string): string {
  const replaced = message.replace(/\{[^{}]*\}/g, "{…}");

  return replaced === message ? message : withoutBraces(replaced);
}

function operationText(operation: MongoOperation): string {
  switch (operation.op) {
    case "insertMany":
      return `insertMany ${operation.collection} (${operation.documents.length} documents)`;
    case "updateMany":
      return `updateMany ${operation.collection} filter ${shapeOf(operation.filter)} ${updateText(operation.update)}`;
    case "replaceOne":
      return `replaceOne ${operation.collection} filter ${shapeOf(operation.filter)}`;
    case "deleteMany":
      return `deleteMany ${operation.collection} filter ${shapeOf(operation.filter)}`;
    default:
      return `${String((operation as { op?: unknown }).op)} (not an operation this tool runs)`;
  }
}

// The keys and operators of a value, nested, with every leaf as ?; the first items of an array only.
/** A filter as the log keeps it: its fields and operators, every value shown as ?. */
export function shapeOf(value: unknown): string {
  return JSON.stringify(shapeValue(value));
}

function shapeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.slice(0, MAX_SHAPE_ITEMS).map(shapeValue);
  }

  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, shapeValue(nested)]));
  }

  return "?";
}

function updateText(update: Record<string, unknown>): string {
  return Object.entries(update).map(([operator, fields]) => `${operator} [${fieldNamesOf(fields).join(", ")}]`).join(" ");
}

function fieldNamesOf(fields: unknown): string[] {
  return typeof fields === "object" && fields !== null ? Object.keys(fields) : [];
}
