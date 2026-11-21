import type { ModelOption } from "./ModelOption";

/** The catalog's models of one provider, under the provider's name as people read it. */
export interface ModelOptionGroup {
  label: string;
  options: ModelOption[];
}
