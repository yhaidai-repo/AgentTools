import { PowerLoomMark } from "./PowerLoomMark";

// The brand loader (user decision 2026-11-28: the logo whenever a page loads): the PowerLoom mark on a liquid-glass tile with a light running
// around its edge. The motion is in brand-loader.css.
export function OrbitMark() {
  return (
    <div className="orbit" aria-hidden="true">
      <span className="orbit-glow" />
      <span className="orbit-tile">
        <PowerLoomMark size={52} />
      </span>
    </div>
  );
}
