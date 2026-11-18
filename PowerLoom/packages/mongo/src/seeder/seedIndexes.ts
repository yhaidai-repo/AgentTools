import type { Collection, Document, IndexDescription } from "mongodb";
import { writeValueProblem } from "../mongoGuard";
import type { IndexCopy } from "./models/IndexCopy";

// The options of an index that mean the same on another server; anything else (the version, the namespace, the build state of
// the source) stays behind.
const KEPT_OPTIONS = ["unique", "sparse", "expireAfterSeconds", "partialFilterExpression", "collation", "weights", "default_language", "language_override", "textIndexVersion", "hidden"] as const;

/** Creates on the target the indexes the source collection has besides _id; an index it can't carry over is named in the note, not an error. */
export async function copyIndexes(source: Collection<Document>, target: Collection<Document>): Promise<IndexCopy> {
  const found = (await source.listIndexes().toArray()).filter((index) => index.name !== "_id_");
  const carried = found.filter((index) => writeValueProblem(index.partialFilterExpression, "an index") === null);
  const left = found.length - carried.length;

  if (carried.length === 0) {
    return { created: 0, note: left > 0 ? `${left} index(es) not copied: their partial filter uses server-side JavaScript` : undefined };
  }

  await target.createIndexes(carried.map(descriptionOf));

  return { created: carried.length, note: left > 0 ? `${left} index(es) not copied: their partial filter uses server-side JavaScript` : undefined };
}

function descriptionOf(index: Document): IndexDescription {
  const kept = Object.fromEntries(KEPT_OPTIONS.filter((option) => index[option] !== undefined).map((option) => [option, index[option]]));

  return { key: index.key, name: index.name, ...kept } as IndexDescription;
}

/** How many indexes besides _id the source collection has, for a dry run. */
export async function countIndexes(source: Collection<Document>): Promise<number> {
  return (await source.listIndexes().toArray()).filter((index) => index.name !== "_id_").length;
}
