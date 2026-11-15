import type { DiagramCard } from "./DiagramCard";
import type { DiagramConnector } from "./DiagramConnector";
import type { DiagramLoopChip } from "./DiagramLoopChip";

/** An execution's diagram on the Executions page: its size, cards, connectors and loop chips, in pixels. */
export interface DiagramLayout {
  width: number;
  height: number;
  cards: DiagramCard[];
  connectors: DiagramConnector[];
  loops: DiagramLoopChip[];
}
