import type { Outcome } from "@powerloom/core";
import type { chooseDialog, confirmDialog, noticeDialog } from "@powerloom/ui";

/** What an action asks of its surroundings: the windows and the server actions (the hook gives the real ones, a test fakes them). */
export interface ExecutionActionDeps {
  choose: typeof chooseDialog;
  confirm: typeof confirmDialog;
  notify: typeof noticeDialog;
  rerun(id: string, nodeIds: string[], startOver: boolean): Promise<Outcome<{ status: string }>>;
  startOver(id: string, cancelRunning: boolean): Promise<Outcome<{ executionId: string; warnings: string[] }>>;
  cancel(id: string): Promise<Outcome<{ status: string; warnings: string[] }>>;
}
