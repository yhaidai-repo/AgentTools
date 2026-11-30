import Link from "next/link";
import { Dropdown } from "@/components/Dropdown";
import type { CurrentSprintDates } from "@powerloom/core";
import { formatPercent } from "@/lib/format";
import { sprintSpanLabel } from "@/lib/sprintSpan";
import { sprintName } from "@/lib/sprintProgress";
import type { SprintSummary } from "@/models/SprintSummary";

// The sprint the tab shows, picked from the shared dropdown (user, 2026-10-18: no unstyled system list); each entry
// tells its days, items and how much is done. The choice lives in the URL.
export function SprintPicker({ sprints, chosen, current }: { sprints: SprintSummary[]; chosen: SprintSummary; current: CurrentSprintDates | null }) {
  return (
    <div className="picker">
      Sprint
      <Dropdown label="Sprint" pill trigger={<><span>{sprintName(chosen.iterationPath)}</span><span className="text-faint">{sprintSpanLabel(chosen, current)}</span></>}>
        <div className="menu-title">Sprints</div>
        {sprints.map((sprint) => <SprintChoice key={sprint.iterationPath} sprint={sprint} dates={current} isChosen={sprint.iterationPath === chosen.iterationPath} />)}
      </Dropdown>
    </div>
  );
}

function SprintChoice({ sprint, dates, isChosen }: { sprint: SprintSummary; dates: CurrentSprintDates | null; isChosen: boolean }) {
  const done = sprint.items > 0 ? formatPercent(sprint.done / sprint.items) : "0%";

  return (
    <Link href={`/dashboard?tab=delivery&sprint=${encodeURIComponent(sprint.iterationPath)}`} className={`menu-item${isChosen ? " current" : ""}`} role="menuitem">
      <span className="menu-text">
        {sprintName(sprint.iterationPath)}
        <small>{sprintSpanLabel(sprint, dates)} · {sprint.items} items · {done} done</small>
      </span>
      {isChosen && <span className="menu-check" aria-label="current">✓</span>}
    </Link>
  );
}
