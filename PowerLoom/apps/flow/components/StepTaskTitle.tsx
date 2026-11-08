// A step row's task: its id in mono and its title on one line, cut with an ellipsis (the whole title on hover). Nothing
// while the step has no task.
export function StepTaskTitle({ taskId, title }: { taskId: string | null; title: string | null }) {
  if (!taskId) {
    return null;
  }

  return (
    <>
      <span className="step-id">{taskId}</span>
      {title && <span className="step-ask" title={title}>{title}</span>}
    </>
  );
}
