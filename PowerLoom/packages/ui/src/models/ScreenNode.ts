// One host element (or text) a test's screen shows.
export interface ScreenNode {
  tag: string;
  props: Record<string, any>;
  text: string;
  children: ScreenNode[];
}
