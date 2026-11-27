/** What gives the built-in actions. The value stays "PowerLoom commands": stored tool offers (config rows toolsOffered and toolsKnown) carry it. */
export const POWERLOOM_ACTIONS_SOURCE = "PowerLoom commands";

/** What gives the vaults' granted user actions. */
export const CUSTOM_ACTIONS_SOURCE = "Custom actions";

const SHOWN_AS = new Map([[POWERLOOM_ACTIONS_SOURCE, "PowerLoom actions"]]);

/** A tool's source as the pages name it. */
export function toolSourceLabel(source: string): string {
  return SHOWN_AS.get(source) ?? source;
}
