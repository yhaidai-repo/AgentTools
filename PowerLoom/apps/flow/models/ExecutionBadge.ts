// An execution's status pill: its tone and words, why on hover, and where to act on it (the person's task it waits on).
export interface ExecutionBadge {
  tone: string;
  label: string;
  title?: string;
  href?: string;
}
