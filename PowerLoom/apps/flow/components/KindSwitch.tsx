"use client";

import { FLOW_KINDS } from "@powerloom/core/src/models/FlowKind";
import { KIND_LABELS } from "@/lib/orchestration";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";
import { ChoiceSwitch } from "./ChoiceSwitch";

const KIND_TITLE = "Fixed: the connections are the order of the agents. Orchestrated: the entry agent starts and calls the agents it is connected to";

// The flow's kind in its header. A fixed flow's shows with the header's other hidden controls (`reveal`), so its header
// reads at rest as it did before kinds; an orchestrated flow's always shows.
export function KindSwitch({ view, actions }: { view: PipelineView; actions: PipelineActions }) {
  return <ChoiceSwitch label="Flow kind" title={KIND_TITLE} choices={FLOW_KINDS} labels={KIND_LABELS} current={view.kind} disabled={view.busy} className={view.kind === "fixed" ? "reveal" : undefined} onChoose={(kind) => actions.setKind(view.id, kind)} />;
}
