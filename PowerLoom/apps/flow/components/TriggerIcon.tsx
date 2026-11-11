// A lightning bolt, the pipeline header's trigger: muted while the flow runs by hand only, lit while a trigger is set, with
// an amber dot while other flows share that trigger.
export function TriggerIcon({ on, shared }: { on: boolean; shared: boolean }) {
  const className = ["trigger-icon", on ? "on" : "", shared ? "shared" : ""].filter(Boolean).join(" ");

  return (
    <span className={className} aria-hidden="true">
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
        <path d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8l1-5.5Z" />
      </svg>
    </span>
  );
}
