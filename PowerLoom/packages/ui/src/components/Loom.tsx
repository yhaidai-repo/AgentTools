const WARP_X = [6, 13, 20, 27, 34];
const WEFT_Y = [5, 12, 19, 26];
const THREAD = 3;

// The PowerLoom loader: a small piece of cloth. Warp threads run up and down, weft threads pass through them, over one warp
// and under the next, and the weft rows light up in turn as if the shuttle were passing (the motion is in activity.css, and stops
// for people who ask for less motion). It is the one loader of every app: a page being built, a link followed, an action running.
export function Loom({ size = 40 }: { size?: number }) {
  return (
    <svg className="loom" width={size} height={(size * 32) / 40} viewBox="0 0 40 32" aria-hidden="true">
      {WARP_X.map((x) => <rect key={x} className="loom-warp" x={x - THREAD / 2} y="2" width={THREAD} height="28" rx="1.5" />)}
      {WEFT_Y.map((y, row) => (
        <g key={y} className="loom-weft">
          <rect x="3" y={y - THREAD / 2} width="34" height={THREAD} rx="1.5" />
          {WARP_X.filter((_, column) => (row + column) % 2 === 0).map((x) => <rect key={x} className="loom-under" x={x - THREAD / 2} y={y - THREAD / 2} width={THREAD} height={THREAD} />)}
        </g>
      ))}
    </svg>
  );
}
