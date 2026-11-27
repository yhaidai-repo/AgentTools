import { z } from "zod";

type Node = Record<string, unknown>;

// A schema with none of these says nothing about its value.
const SHAPING_KEYS = ["type", "anyOf", "oneOf", "allOf", "enum", "const", "$ref", "not"];

/**
 * Every name a caller can set in an input, nested ones too ("definition.nodes.agent"). "*" stands for a record's own
 * keys, and a name ending in "?" takes a value of any shape.
 */
export function inputNames(schema: z.ZodType): string[] {
  const root = z.toJSONSchema(schema, { io: "input", unrepresentable: "any" }) as Node;

  return [...new Set(namesIn(root, "", root, new Set()))].sort();
}

function namesIn(node: Node, path: string, root: Node, outer: Set<Node>): string[] {
  const target = referenced(node, root);

  // A shape that holds itself names nothing new the second time round.
  if (outer.has(target)) {
    return [];
  }

  if (!SHAPING_KEYS.some((key) => key in target)) {
    return [`${path}?`];
  }

  const within = new Set(outer).add(target);
  const members = membersOf(target, path).flatMap(([name, child]) => [name, ...namesIn(child, name, root, within)]);

  return [...members, ...branchesOf(target).flatMap((branch) => namesIn(branch, path, root, within))];
}

function referenced(node: Node, root: Node): Node {
  const reference = node.$ref;

  if (typeof reference !== "string") {
    return node;
  }

  return reference === "#" ? root : (root.$defs as Record<string, Node>)[reference.replace("#/$defs/", "")]!;
}

// The properties, and a record's values, each under its name.
function membersOf(node: Node, path: string): [string, Node][] {
  const under = (name: string) => (path ? `${path}.${name}` : name);
  const properties = Object.entries((node.properties ?? {}) as Record<string, Node>).map(([name, child]): [string, Node] => [under(name), child]);
  const values = node.additionalProperties;

  return typeof values === "object" && values !== null ? [...properties, [under("*"), values as Node]] : properties;
}

// What holds the same value in another shape: a union's branches, a list's items.
function branchesOf(node: Node): Node[] {
  return ["anyOf", "oneOf", "allOf", "items", "prefixItems"].flatMap((key): Node[] => [(node[key] ?? []) as Node | Node[]].flat());
}
