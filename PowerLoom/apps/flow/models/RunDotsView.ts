import type { RunView } from "@/lib/views";

/** The run dots of a step card: the latest runs shown, oldest first, and how many earlier ones fold into "+N". */
export interface RunDotsView {
  shown: RunView[];
  hidden: number;
}
