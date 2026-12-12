"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { confirmDialog, noticeDialog, type ActionResult, type ConfirmOptions } from "@powerloom/ui";
import { deleteItemInPlaceAction, removeDependencyAction } from "@/app/tasks/actions";
import { deleteDependencyOptions, removeDependencyOptions } from "@/lib/deadlockOptions";

interface DeadlockActionsProps {
  /** The PBI the task belongs to; null for a task of none. */
  pbiId: number | null;
  /** The held task. */
  taskId: string;
  /** The item it waits for, which waits for it in return. */
  dependencyId: string;
}

// The ways out of a deadlock hold, after its text: the task stops waiting for the other, or the other is deleted.
export function DeadlockActions({ pbiId, taskId, dependencyId }: DeadlockActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  async function perform(options: ConfirmOptions, act: () => Promise<ActionResult>) {
    if (!(await confirmDialog(options))) {
      return;
    }

    startTransition(async () => {
      const result = await act();

      if (result.ok) {
        router.refresh();
      } else {
        await noticeDialog(result.message);
      }
    });
  }

  return (
    <span className="deadlock-actions">
      <button type="button" className="small secondary" disabled={isPending} onClick={() => perform(removeDependencyOptions(taskId, dependencyId), () => removeDependencyAction(pbiId, taskId, dependencyId))}>Remove dependency</button>
      <button type="button" className="small danger" disabled={isPending} onClick={() => perform(deleteDependencyOptions(dependencyId), () => deleteItemInPlaceAction(pbiId, dependencyId))}>Delete {dependencyId}</button>
    </span>
  );
}
