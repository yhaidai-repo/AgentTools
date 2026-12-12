import { ACCEPT_ANY_FILE } from "@powerloom/attachments/src/limits";
import { isOpen } from "@powerloom/core/src/tasks/items";
import { InlineItem } from "@powerloom/ui";
import type { ReactNode } from "react";
import { closeItem, submitFindingAction } from "@/app/tasks/actions";
import { currentVault } from "./currentVault";
import { loadItemPage } from "./itemPage";
import { STEP_TARGET_ACTIONS } from "./stepTargetActions";
import { taskHrefs } from "./taskHrefs";

// An open human task, question or finding of the vault as a row of an execution's list opens it in place (what it says and its
// answer form), drawn on the server with the page; nothing for any other item, so a row never offers what the item's page
// would not.
export async function inlineItemOf(itemId: string): Promise<ReactNode> {
  const page = await loadItemPage(itemId);
  const item = page?.detail.item;

  if (!item || item.vault !== (await currentVault()) || item.assignee !== "human" || !isOpen(item)) {
    return null;
  }

  return <InlineItem item={item} hrefs={taskHrefs} close={closeItem} submitFinding={submitFindingAction} accept={ACCEPT_ANY_FILE} stepTargets={page.stepTargets} stepTargetActions={STEP_TARGET_ACTIONS} />;
}
