// A review human task's answers (gate approve). Step 1 is the decision (`Approve` / `Request changes` from the form, or the
// older free text `approve`, `ok`, `changes: …`), step 2 the facts check (`OK` / `Correct`, or `ok` or the corrections as
// text). The form's boxes follow: `changes` (step 3), `corrections` (step 4), and the form's own `note`. Empty when not answered.
export interface ReviewAnswers {
  decision: string;
  facts: string;
  changes: string;
  corrections: string;
  note: string;
}
