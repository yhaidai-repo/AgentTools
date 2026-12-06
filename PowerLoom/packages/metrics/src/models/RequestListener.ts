export interface RequestListener {
  /** A request came in; `open` counts the calls now in progress, this one included. */
  started(open: number): void;
  finished(milliseconds: number): void;
}
