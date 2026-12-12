import type { PbiPageTab } from "@powerloom/core/src/models/PbiPageTab";
import Link from "next/link";

// Agents first (user decision 2026-10-18): what the agents made of the PBI and what waits on you.
export const PBI_TABS: readonly { key: PbiPageTab; label: string }[] = [
  { key: "agents", label: "Agents" },
  { key: "ado", label: "Azure DevOps" },
  { key: "notes", label: "My notes" },
];

export const DEFAULT_PBI_TAB: PbiPageTab = "agents";

// The PBI's own fields, documents and attachments stay without Azure DevOps; only the tab's name must not point at it.
const TAB_WITHOUT_ADO = { key: "ado", label: "Details" } as const;

export function pbiTabsOf(hasAdo: boolean): readonly { key: PbiPageTab; label: string }[] {
  return PBI_TABS.map((tab) => (tab.key === "ado" && !hasAdo ? TAB_WITHOUT_ADO : tab));
}

export function pbiTabOf(requested: string | undefined): PbiPageTab {
  return PBI_TABS.find((choice) => choice.key === requested)?.key ?? DEFAULT_PBI_TAB;
}

interface PbiTabsProps {
  /** The PBI's page: each tab is this address with its `tab`. */
  pbiHref: string;
  active: PbiPageTab;
  /** How many items wait on you, shown on the Agents tab. */
  waiting: number;
  hasAdo: boolean;
}

export function PbiTabs({ pbiHref, active, waiting, hasAdo }: PbiTabsProps) {
  return (
    <nav className="tabs">
      {pbiTabsOf(hasAdo).map((tab) => (
        <Link key={tab.key} href={`${pbiHref}?tab=${tab.key}`} className={tab.key === active ? "active" : undefined}>{tab.label}{tab.key === "agents" && waiting > 0 && <b className="tab-count">{waiting}</b>}</Link>
      ))}
    </nav>
  );
}
