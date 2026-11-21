// $ per million tokens for one model, valid from `from` (ISO date) until a newer entry.
export interface ModelPrice {
  model: string;
  from: string;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
  /** Names a field whose number is a stand-in until the real price is entered; a priced catalog model must have none. */
  placeholder?: keyof ModelPrice;
}
