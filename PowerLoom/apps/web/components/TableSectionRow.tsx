// The heading of a section in a banded table (a skill folder, a code-rules note): small capitals, named once.
export function TableSectionRow({ label, count, colSpan }: { label: string; count: string; colSpan: number }) {
  return (
    <tr className="table-section-row">
      <th colSpan={colSpan}>{label}<span className="table-band-count">{count}</span></th>
    </tr>
  );
}
