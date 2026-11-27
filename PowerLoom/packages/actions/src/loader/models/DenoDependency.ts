import type { DenoResolution } from "./DenoResolution";

export interface DenoDependency {
  /** The import as the module writes it. */
  specifier: string;
  code?: DenoResolution;
  type?: DenoResolution;
}
