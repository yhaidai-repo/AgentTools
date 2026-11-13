import type { ChildItem } from "@powerloom/core/src/models/ChildItem";
import type { NestedChildItem } from "@powerloom/core/src/models/NestedChildItem";
import { HrefLink } from "../components/HrefLink";
import { PipelinePill } from "./PipelinePill";
import { TypeTag } from "./TypeTag";

// A PBI's child items in a narrow column (user, 2026-10-21), like its runs: the id, type and pipeline on one line, the title
// under them. Items that come with a depth (a tree) are indented by it. `hrefOf` is the app's own PBI page.
export function ChildItemRows({ items, hrefOf }: { items: readonly (ChildItem | NestedChildItem)[]; hrefOf: (adoId: number) => string }) {
  return (
    <div className="item-rows">
      {items.map((item) => (
        <div key={item.adoId} className="item-row" style={"depth" in item && item.depth > 0 ? { paddingLeft: `${item.depth * 18}px` } : undefined}>
          <HrefLink href={hrefOf(item.adoId)} className="id">{item.adoId}</HrefLink>
          <TypeTag type={item.type} bugSource={item.bugSource} />
          <span className="item-state"><PipelinePill status={item.pipelineStatus} /></span>
          <HrefLink href={hrefOf(item.adoId)} className="child-row-title">{item.title}</HrefLink>
        </div>
      ))}
    </div>
  );
}
