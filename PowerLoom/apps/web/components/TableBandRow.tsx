import type { CSSProperties } from "react";

// A category band in a banded table: its colour as a bar and a soft tint, its name and how many rows it holds. The rows
// under it carry the same bar (class table-band-member, style bandStyle).
export function TableBandRow({ name, count, color, colSpan }: { name: string; count: string; color: string; colSpan: number }) {
  return (
    <tr className="table-band-row" style={bandStyle(color)}>
      <th colSpan={colSpan}>
        <span className="table-band-name">{name}</span>
        <span className="table-band-count">{count}</span>
      </th>
    </tr>
  );
}

export function bandStyle(color: string): CSSProperties {
  return { "--category": color } as CSSProperties;
}
