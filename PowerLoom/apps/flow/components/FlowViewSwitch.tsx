"use client";

import Link from "next/link";
import { FLOW_VIEWS, type FlowView } from "@/lib/flowView";
import { rememberFlowView } from "@/lib/flowViewCookie";

const LABELS: Record<FlowView, string> = { list: "List", canvas: "Canvas" };

// The Flows page's Canvas / List switch: a link per view (the address asks for it) that also remembers the choice.
export function FlowViewSwitch({ view }: { view: FlowView }) {
  return (
    <div className="ui-views view-switch">
      <nav className="seg small" aria-label="Flows view">
        {FLOW_VIEWS.map((choice) => <Link key={choice} href={`/?view=${choice}`} className={choice === view ? "active" : undefined} onClick={() => rememberFlowView(choice)}>{LABELS[choice]}</Link>)}
      </nav>
    </div>
  );
}
