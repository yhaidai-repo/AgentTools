import Link from "next/link";
import { Dropdown } from "@/components/Dropdown";
import { TOOL_SORTS } from "@/lib/capabilityView";
import type { ToolSort } from "@/models/ToolSort";

// The right pane's ⋯: how the groups and their tools are ordered; the choice lives in the URL like the other filters.
export function ToolSortMenu({ sort, hrefOf }: { sort: ToolSort; hrefOf: (sort: ToolSort) => string }) {
  return (
    <Dropdown trigger={<span aria-hidden="true">⋯</span>} label="Sort tools" align="right" chevron={false}>
      {TOOL_SORTS.map((choice) => (
        <Link key={choice.key} href={hrefOf(choice.key)} className={`menu-item${choice.key === sort ? " current" : ""}`} role="menuitem" scroll={false}>
          <span className="menu-text">{choice.label}</span>
          {choice.key === sort && <span className="menu-check" aria-label="current">✓</span>}
        </Link>
      ))}
    </Dropdown>
  );
}
