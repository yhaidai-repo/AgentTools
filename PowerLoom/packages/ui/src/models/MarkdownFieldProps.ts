export interface MarkdownFieldProps {
  label: string;
  name: string;
  rows: number;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}
