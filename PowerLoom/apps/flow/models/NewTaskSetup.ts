import type { TaskFormProps } from "@powerloom/ui";
import type { NewTaskChoice } from "./NewTaskChoice";

// What New item's task form needs: the flow the address names, the flows to pick from and the form's props.
export interface NewTaskSetup {
  choice: NewTaskChoice;
  flows: { id: string; name: string }[];
  form: TaskFormProps;
}
