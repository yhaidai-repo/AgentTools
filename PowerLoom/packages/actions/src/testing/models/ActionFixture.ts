import type { ActionRun } from "../../models/ActionRun";
import type { StubRun } from "./StubRun";

export interface ActionFixture {
  root: string;
  run(body: string, stub?: StubRun): Promise<ActionRun>;
  /** What is left in the folder the calls' temporary folders are made in. */
  leftBehind(): Promise<string[]>;
  remove(): Promise<void>;
}
