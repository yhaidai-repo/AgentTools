/** What a sub-agent was asked. */
export interface SessionAsk {
  /** The prompt without its XML-like tags, on one line of text, cut for the run page. */
  readable: string;
  /** The prompt as sent, cut at a large limit. */
  full: string;
}
