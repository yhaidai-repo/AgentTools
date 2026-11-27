import type { ListedUserAction } from "../models/ListedUserAction";

/**
 * What a grant is tied to: the parts of a user action a person approves. A changed one suspends the grant until a person
 * grants it again; the code, version, description and the built-ins it reads may change without that.
 */
export function declarationOf({ effect, needsPersonYes, declares }: Pick<ListedUserAction, "effect" | "needsPersonYes" | "declares">): string {
  const { writes, hosts, secrets } = declares;

  return JSON.stringify({ effect, needsPersonYes, writes: asSet(writes), hosts: asSet(hosts), secrets: asSet(secrets) });
}

// Another order or a name listed twice declares the same.
function asSet(names: string[]): string[] {
  return [...new Set(names)].sort();
}
