import type { DiagramCard } from "./DiagramCard";
import type { DiagramConnector } from "./DiagramConnector";

/** An execution's diagram on the Executions page: its size, cards and connectors, in pixels. */
export interface DiagramLayout {
  width: number;
  height: number;
  cards: DiagramCard[];
  connectors: DiagramConnector[];
}
