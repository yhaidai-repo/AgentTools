import type { KeepNode } from "./models/KeepNode";
import type { ParentLink } from "./models/ParentLink";

// One query that counts the rows of `target` the snapshot keeps. Every table in `order` (see keepOrder) becomes a CTE of
// the rows it keeps: its own `where`, and for each parent link a parent row that is itself kept. A table without rows in
// the snapshot keeps none, so the rows that point at it are pruned.
export function keepCountSql(graph: Map<string, KeepNode>, order: string[], target: string): string {
  return `${keepCtesSql(graph, order)}\nSELECT COUNT(*) FROM ${cteName(target)}`;
}

// The `WITH k_... AS (...)` head that the count and the row export both build on.
export function keepCtesSql(graph: Map<string, KeepNode>, order: string[]): string {
  return `WITH ${order.map((name) => keptRowsCte(graph.get(name)!)).join(",\n")}`;
}

function keptRowsCte(node: KeepNode): string {
  const conditions = node.rule.mode === "none" ? ["1 = 0"] : [...whereOf(node), ...node.links.map(linkCondition)];

  return `${cteName(node.name)} AS (SELECT t.* FROM ${quoted(node.name)} t WHERE ${conditions.length > 0 ? conditions.join(" AND ") : "1 = 1"})`;
}

function whereOf(node: KeepNode): string[] {
  return node.rule.where ? [`(${node.rule.where})`] : [];
}

// A row with an empty foreign key column points at nothing, so it stays.
function linkCondition(link: ParentLink): string {
  const empty = link.pairs.map((pair) => `t.${bracketed(pair.child)} IS NULL`).join(" OR ");
  const same = link.pairs.map((pair) => `p.${bracketed(pair.parent)} = t.${bracketed(pair.child)}`).join(" AND ");

  return `(${empty} OR EXISTS (SELECT 1 FROM ${cteName(link.parent)} p WHERE ${same}))`;
}

export function cteName(table: string): string {
  return `k_${table.replace(/\W/g, "_")}`;
}

function quoted(table: string): string {
  const dot = table.indexOf(".");

  return `${bracketed(table.slice(0, dot))}.${bracketed(table.slice(dot + 1))}`;
}

function bracketed(name: string): string {
  return `[${name.replace(/]/g, "]]")}]`;
}
