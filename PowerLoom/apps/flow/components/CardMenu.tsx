"use client";

import { Dropdown } from "@powerloom/ui";
import { actionsOffered } from "@/lib/executionRerun";
import type { ExecutionView } from "@/lib/views";
import type { ExecutionActions } from "@/models/ExecutionActions";

// A card's Re-run, Start over and, while it runs, Cancel in an overflow menu (the page has them as buttons): each item as the
// state of the execution allows (actionsOffered); no menu when none is offered.
export function CardMenu({ view, actions }: { view: ExecutionView; actions: ExecutionActions }) {
  const offered = actionsOffered(view);

  if (!offered.rerun && !offered.startOver && !offered.cancel) {
    return null;
  }

  return (
    <Dropdown trigger={<span aria-hidden="true">⋯</span>} label="Execution actions" align="right" chevron={false}>
      {offered.rerun && <button type="button" role="menuitem" className="menu-item" disabled={actions.busy} onClick={() => void actions.rerun()}>Re-run</button>}
      {offered.startOver && <button type="button" role="menuitem" className="menu-item" disabled={actions.busy} onClick={() => void actions.startOver()}>Start over</button>}
      {offered.cancel && <button type="button" role="menuitem" className="menu-item danger-item" disabled={actions.busy} onClick={() => void actions.cancel()}>Cancel execution</button>}
    </Dropdown>
  );
}
