import type { PbiTextFieldsProps } from "../models/PbiTextFieldsProps";
import { MarkdownField } from "./MarkdownField";

export function PbiTextFields({ description, onDescription, criteria, onCriteria }: PbiTextFieldsProps) {
  return (
    <>
      <MarkdownField label="Description" name="descriptionMd" rows={9} value={description} onChange={onDescription} placeholder="What happens now, what should happen, who reported it" />
      <MarkdownField label="Acceptance criteria" name="acceptanceCriteriaMd" rows={6} value={criteria} onChange={onCriteria} placeholder="- When … then …" />
    </>
  );
}
