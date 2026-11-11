import type { CapabilityKey } from "./CapabilityKey";

/** A capability group: its name and its one-line purpose. */
export interface CapabilityGroup {
  key: CapabilityKey;
  name: string;
  purpose: string;
}
