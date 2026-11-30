import { ACCEPT_ANY_FILE } from "@powerloom/attachments";
import { readVaultIntegrations } from "@powerloom/core";
import { NewPbiForm } from "@powerloom/ui";
import { getDb } from "@/lib/db";
import type { NewItemProps } from "@/models/NewItemProps";
import { newTaskFormProps } from "../../tasks/new/newTaskFormProps";
import { createPbiServerAction, searchParentPbisAction } from "../actions";

// Management's New item (the Item pills choose a PBI, a bug or a task), titled and footed as Flow's; the Backlog and the Tasks page both lead here.
export async function NewItem({ vault, startsAsTask = false, cancelHref, listCrumb }: NewItemProps) {
  const task = await newTaskFormProps(vault);
  const { ado } = await readVaultIntegrations(getDb(), vault);

  return <NewPbiForm action={createPbiServerAction} searchParent={searchParentPbisAction} accept={ACCEPT_ANY_FILE} cancelHref={cancelHref} listCrumb={listCrumb} repos={task.repos} vault={vault} hasAdo={ado} task={task} startsAsTask={startsAsTask} />;
}
