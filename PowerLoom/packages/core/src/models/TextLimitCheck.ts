// One piece of text against its limit: what the agent is told about it when it is too long.
export interface TextLimitCheck {
  /** How the text is named in the message, e.g. "why" or "option 2". */
  name: string;
  text: string;
  limit: number;
}
