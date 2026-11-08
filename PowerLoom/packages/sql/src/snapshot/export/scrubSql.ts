// A text value as the T-SQL expression the source runs to produce its literal: `N'text'` as a T-SQL string value.
// `{n}` in the value becomes the row's number (1, 2, ...), so a scrubbed unique column stays unique.
export function scrubTextSql(value: string): string {
  const parts = value.split("{n}").map((part) => `'${part.replace(/'/g, "''''")}'`);

  return `'N''' + ${parts.join(" + CAST(ROW_NUMBER() OVER (ORDER BY (SELECT NULL)) AS varchar(12)) + ")} + ''''`;
}

// A non-text value (a number, a date) written as it is; refused when it could carry more than a value.
export function scrubRawSql(value: string): string | undefined {
  return /^[-+0-9A-Za-z_.:]+$/.test(value) ? `'${value}'` : undefined;
}
