import Link from "next/link";
import type { ReactNode } from "react";
import { taskUrl } from "@/lib/webUrl";

// The row's name: a link to the step's task page that covers the whole row (the run links stay on top); plain text
// while the step has no task.
export function StepTaskLink({ taskId, className, children }: { taskId: string | null; className: string; children: ReactNode }) {
  if (!taskId) {
    return <span className={className}>{children}</span>;
  }

  return <Link href={taskUrl(taskId)} className={`${className} step-link`}>{children}</Link>;
}
