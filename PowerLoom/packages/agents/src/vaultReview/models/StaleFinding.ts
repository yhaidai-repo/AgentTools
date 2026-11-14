// The finding PowerLoom raises with a Stale fact, in the short template: PowerLoom makes the first part (the fact and why) from the reason and adds the
// fact's own reference to the evidence; these are the others.
export interface StaleFinding {
  impact: string;
  suggestedAction: string;
  evidence: string[];
}
