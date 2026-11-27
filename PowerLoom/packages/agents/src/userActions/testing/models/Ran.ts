import type { ActionCall, ActionHost } from "@powerloom/actions";

export interface Ran {
  host: ActionHost;
  call: ActionCall;
}
