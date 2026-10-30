// One record of a repo's review rules note (`review-rules/<repo>.md` in a vault), as written there.
export interface ReviewRule {
  id: string;
  title: string;
  /** The record's `- Applies to:` line, "" when it has none. */
  appliesTo: string;
  /** False once the user retired it: `[RESOLVED]` in the heading or a status other than Active. */
  active: boolean;
  /** The record as written, heading included. */
  text: string;
}
