/** Which trace events to read. Every field narrows the answer; none of them is needed. */
export interface TraceQuery {
  /** The runs to read; the events come run by run in this order, each run's by seq. */
  runIds: string[];
  /** Only the events of this sub-session. */
  sessionId?: string;
  /** Only events of these types. */
  types?: string[];
  /** Only events whose payload `name` is this (the `phase` events name what they mark). */
  payloadName?: string;
  /** Only the tool calls of these tools. */
  toolNames?: string[];
  /** Only events whose payload `isError` is this. */
  isError?: boolean;
  /** Only events with a seq above this one. */
  afterSeq?: number;
  /** Matching events to skip. */
  offset?: number;
  /** Most events to answer; 0 answers only the total. */
  limit?: number;
}
