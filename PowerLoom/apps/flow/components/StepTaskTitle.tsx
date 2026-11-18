import Link from "next/link";
import { taskUrl } from "@/lib/webUrl";

// A step row's task: its id in mono, a link to the task page above the row's own link, and its title on one line, cut with an
// ellipsis (the whole title on hover). Nothing while the step has no task; a deleted task is its id as plain text and "deleted".
export function StepTaskTitle({ taskId, title, isDeleted = false }: { taskId: string | null; title: string | null; isDeleted?: boolean }) {
  if (!taskId) {
    return null;
  }

  if (isDeleted) {
    return <><span className="step-id">{taskId}</span><span className="step-ask">deleted</span></>;
  }

  return (
    <>
      <Link href={taskUrl(taskId)} className="step-id">{taskId}</Link>
      {title && <span className="step-ask" title={title}>{title}</span>}
    </>
  );
}
