import type { DonutSlice } from "../models/DonutSlice";

const SIZE = 168;
const THICKNESS = 18;
const CENTER = SIZE / 2;
const RADIUS = (SIZE - THICKNESS) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const SLICE_GAP = 2;

interface DonutChartProps {
  /** What the ring splits, for screen readers. */
  label: string;
  slices: DonutSlice[];
  format: (value: number) => string;
  /** Shown under an empty ring. */
  empty: string;
}

// One whole split into its parts, clockwise from the top, with the total in the middle. No legend of its own: the page
// lists the parts with their colours beside it.
export function DonutChart({ label, slices, format, empty }: DonutChartProps) {
  const shown = slices.filter((slice) => slice.value > 0);
  const total = sumOf(shown);
  const parts = shown.map((slice) => `${slice.label} ${format(slice.value)}`);
  const gap = shown.length > 1 ? SLICE_GAP : 0;

  return (
    <figure className="donut">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`${label}: ${total > 0 ? parts.join(", ") : empty}`}>
        <g transform={`rotate(-90 ${CENTER} ${CENTER})`}>
          {total === 0 && <circle className="donut-empty" cx={CENTER} cy={CENTER} r={RADIUS} strokeWidth={THICKNESS} />}
          {shown.map((slice, index) => {
            const length = Math.max((slice.value / total) * CIRCUMFERENCE - gap, 1);
            const start = (sumOf(shown.slice(0, index)) / total) * CIRCUMFERENCE;

            return (
              <circle key={slice.key} className="donut-slice" cx={CENTER} cy={CENTER} r={RADIUS} strokeWidth={THICKNESS} strokeDasharray={`${length} ${CIRCUMFERENCE - length}`} strokeDashoffset={-start} style={{ stroke: slice.color }}>
                <title>{parts[index]}</title>
              </circle>
            );
          })}
        </g>
        {total > 0 && <text className="donut-total" x={CENTER} y={CENTER}>{format(total)}</text>}
      </svg>
      {total === 0 && <figcaption>{empty}</figcaption>}
    </figure>
  );
}

function sumOf(slices: DonutSlice[]): number {
  return slices.reduce((sum, slice) => sum + slice.value, 0);
}
