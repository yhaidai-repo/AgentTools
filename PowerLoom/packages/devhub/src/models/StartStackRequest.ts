import type { StackServiceConfig } from "./StackServiceConfig";
import type { StackSource } from "./StackSource";

// POST /stack. The owner (a run) is the only one whose stop DevHub accepts while the stack runs. environment: the values
// profile (values.<environment>.json) for everything that doesn't run locally; none = dev. config: per configurable
// service (list_services says which), what to set for this stack. sources: commits DevHub imported (POST /repos/import) that the stack builds a repo from instead of a
// checkout of the PC.
export interface StartStackRequest {
  strictBranch?: boolean;
  services: string[];
  branch?: string;
  ttlMinutes?: number;
  owner: string;
  environment?: string;
  config?: Record<string, StackServiceConfig>;
  sources?: StackSource[];
}
