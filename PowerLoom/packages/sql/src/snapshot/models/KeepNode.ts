import type { ParentLink } from "./ParentLink";
import type { TableRule } from "./TableRule";

export interface KeepNode {
  name: string;
  rule: TableRule;
  links: ParentLink[];
}
