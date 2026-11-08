import type { Catalog } from "./models/Catalog";
import type { ForeignKey } from "./models/ForeignKey";
import type { KeepNode } from "./models/KeepNode";
import type { TableRule } from "./models/TableRule";

// Which table's rows depend on which: a table with rows in the snapshot is linked to the parent of each of its foreign
// keys, except a self reference and a key with a nullified column. `isNullified` takes `schema.table.column`.
export function buildKeepGraph(catalog: Catalog, rules: Map<string, TableRule>, isNullified: (column: string) => boolean): Map<string, KeepNode> {
  const graph = new Map<string, KeepNode>(catalog.tables.map((table) => [table.name, { name: table.name, rule: rules.get(table.name)!, links: [] }]));

  catalog.foreignKeys.forEach((key) => addLink(graph, key, isNullified));

  return graph;
}

function addLink(graph: Map<string, KeepNode>, key: ForeignKey, isNullified: (column: string) => boolean): void {
  const node = graph.get(key.child);

  if (!node || node.rule.mode === "none" || key.child === key.parent || !graph.has(key.parent)) {
    return;
  }

  if (key.columns.some((pair) => isNullified(`${key.child}.${pair.child}`))) {
    return;
  }

  node.links.push({ parent: key.parent, pairs: key.columns });
}

// `target` and everything its rows depend on, parents before children; `cycle` names a table the dependencies come
// back to (a cycle needs one of its columns in the manifest's `nullify`).
export function keepOrder(graph: Map<string, KeepNode>, target: string): { order: string[]; cycle?: string } {
  const order: string[] = [];
  const cycle = visit(graph, target, new Map(), order);

  return { order, cycle };
}

function visit(graph: Map<string, KeepNode>, name: string, state: Map<string, "open" | "done">, order: string[]): string | undefined {
  if (state.get(name) === "done") {
    return undefined;
  }

  if (state.get(name) === "open") {
    return name;
  }

  state.set(name, "open");

  const cycle = graph.get(name)!.links.map((link) => visit(graph, link.parent, state, order)).find((found) => found !== undefined);

  state.set(name, "done");
  order.push(name);

  return cycle;
}
