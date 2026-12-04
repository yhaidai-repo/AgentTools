import type { TestCaseRow } from "@/models/TestCaseRow";

// What a case says, opened from its row: the criterion it checks, where it came from, its data, steps and expected result.
export function TestCaseDetails({ testCase, noteLink }: { testCase: TestCaseRow; noteLink: string | null }) {
  return (
    <div className="case-details">
      <p><b>Criterion</b> {testCase.criterion}</p>
      <p><b>Source</b> {testCase.source}</p>
      {testCase.data !== "" && <p><b>Data</b> {testCase.data}</p>}
      <div>
        <b>Steps</b>
        <ol>{testCase.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
      </div>
      <p><b>Expected</b> {testCase.expected}</p>
      {testCase.history !== "" && <p className="muted">{testCase.history}</p>}
      {noteLink && <p><a href={noteLink}>Open the note in Obsidian</a></p>}
    </div>
  );
}
