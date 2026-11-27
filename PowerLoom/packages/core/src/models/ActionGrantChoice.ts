/** What a person chose for one user action on the agent's Config form. */
export interface ActionGrantChoice {
  /** The action's integration key (actionGrantKey). */
  key: string;
  /** The declaration the form showed, so a grant is of what the person read. */
  declaration: string;
  on: boolean;
}
