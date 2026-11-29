import type { CSSProperties } from "react";

// A band in a banded table: its colour as a bar and a soft tint, its name, how many rows it holds and, when given, what
// it holds. The rows under it carry the same bar (class table-band-member, style bandStyle).
export function TableBandRow({ name, count, note, color, colSpan }: { name: string; count: string; note?: string; color: string; colSpan: number }) {
  return (
    <tr className="table-band-row" style={bandStyle(color)}>
      <th colSpan={colSpan}>
        <span className="table-band-name">{name}</span>
        <span className="table-band-count">{count}</span>
        {note && <span className="table-band-note">{note}</span>}
      </th>
    </tr>
  );
}

export function bandStyle(color: string): CSSProperties {
  return { "--category": color } as CSSProperties;
}
