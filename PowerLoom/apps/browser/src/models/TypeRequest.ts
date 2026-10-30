// A value the service types into the case's page for the runner (a secret the agent never sees).
export interface TypeRequest {
  element: string;
  target: string;
  text: string;
  submit: boolean;
}
