// One answer of a choice group.
export interface ChoiceOption {
  value: string;
  label: string;
  /** Shown, but not choosable. */
  disabled?: boolean;
  /** The tooltip: why it is disabled, say. */
  title?: string;
}
