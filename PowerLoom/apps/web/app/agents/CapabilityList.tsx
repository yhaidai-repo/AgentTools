import Link from "next/link";
import type { CapabilityKey } from "@powerloom/core";
import type { CapabilityTools } from "@/models/CapabilityTools";
import { CapabilityIcon } from "./CapabilityIcon";

// The left pane: each capability group with its tool count; the chosen one is lit, a group with no tool for the agent chosen is dimmed.
export function CapabilityList({ groups, selected, hrefOf }: { groups: CapabilityTools[]; selected: CapabilityKey; hrefOf: (group: CapabilityKey) => string }) {
  return (
    <nav className="capability-list" aria-label="Capability groups">
      {groups.map((group) => (
        <Link key={group.key} href={hrefOf(group.key)} className={classOf(group, selected)} aria-current={group.key === selected ? "page" : undefined} scroll={false}>
          <CapabilityIcon group={group.key} />
          <span className="capability-name">{group.name}</span>
          <span className="capability-count">{group.tools.length}</span>
        </Link>
      ))}
    </nav>
  );
}

function classOf(group: CapabilityTools, selected: CapabilityKey): string {
  const classes = ["capability-item", group.key === selected ? "active" : "", group.tools.length === 0 ? "empty" : ""];

  return classes.filter(Boolean).join(" ");
}
