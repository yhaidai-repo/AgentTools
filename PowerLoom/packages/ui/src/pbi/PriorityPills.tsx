const PRIORITIES = [1, 2, 3, 4, 5];

export function PriorityPills({ priority, onPriority }: { priority: number; onPriority: (priority: number) => void }) {
  return (
    <>
      <span className="field-label">Priority <small>1 = highest</small></span>
      <input type="hidden" name="priority" value={priority} />
      <div className="pill-switch mono">
        {PRIORITIES.map((choice) => <button key={choice} type="button" className={choice === priority ? "on" : undefined} onClick={() => onPriority(choice)}>{choice}</button>)}
      </div>
    </>
  );
}
