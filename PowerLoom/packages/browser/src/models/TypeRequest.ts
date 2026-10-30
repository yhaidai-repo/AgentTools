// POST /cases/{owner}/type: a value typed into the snapshot element `target` names, never shown to the agent.
export interface TypeRequest {
  element: string;
  target: string;
  text: string;
  submit: boolean;
}
