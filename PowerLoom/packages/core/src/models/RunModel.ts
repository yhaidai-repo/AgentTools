import type { RunModelEffort } from "./RunModelEffort";

/** The model a person chose for one task's runs (`data.runModel`); the provider comes from the model catalog, never from here. */
export interface RunModel {
  model: string;
  effort?: RunModelEffort;
}
