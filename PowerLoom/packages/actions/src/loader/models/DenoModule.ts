import type { DenoDependency } from "./DenoDependency";
import type { DenoResolution } from "./DenoResolution";

export interface DenoModule {
  /** The module's URL. */
  specifier: string;
  error?: string;
  dependencies?: DenoDependency[];
  typesDependency?: { specifier: string; dependency: DenoResolution };
}
