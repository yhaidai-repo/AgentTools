export interface ReferenceLine {
  /** The path as the project wrote it. */
  include: string;
  /** The stand-in's line for it; null when it is refused. */
  line: string | null;
}
