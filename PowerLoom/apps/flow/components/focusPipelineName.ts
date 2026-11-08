// A new pipeline's frame is drawn by React Flow a frame or two after the state changes, and stays hidden until it is
// measured (a hidden input takes no focus), so the focus is tried again on the next few frames.
const FOCUS_TRIES = 10;

/** Puts the caret in a pipeline's name input once its frame is on the canvas. */
export function focusPipelineName(pipelineId: string, triesLeft = FOCUS_TRIES): void {
  const input = document.querySelector<HTMLInputElement>(`.react-flow__node[data-id="${CSS.escape(pipelineId)}"] input.name`);

  input?.focus({ preventScroll: true });

  if (input === null || document.activeElement !== input) {
    retryFocus(pipelineId, triesLeft);
  }
}

function retryFocus(pipelineId: string, triesLeft: number): void {
  if (triesLeft > 0) {
    requestAnimationFrame(() => focusPipelineName(pipelineId, triesLeft - 1));
  }
}
