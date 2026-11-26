import type { FlowWorkerMode } from "@powerloom/core/src/models/FlowWorkerMode";
import type { CallSettings } from "@/models/CallSettings";

// The limits of an orchestrated flow's call (components/CallSettingsPanel). The defaults are core's (flowPermissions), shown
// where a connection sets nothing.
export const DEFAULT_MAX_CALLS = 5;
export const DEFAULT_WORKER_MODE: FlowWorkerMode = "live";

/** The API keeps a call limit in an int32. */
export const MOST_MAX_CALLS = 2_147_483_647;

export const MODE_LABELS: Record<FlowWorkerMode, string> = { live: "Live", task: "Task" };


/** Only what a connection sets: a limit left out stays out, so its default applies. */
export function callSettingsOf(settings: CallSettings = {}): CallSettings {
  const { maxCalls, mode } = settings;

  return { ...(maxCalls === undefined ? {} : { maxCalls }), ...(mode === undefined ? {} : { mode }) };
}

/** What a typed call limit means: a blank field is the default (undefined), a whole number from 1 is the limit, anything else is invalid and not kept. */
export function maxCallsInputOf(text: string): { maxCalls: number | undefined; invalid: boolean } {
  if (text.trim() === "") {
    return { maxCalls: undefined, invalid: false };
  }

  const value = Number(text);
  const isLimit = Number.isInteger(value) && value >= 1 && value <= MOST_MAX_CALLS;

  return { maxCalls: isLimit ? value : undefined, invalid: !isLimit };
}
