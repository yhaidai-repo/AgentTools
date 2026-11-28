import type { WorkTone } from "./WorkTone";

// The one status pill of a work header: its tone and words, why on hover, and where to act on it.
export interface WorkStatus {
  tone: WorkTone;
  label: string;
  title?: string;
  href?: string;
}
