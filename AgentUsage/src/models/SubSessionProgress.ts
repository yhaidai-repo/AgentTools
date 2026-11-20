// A sub-agent's running totals as its progress reports them: the tokens of its context so far and its tool calls.
export interface SubSessionProgress {
  totalTokens: number;
  toolUses: number;
}
