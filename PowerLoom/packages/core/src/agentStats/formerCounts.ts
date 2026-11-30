import type { ToolCallCount } from "../models/ToolCallCount";
import { FORMER_TOOL_NAMES } from "./formerToolNames";

/** A name an action replaced, while its replacement is a tool PowerLoom has: it is no tool of its own any more. */
export function isFormerName(name: string, current: ReadonlySet<string>): boolean {
  const replacement = FORMER_TOOL_NAMES.get(name);

  return replacement !== undefined && current.has(replacement);
}

/** The counts with each former name's calls added to its replacement's, so the Tools tab lists no removed tool and
 *  the kept tool carries the calls made under both names. */
export function countsUnderCurrentNames(counts: ToolCallCount[], current: ReadonlySet<string>): ToolCallCount[] {
  const merged = new Map<string, ToolCallCount>();

  for (const count of counts) {
    const name = isFormerName(count.tool, current) ? FORMER_TOOL_NAMES.get(count.tool)! : count.tool;
    const earlier = merged.get(name);

    merged.set(name, earlier === undefined ? { ...count, tool: name } : addCounts(earlier, count));
  }

  return [...merged.values()];
}

function addCounts(left: ToolCallCount, right: ToolCallCount): ToolCallCount {
  return {
    tool: left.tool,
    kind: left.kind <= right.kind ? left.kind : right.kind,
    calls: left.calls + right.calls,
    ok: left.ok + right.ok,
    refused: left.refused + right.refused,
    denied: left.denied + right.denied,
    failed: left.failed + right.failed,
    callers: [...new Set([...left.callers, ...right.callers])].sort(),
  };
}
