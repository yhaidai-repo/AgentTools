import type { ModelOptionGroup } from "./ModelOptionGroup";

/** What a New task form's Model select shows: the catalog's models by provider, and for each task type the label of the first
 *  option (the model of the agent that takes the type), so choosing it posts no model. */
export interface ModelPicker {
  groups: ModelOptionGroup[];
  defaultLabels: Record<string, string>;
  /** The first option's label for a type no agent was found for. */
  fallbackLabel: string;
}
